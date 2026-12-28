import { hasLookGate, isBlender, isWide } from "@/server/core/film-form";
import type { PictureStatus } from "@/server/mango/steps";
import type { Suggestion } from "@/server/core/post-checks";
import { objectNames } from "@/server/core/film-view";
import { takesSendBack } from "@/server/core/approvals";
import { changeableFilm } from "@/server/db/approvals";
import { claimsOf as evidenceClaims } from "@/server/core/evidence-edit";
import { outlineEstimate, outlineSchema } from "@/server/core/long-form";
import type pg from "pg";
import { STAGE_NAMES, type RunStatus, type StageName } from "@/server/core/pipeline-plan";
import { BREAKER_STAGES, versionsKey, type BreakerStage, type QueueGate, QUEUE_GATES } from "@/server/core/queue-input";
import { buildBeatRows, type BeatRow } from "@/server/core/beat-rows";
import { type Beat, scriptSchema } from "@/server/core/script-contract";
import { wordCount, isLang } from "@/server/core/lang";
import { getDecision, type DecisionDetail } from "@/server/db/decision";
import { readSnapshot } from "@/server/db/approvals";
import { breakerHold } from "@/server/db/breakers";
import { approvalReaders } from "@/server/db/approval-readers";
import { getCachedMediaKey, getOrCreateMediaKey } from "@/server/db/media-key";
import { readNextAction } from "@/server/db/pipeline";
import { getSetting } from "@/server/db/settings";
import { loadSuggestions } from "@/server/db/post-checks";
import { latestContent } from "@/server/db/videos";
import { lastFilmRunEnd, loadFilm, pastScripts } from "@/server/db/films";
import { loadInrRate } from "@/server/db/system-settings";
import { filmUsedInr, memoryNote } from "@/server/core/film-view";
import { algoCounts, type AlgoCounts, boardOpenRows, factFixRows, factRows, type FactRow, storedBoard } from "@/server/mango/content";
import { type FactProof, factProofRows } from "@/server/mango/fact-proof";
import type { FlatBoard } from "@/server/mango/flat-board";
import { type Alike, mostAlike } from "@/server/mango/script-alike";
import type { Storyboard } from "@/server/mango/storyboard";
import { signMediaUrl, stableExpiry } from "@/server/storage/sign";

// Everything /queue shows, read in one place. Read only: nothing here writes (a signed media key is created on first use,
// exactly as the media route's other callers do). The page renders what these return and posts the hash and versions back.

