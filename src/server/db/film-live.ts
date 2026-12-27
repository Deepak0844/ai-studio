import type pg from "pg";
import { FILM_STEP_LABELS, FILM_STEP_VERBS, filmEta } from "@/server/core/film-view";
import { filmPercent, phasesFor, quietWords, type FilmStage } from "@/server/core/film-progress";
import { hasLookGate, isBlender } from "@/server/core/film-form";
import type { RunStatus } from "@/server/core/pipeline-plan";
import { loadFilm, type FilmRow } from "@/server/db/films";

// How far a film is right now, for the video page and for the small poll that keeps it live. Read only.

export interface FilmLive {
  /** The whole film, 0 to 99. */
  percent: number;
  state: "running" | "waiting" | "stopped";
  /** The step being made, waited on or stopped at. `round` is above 1 after a send-back. */
  step: { name: FilmStage; label: string; round: number; percent: number };
  /** What is happening now. */
  note: string;
  /** The time left in this step; null when it is not running or nothing is heard. */
  eta: string | null;
  /** When work was last heard, in words; `quiet` once that is two minutes or more ago. Null when it is not running. */
  activity: { words: string; quiet: boolean } | null;
}

/** How long this step took on earlier films of this look, newest first: first rounds, or rounds after a send-back. */
async function pastFilmMs(db: pg.Pool, videoId: string, stage: FilmStage, style: string | undefined, redo: boolean): Promise<number[]> {
  const r = await db.query<{ ms: number }>(
    `select ms from (
       select s.video_id, s.created_at, extract(epoch from (s.updated_at - s.created_at)) * 1000 as ms, row_number() over (partition by s.video_id order by s.created_at) as round
         from stage_runs s join films f on f.video_id = s.video_id
        where s.name = $2 and s.status = 'succeeded' and s.video_id <> $1 and f.brief->>'style' is not distinct from $3) x
      where (round > 1) = $4 order by created_at desc limit 20`,
    [videoId, stage, style ?? null, redo],
  );
  return r.rows.map((x) => Number(x.ms));
}

/** Null when there is no film being made: none at all, a finished one, or one that was cancelled. */
export async function filmLive(db: pg.Pool, film: FilmRow): Promise<FilmLive | null> {
  const plan: FilmStage[] = ["draft", ...(hasLookGate(film.brief) ? ["look" as const] : []), "render"];
  const { rows } = await db.query<{ name: FilmStage; status: RunStatus; result: unknown; video: string }>(
    "select s.name, s.status, s.result, v.status as video from stage_runs s join videos v on v.id = s.video_id where s.video_id = $1 and s.name = any($2) order by s.created_at, s.id",
    [film.videoId, plan],
  );
  if (rows.length === 0 || !["active", "waiting"].includes(rows[0]!.video)) return null;

  const runs: Parameters<typeof filmPercent>[1] = {};
  for (const r of rows) {
    const x = (runs[r.name] ??= { rounds: 0, percent: null });
    const now = (r.result ?? {}) as { percent?: unknown };
    if (r.status === "succeeded") Object.assign(x, { rounds: x.rounds + 1, percent: null });
    // A try that stopped has lost its own percent: the film's saved bar still has it.
    else x.percent = typeof now.percent === "number" ? now.percent : film.state.bar?.stage === r.name ? film.state.bar.percent : 0;
  }
  const name = [...plan].reverse().find((s) => runs[s])!;
  const newest = rows.filter((r) => r.name === name).at(-1)!;
  const at = runs[name]!;
  if (newest.status === "succeeded" && name === "render") return null; // the film is made; what follows takes seconds

  const state = newest.status === "succeeded" ? "waiting" : newest.status === "running" || newest.status === "queued" ? "running" : "stopped";
  const live = (newest.result ?? {}) as { note?: unknown; at?: unknown };
  const quiet = typeof live.at === "number" ? (Date.now() - live.at) / 1000 : null;
  const percent = at.percent ?? 100;
  const silent = quiet !== null && quiet >= 120;
  const redo = at.rounds > 0;
  const { storyboard, flatBoard } = film.state;
  const usualMs = 60_000 * phasesFor(name, { storyboard, flatBoard, version: !!film.brief.source, voiced: name === "render" ? plan.includes("look") || redo : redo, redo, change: name === "render" && redo }).reduce((n, p) => n + p.minutes, 0);
  return {
    percent: filmPercent(plan, runs),
    state,
    step: { name, label: FILM_STEP_LABELS[name], round: at.rounds + (state === "waiting" ? 0 : 1), percent },
    note: state === "waiting" ? "Waiting for you" : state === "stopped" ? "Stopped" : newest.status === "queued" ? "Waiting to start" : typeof live.note === "string" ? live.note : FILM_STEP_VERBS[name],
    eta: newest.status === "running" && !silent ? filmEta({ step: name, percent, usualMs, now: Date.now(), pastMs: await pastFilmMs(db, film.videoId, name, film.brief.style, redo), film3d: isBlender(film.brief.style) }) : null,
    activity: newest.status === "running" ? { words: quietWords(quiet), quiet: silent } : null,
  };
}

export async function loadFilmLive(db: pg.Pool, videoId: string): Promise<FilmLive | null> {
  const film = await loadFilm(db, videoId);
  return film ? filmLive(db, film) : null;
}