export interface GateClaim {
  text: string;
  kind: "sourced" | "computed";
  detail: string;
}
export type GateContent =
  | {
      /** A Mango film's plan: what the owner approves before anything is voiced or drawn. All of it is AI-written text. */
      kind: "film_plan";
      facts: FactRow[];
      /** fact lines that could not be read: they will not be on the facts screen */
      skipped: string[];
      treatment: string;
      lines: Array<{ id: string; text: string; say?: string; headline?: string }>;
      storyboard?: Storyboard | FlatBoard;
      /** Its test pictures come before the film: approving the plan does not make the film yet. */
      pictures?: true;
      factFixes?: Array<{ wrong: string; show: string }>;
      /** what the check of the fixed storyboard still found */
      factProof?: FactProof[];
      boardOpen?: Array<{ line: string; wrong: string; show: string }>;
      /** An algorithm film: its real counts beside the average. */
      algo?: AlgoCounts;
      /** An earlier film this script is still told most like. */
      alike?: Alike;
      limitInr: number;
      usedInr: number;
    }
  | {
      /** A film's test pictures: what the owner approves before the rest is made. */
      kind: "film_look";
      /** Drawn in the browser, not Blender: no long render follows. */
      quick?: true;
      /** Wide pictures (a 2D long video). */
      wide?: true;
      /** The objects this film builds itself, by name. */
      objects: string[];
      /** The film's new place, and what its check still found wrong when it was kept after its fix (else empty). */
      place?: { name: string; open: string[] };
      /** Signed links; empty when the media key is locked. */
      pictures: string[];
      /** Under each picture: its time and the line being said. Empty for pictures made before these were kept. */
      captions: string[];
      /** The director check: null when none ran, else whether it finished and what it still found wrong. measured and picture
       *  (pictures made since they were kept) say apart what the page's measurements found and what the AI picture check did. */
      check: { checked: boolean; open: string[]; unfixed?: string; measured?: "clear" | "found"; picture?: PictureStatus; looked?: string[]; redrawn?: string[]; checks?: Array<{ name: string; status: "clear" | "found" | "skipped"; why?: string }> } | null;
      /** By when to answer so the next step stays cheap, or null. */
      memory: string | null;
      limitInr: number;
      usedInr: number;
    }
  | {
      kind: "outline";
      /** null when the stored outline could not be read in its usual shape */
      outline: { chapters: Array<{ title: string; line: string; targetS: number; words: number }>; totalS: number; words: number; minMinutes: number; maxMinutes: number } | null;
    }
  | { kind: "script"; title: string; description: string | null; narration: string; words: number; beats: number; beatRows: BeatRow[]; shownForReal: string | null; style: string | null; claims: GateClaim[]; readable: boolean; /** the beats whose voice was given other words than the ones shown */ spoken: Beat[] }
  | { kind: "cost"; totalMicroUsd: number; path: string; models: Array<[string, string]>; items: Array<{ kind: string; provider: string; quoteMicroUsd: number }>; /** AI videos: what each clip asks the video model for, and whether every clip starts from a locked character picture. */ shots?: Array<{ beatId: string; seconds: number; prompt: string }>; character?: boolean }
  | { kind: "video"; src: string | null; shaPrefix: string; captions: "exact" | "approximate" | "check" | "checked"; rewriteLines: number[] }
  | { kind: "evidence"; claims: GateClaim[]; fileSrc: string | null; shaPrefix: string }
  | {
      kind: "publish"; title: string; description: string | null; visibility: string; publishAt: string | null; channel: string; channelTitle: string | null;
      /** the made-for-kids answer saved with the upload details; null when none is saved yet */
      madeForKids: boolean | null;
      /** connected, confirmed channels the owner may pick */
      channels: Array<{ channelId: string; title: string; allowPublic: boolean }>;
      /** public is open only when the global allow-public switch is on and the kill switch is off */
      publicOpen: boolean;
      /** suggested posting times by channel id: own results, test slots and the labelled guess */
      suggestions: Record<string, Suggestion[]>;
      videoSrc: string | null; evidenceShaPrefix: string;
    };

/** What the Cut strip is drawn from; src/ui/domain/queue-strip.ts accepts exactly this shape (the server does not import UI code). */
export interface StripInput {
  runs: Partial<Record<StageName, RunStatus>>;
  openGate: QueueGate | null;
  upload: "publish_approved" | "uploading" | "uploaded" | "upload_failed" | null;
}

export interface QueueVideo {
  videoId: string;
  format: "short" | "long";
  topic: string;
  language: string;
  channelId: string | null;
  waitingSince: string;
  strip: StripInput;
}
export interface GateItem extends QueueVideo {
  kind: "gate";
  gate: QueueGate;
  /** What the page was rendered with; posted back and compared with the live state on every action. */
  hash: string;
  versions: string;
  content: GateContent;
  /** The newest decision on this very content, when it was sent back. */
  sentBackNote: string | null;
  /** A finished film that can be changed: what it has used of its limit, since a change spends more. */
  change?: { limitInr: number; usedInr: number };
  /** False on a finished film's video: a note there is read by no step. */
  canSendBack: boolean;
  /** Publish only: why it cannot be approved yet (no channel chosen, details missing). The card still shows so the owner can fix it; no approve button. */
  blocked?: string;
}
export interface DecisionItem extends QueueVideo {
  kind: "decision";
  decision: DecisionDetail;
}
export interface BreakerItem {
  stage: BreakerStage;
  until: string | null;
}
export interface StrandedUpload {
  uploadId: string;
  videoId: string;
  topic: string;
  approvedAt: string;
}
export interface QueueData {
  items: Array<GateItem | DecisionItem>;
  breakers: BreakerItem[];
  stranded: StrandedUpload[];
}

const MAX_ITEMS = 50;
/** What the cost gate shows from the stored cost plan: the total, the way it is made, every priced item, and (AI videos) what each clip asks for. Reads only; nothing in the body is trusted. */
export function costGateContent(body: unknown): Extract<GateContent, { kind: "cost" }> {
  const b = asObj(body);
  const quote = asObj(b.quote);
  const items = Array.isArray(b.items) ? b.items.map(asObj).map((i) => ({ kind: str(i.kind), provider: str(i.provider), quoteMicroUsd: Number(i.quoteMicroUsd) || 0 })) : [];
  return {
    kind: "cost", totalMicroUsd: Number(str(quote.micro_usd)) || 0, path: str(b.path), models: Object.entries(asObj(b.providers_models)).map(([k, v]) => [k, str(v)] as [string, string]), items,
    ...(Array.isArray(b.shots) ? { shots: b.shots.map(asObj).map((x) => ({ beatId: str(x.beatId), seconds: Number(x.seconds) || 0, prompt: str(x.prompt) })), character: b.character !== undefined } : {}),
  };
}

const asObj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
/** The measured and AI picture statuses a look's check kept, when they are well formed. */
const PICTURE: readonly PictureStatus[] = ["clear", "found", "skipped", "failed", "unseen"];
/** The film's new place from its state (films.state.place), for the look card: its faults only when it was kept with them,
 *  each without its "PLACE <name>" lead. Anything not well formed reads as no place. */
export function lookPlace(state: unknown): { name: string; open: string[] } | undefined {
  const p = asObj(asObj(state).place);
  if (typeof p.name !== "string" || !p.name) return undefined;
  const faults = p.kept === true && Array.isArray(p.faults) ? p.faults.filter((f): f is string => typeof f === "string") : [];
  return { name: p.name, open: faults.map((f) => f.replace(/^PLACE [a-z0-9-]+(?: \((view [^)]+)\))?: /, (_, v: string | undefined) => (v ? `${v}: ` : ""))) };
}

const CHECK_STATUS = ["clear", "found", "skipped"] as const;
/** The page's own checks a look kept, each well formed; anything else is left out. */
const pageChecksOf = (v: unknown): Array<{ name: string; status: (typeof CHECK_STATUS)[number]; why?: string }> =>
  (Array.isArray(v) ? v : []).flatMap((c) => {
    const o = asObj(c);
    if (typeof o.name !== "string" || !o.name || !CHECK_STATUS.includes(o.status as (typeof CHECK_STATUS)[number])) return [];
    return [{ name: o.name, status: o.status as (typeof CHECK_STATUS)[number], ...(typeof o.why === "string" && o.why && { why: o.why }) }];
  });

export function lookCheckStatus(check: Record<string, unknown>): { measured?: "clear" | "found"; picture?: PictureStatus; looked?: string[]; redrawn?: string[]; checks?: ReturnType<typeof pageChecksOf> } {
  const checks = pageChecksOf(check.checks);
  return {
    ...(checks.length && { checks }),
    ...((check.measured === "clear" || check.measured === "found") && { measured: check.measured }),
    ...(PICTURE.includes(check.picture as PictureStatus) && { picture: check.picture as PictureStatus }),
    ...(Array.isArray(check.looked) && { looked: check.looked.map(String) }),
    ...(Array.isArray(check.redrawn) && check.redrawn.length > 0 && { redrawn: check.redrawn.map((f) => `${asObj(f).line}: ${asObj(f).wrong}`) }),
  };
}

export async function mediaSigner(db: pg.Pool): Promise<((rel: string | null | undefined) => string | null) | null> {
  let key: Buffer | null = null;
  try {
    key = (await getCachedMediaKey(db)) ?? (await getOrCreateMediaKey(db));
  } catch {
    key = null; // vault locked: the page still works, without a player
  }
  if (!key) return null;
  const now = Math.floor(Date.now() / 1000);
  // Same URL for the same file within an hour (valid 60-120 min, never shorter than before), so a re-rendered page does not restart a playing video.
  const exp = stableExpiry(now, 3600, 3600);
  return (rel) => {
    if (!rel) return null;
    try {
      return signMediaUrl(rel, exp, key!);
    } catch {
      return null;
    }
  };
}

function claimsOf(script: unknown): { claims: GateClaim[]; parsed: ReturnType<typeof scriptSchema.safeParse> } {
  const parsed = scriptSchema.safeParse(script);
  const claims: GateClaim[] = parsed.success
    ? parsed.data.evidence.map((c) => ({ text: c.text, kind: c.kind, detail: c.kind === "sourced" ? `${c.source_url} - "${c.quote}"` : c.method }))
    : [];
  return { claims, parsed };
}

export async function runsFor(db: pg.Pool, videoId: string): Promise<StripInput["runs"]> {
  const r = await db.query<{ name: string; status: RunStatus }>(
    "select distinct on (name) name, status from stage_runs where video_id = $1 order by name, created_at desc, id desc",
    [videoId],
  );
  const out: StripInput["runs"] = {};
  for (const row of r.rows) if ((STAGE_NAMES as readonly string[]).includes(row.name)) out[row.name as StageName] = row.status;
  return out;
}
export async function uploadFor(db: pg.Pool, videoId: string): Promise<StripInput["upload"]> {
  const r = await db.query<{ status: "publish_approved" | "uploading" | "uploaded" | "upload_failed" }>("select status from uploads where video_id = $1 order by created_at desc limit 1", [videoId]);
  return r.rows[0]?.status ?? null;
}

/** Only the names the look step makes: a stored body can never point the page at another file. */
export const LOOK_PICTURE = /^look-[0-9a-f]{8}-[1-9]\d?\.(jpg|png)$/;

/** A film's money, for the cards that spend more of it. */
async function filmMoney(db: pg.Pool, videoId: string): Promise<{ limitInr: number; usedInr: number } | null> {
  const film = await loadFilm(db, videoId);
  return film && { limitInr: film.limitInr, usedInr: filmUsedInr(film.liveUsd, film.state.spentUsd, await loadInrRate(db)) };
}

/** The plan card of a film made from the app, or null for every other video. */
async function filmPlan(db: pg.Pool, videoId: string, body: unknown): Promise<GateContent | null> {
  const film = await loadFilm(db, videoId);
  if (!film) return null;
  const b = asObj(body);
  if (typeof b.treatment !== "string" || typeof b.facts !== "string" || !Array.isArray(b.lines)) return null;
  const { rows, skipped } = factRows(b.facts);
  const lines = b.lines.map(asObj).filter((l) => typeof l.text === "string").map((l) => ({ id: str(l.id), text: str(l.text), ...(typeof l.say === "string" && { say: l.say }), ...(typeof l.headline === "string" && { headline: l.headline }) }));
  const storyboard = storedBoard(b.storyboard);
  const factFixes = factFixRows(b.factFixes);
  const boardOpen = boardOpenRows(b.boardOpen);
  const algo = algoCounts(b.algo);
  const factProof = factProofRows(b.factProof);
  const alike = film.brief.shape === "ladder" && film.brief.lang === "en" ? mostAlike(lines, await pastScripts(db, videoId)) : null;
  return { kind: "film_plan", facts: rows, skipped, treatment: b.treatment, lines, ...(storyboard && { storyboard }), ...(hasLookGate(film.brief) && { pictures: true as const }), ...(factFixes.length && { factFixes }), ...(boardOpen.length && { boardOpen }), ...(algo && { algo }), ...(factProof.length && { factProof }), ...(alike && { alike }), ...(await filmMoney(db, videoId))! };
}

async function contentFor(db: pg.Pool, gate: QueueGate, snap: Exclude<Awaited<ReturnType<typeof readSnapshot>>, "no_video">, lang: string, videoId: string, sign: Awaited<ReturnType<typeof mediaSigner>>, style: string | null): Promise<GateContent> {
  const c = snap.inputs.content;
  const src = (rel: string | null | undefined) => (sign ? sign(rel) : null);
  if (gate === "outline") {
    const p = outlineSchema.safeParse(c.outline?.body);
    if (!p.success) return { kind: "outline", outline: null };
    const e = outlineEstimate(p.data, isLang(lang) ? lang : "en");
    return { kind: "outline", outline: { chapters: e.chapters, totalS: e.totalS, words: e.words, minMinutes: p.data.length.min_minutes, maxMinutes: p.data.length.max_minutes } };
  }
  if (gate === "script") {
    const plan = await filmPlan(db, videoId, c.script?.body);
    if (plan) return plan;
    const { parsed } = claimsOf(c.script?.body);
    if (!parsed.success) return { kind: "script", title: "Script", description: null, narration: JSON.stringify(c.script?.body ?? null), words: 0, beats: 0, beatRows: [], shownForReal: null, style, claims: [], readable: false, spoken: [] };
    const s = parsed.data;
    return { kind: "script", title: s.title, description: s.description ?? null, narration: s.narration, words: isLang(lang) ? wordCount(s.narration) : s.narration.split(/\s+/).filter(Boolean).length, beats: s.beats.length, beatRows: buildBeatRows(s.beats), shownForReal: s.shown_for_real ?? null, style, claims: claimsOf(s).claims, readable: true, spoken: s.beats.filter((b) => typeof b.spoken_as === "string") };
  }
  if (gate === "look") {
    const files = asObj(c.look_frames?.body).files;
    const pictures = (Array.isArray(files) ? files : []).flatMap((f) => (typeof f === "string" && LOOK_PICTURE.test(f) ? (src(`videos/${videoId}/${f}`) ?? []) : []));
    const captions = asObj(c.look_frames?.body).captions;
    const check = asObj(asObj(c.look_frames?.body).check);
    const film = await loadFilm(db, videoId);
    const quick = !isBlender(film?.brief.style);
    const place = lookPlace(film?.state);
    return { kind: "film_look", ...(quick && { quick }), ...(film && isWide(film.brief.size) && { wide: true as const }), ...(place && { place }), pictures, captions: Array.isArray(captions) ? captions.map(String) : [], check: typeof check.checked === "boolean" ? { checked: check.checked, open: (Array.isArray(check.open) ? check.open : []).map((f) => `${asObj(f).line}: ${asObj(f).wrong}`), ...(typeof check.unfixed === "string" && { unfixed: check.unfixed }), ...lookCheckStatus(check) } : null, objects: objectNames(asObj(c.look_frames?.body).objects), memory: memoryNote(await lastFilmRunEnd(db, videoId), new Date(), "Approve or send back"), ...((await filmMoney(db, videoId)) ?? { limitInr: 0, usedInr: 0 }) };
  }
  if (gate === "cost") return costGateContent(c.cost_plan?.body);
  if (gate === "video") {
    const cap = asObj(c.captions?.body);
    const captions = cap.approximate === true ? (cap.checked_by_owner === true ? "checked" : "approximate") : cap.needs_check === true ? "check" : "exact";
    return { kind: "video", src: src(c.video?.filePath), shaPrefix: (c.video?.sha256 ?? "").slice(0, 12), captions, rewriteLines: Array.isArray(cap.rewrite_lines) ? cap.rewrite_lines.filter((n): n is number => Number.isInteger(n)) : [] };
  }
  const script = await latestContent(db, videoId, "script");
  const scriptClaims = claimsOf(script?.body).claims;
  // The sign-off shows the claims the owner edited and verified (the evidence content), not only the script's first list.
  const edited = evidenceClaims(c.evidence?.body);
  const claims = gate === "evidence" && edited ? edited.map((e) => ({ text: e.text, kind: e.kind, detail: e.kind === "sourced" ? e.source_url + ' - "' + e.quote + '"' : e.method })) : scriptClaims;
  if (gate === "evidence") return { kind: "evidence", claims, fileSrc: src(c.evidence?.filePath), shaPrefix: (c.evidence?.sha256 ?? "").slice(0, 12) };
  const meta = asObj(c.metadata?.body);
  const chans = (await db.query<{ channel_id: string; title: string; allow_public: boolean }>("select channel_id, title, allow_public from youtube_channels where status = 'connected' order by title, channel_id")).rows;
  const publicOpen = (await getSetting(db, "policy.allow_public")) === true && (await getSetting(db, "uploads.kill_switch")) === false;
  return {
    kind: "publish",
    channelTitle: (await db.query<{ title: string }>("select title from youtube_channels where channel_id = $1", [snap.inputs.channelId ?? ""])).rows[0]?.title ?? null,
    madeForKids: typeof meta.made_for_kids === "boolean" ? meta.made_for_kids : null,
    channels: chans.map((r) => ({ channelId: r.channel_id, title: r.title, allowPublic: r.allow_public })),
    publicOpen,
    suggestions: await loadSuggestions(db, "youtube"),
    title: str(meta.title) || "(no title)",
    description: typeof meta.description === "string" ? meta.description : null,
    visibility: str(meta.visibility),
    publishAt: typeof meta.publish_at === "string" ? meta.publish_at : null,
    channel: snap.inputs.channelId ?? "",
    videoSrc: src(c.video?.filePath),
    evidenceShaPrefix: (c.evidence?.sha256 ?? "").slice(0, 12),
  };
}

export async function loadQueue(db: pg.Pool, checkable: ReadonlySet<string> = new Set(), only?: { videoId: string }): Promise<QueueData> {
  const sign = await mediaSigner(db);
  const vids = await db.query<{ id: string; format: "short" | "long"; topic: string; language: string; channel_id: string | null; updated_at: Date; style: string | null; kind: string }>(
    "select id, format, topic, language, channel_id, updated_at, style, kind from videos where status in ('waiting','active') and ($2::uuid is null or id = $2) order by updated_at, id limit $1",
    [MAX_ITEMS * 2, only?.videoId ?? null],
  );
  const parked = await db.query<{ id: string; video_id: string }>("select id, video_id from stage_runs where status = 'needs_decision' order by created_at, id limit $1", [MAX_ITEMS]);
  const parkedByVideo = new Map(parked.rows.map((p) => [p.video_id, p.id]));
  const items: Array<GateItem | DecisionItem> = [];
  for (const v of vids.rows) {
    if (items.length >= MAX_ITEMS) break;
    const base = { videoId: v.id, format: v.format, topic: v.topic, language: v.language, channelId: v.channel_id, waitingSince: v.updated_at.toISOString() };
    const parkedId = parkedByVideo.get(v.id);
    if (parkedId) {
      const decision = await getDecision(db, parkedId, checkable);
      if (decision) items.push({ ...base, kind: "decision", decision, strip: { runs: await runsFor(db, v.id), openGate: null, upload: await uploadFor(db, v.id) } });
      continue;
    }
    const action = await readNextAction(db, v.id, approvalReaders);
    if (action?.kind !== "wait_gate" || !(QUEUE_GATES as readonly string[]).includes(action.gate)) continue;
    const gate = action.gate as QueueGate;
    const snap = await readSnapshot(db, v.id, gate);
    if (snap === "no_video") continue;
    // The publish card carries the form that picks the channel, so it must show while the channel is still missing; every other gate stays hidden until its content is complete.
    const c = snap.inputs.content;
    const blocked = !snap.live.ok && gate === "publish" && c.video && c.metadata && c.evidence ? snap.live.reason : undefined;
    if (!snap.live.ok && blocked === undefined) continue;
    const content = await contentFor(db, gate, snap, v.language, v.id, sign, v.style);
    const liveHash = snap.live.ok ? snap.live.hash : "";
    const changeable = await changeableFilm(db, v.id);
    items.push({
      ...base,
      kind: "gate",
      gate,
      hash: liveHash,
      ...(blocked !== undefined ? { blocked } : {}),
      versions: versionsKey(snap.versions),
      content,
      canSendBack: takesSendBack(gate, v.kind, changeable),
      ...(gate === "video" && changeable ? { change: (await filmMoney(db, v.id)) ?? undefined } : {}),
      sentBackNote: takesSendBack(gate, v.kind, changeable) && liveHash !== "" && snap.last?.decision === "sent_back" && snap.last.hash === liveHash ? await noteOf(db, v.id, gate) : null,
      strip: { runs: await runsFor(db, v.id), openGate: gate, upload: await uploadFor(db, v.id) },
    });
  }
  const breakers: BreakerItem[] = [];
  for (const stage of BREAKER_STAGES) {
    const hold = await breakerHold(db, stage);
    if (hold) breakers.push({ stage, until: hold.until ? hold.until.toISOString() : null });
  }
  const stranded = await db.query<{ id: string; video_id: string; topic: string | null; created_at: Date }>(
    "select u.id, u.video_id, v.topic, u.created_at from uploads u join videos v on v.id = u.video_id where u.status = 'publish_approved' and v.status in ('active','waiting') order by u.created_at limit 20",
  );
  return { items, breakers, stranded: stranded.rows.map((r) => ({ uploadId: r.id, videoId: r.video_id, topic: r.topic ?? "(video)", approvedAt: r.created_at.toISOString() })) };
}

async function noteOf(db: pg.Pool, videoId: string, gate: string): Promise<string | null> {
  const r = await db.query<{ note: string | null }>("select note from approvals where video_id = $1 and gate = $2 and decision = 'sent_back' order by seq desc limit 1", [videoId, gate]);
  return r.rows[0]?.note ?? null;
}
