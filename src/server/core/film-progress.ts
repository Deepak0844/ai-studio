// The live bar of a Mango film: how far the running step is, and the whole film. Pure: no IO, the clock is handed in.
// What can be counted is counted (voice lines, objects, shots, frames). While the AI thinks nothing can be, so the bar
// follows the minutes past films took, and only while something is heard: a dead run's bar stands still.

export type FilmStage = "draft" | "look" | "render";
type PhaseId = "script" | "scriptCheck" | "board" | "boardCheck" | "voice" | "objects" | "pictures" | "pictureCheck" | "corrections" | "change" | "movement" | "movementFix" | "render" | "fix" | "render2";
export interface Phase { id: PhaseId; minutes: number; note: string }

/** Usual minutes: the average of Cutaway films 786e9c19, e49ea54a and 43f263dc (2026-12-25 and 26). */
const PHASES: Readonly<Record<PhaseId, readonly [minutes: number, note: string]>> = {
  script: [2, "Researching and writing the script"],
  scriptCheck: [1, "Checking and correcting the script"],
  board: [11, "Planning every shot"],
  boardCheck: [3, "Checking and correcting the plan of the shots"],
  voice: [11, "Recording the voice"],
  objects: [19, "Building the objects"],
  pictures: [9, "Drawing the pictures"],
  pictureCheck: [1, "A second AI is checking the pictures"],
  corrections: [12, "Correcting the pictures"],
  change: [4, "Making the changes you asked for"],
  movement: [19, "Adding movement and sound"],
  movementFix: [6, "Checking and correcting the movement"],
  render: [9, "Rendering and checking the film"],
  fix: [12, "Fixing what the checks found"],
  render2: [9, "Rendering and checking the film again"],
};

export interface FilmShape {
  storyboard?: boolean;
  flatBoard?: boolean;
  /** The app draws it: no drawing, movement or fix step. */
  appDrawn?: boolean;
  /** A language version: translated, voiced and rendered, never drawn. */
  version?: boolean;
  /** The voice is already recorded. */
  voiced?: boolean;
  /** The owner sent the test pictures back. */
  redo?: boolean;
  /** The owner asked for a change to the finished film. */
  change?: boolean;
}

/** What a step will go through. The one fix round is always counted: a film that needs none jumps ahead. */
export function phasesFor(stage: FilmStage, f: FilmShape): Phase[] {
  const drawing: PhaseId[] = f.appDrawn ? [] : f.change ? ["change", ...(f.storyboard ? ["movementFix" as const] : [])] : ["movement", "movementFix"];
  const ids: PhaseId[] = stage === "draft"
    ? ["script", ...(f.version ? [] : ["scriptCheck" as const]), ...(f.storyboard || f.flatBoard ? ["board" as const, "boardCheck" as const] : [])]
    : [
        ...(f.voiced ? [] : ["voice" as const]),
        ...(stage === "look"
          ? [...(f.storyboard && !f.redo ? ["objects" as const] : []), "pictures" as const, ...(f.appDrawn ? [] : ["pictureCheck" as const, "corrections" as const])]
          : f.version || f.appDrawn ? ["render" as const] : [...drawing, "render" as const, "fix" as const, "render2" as const]),
      ];
  return ids.map((id) => ({ id, minutes: PHASES[id][0], note: PHASES[id][1] }));
}

/** The phase of a step of the film, and of the same step when it is asked to put something right. */
const STEP: Readonly<Record<string, readonly [first: PhaseId, again: PhaseId]>> = {
  treatment: ["script", "scriptCheck"],
  board: ["board", "boardCheck"],
  place: ["objects", "corrections"],
  object: ["objects", "corrections"],
  look: ["pictures", "corrections"],
  build: ["movement", "movementFix"],
  change: ["change", "change"],
  fix: ["fix", "fix"],
  "render and check": ["render", "render2"],
};
/** A check by a second AI belongs to what was made just before it. */
const CHECK_AFTER: Partial<Record<PhaseId, PhaseId>> = { script: "scriptCheck", board: "boardCheck", pictures: "pictureCheck", movement: "movementFix" };

const TOOLS: Readonly<Record<string, string>> = {
  events: "Timing the film",
  still: "Looking at frames of the film",
  contact_sheet: "Looking at frames of the film",
  readcheck: "Checking that the on-screen text can be read",
  sound_check: "Checking the sound",
  object_check: "Checking an object",
};

/** Silence longer than this is not counted as work. */
const GAP_MS = 30_000;
/** Work against its usual time: two thirds of the way at the usual time (steps often take twice as long), then slower and
 *  slower, never quite done. */
const creep = (x: number): number => (x <= 1 ? 0.65 * x : 0.65 + 0.34 * (1 - Math.exp((1 - x) / 1.5)));

export interface FilmProgress {
  /** A step of the film started. `again`: to put right what was already made. `done` and `of`: objects. `shots`: the storyboard's. */
  step(name: string, o?: { again?: boolean; done?: number; of?: number; shots?: readonly string[] }): void;
  voice(line: number, of: number): void;
  /** The AI is writing: any new character is a sign of life. */
  writing(reply: string, chars: number): void;
  /** The AI started one of the film's tools. */
  tool(name: string): void;
  /** The AI wrote a file. */
  file(name: string): void;
  /** The final video render's own 0 to 100, with when it will be ready if the renderer can tell. */
  render(percent: number, ready?: string): void;
  /** Anything else that shows work is going on. */
  alive(): void;
}

export function createFilmProgress(a: { phases: readonly Phase[]; from?: number; write(percent: number, note: string): void; now?: () => number }): FilmProgress {
  const { phases } = a;
  const now = a.now ?? Date.now;
  const total = phases.reduce((n, p) => n + p.minutes, 0);
  const from = a.from ?? 0;
  let last = from;
  let start: number | null = null; // where this try's own count began
  let cur = -1; // no phase yet
  let heard = now();
  let worked = 0; // ms of work heard in this phase, or in its present item
  let items: { done: number; of: number } | null = null;
  let exact: number | null = null;
  let shots: readonly string[] = [];
  const drawn = new Set<string>();
  let base = ""; // the work itself; a tool's line is shown over it until the AI's next reply
  let note = "";
  let reply = "";

  const part = (): number => {
    const usual = phases[cur]!.minutes * 60_000;
    if (exact !== null) return exact;
    if (items) return Math.min(1, (items.done + creep(worked / (usual / items.of))) / items.of);
    // Written shots fill half; time fills what is left, as shots are often drawn again (398c78d4: all 16 written in 35 s, then 5 minutes of redrawing).
    const written = shots.length ? (0.5 * drawn.size) / shots.length : 0;
    return written + (1 - written) * creep(worked / usual);
  };
  const emit = () => {
    if (cur >= 0) {
      const before = phases.slice(0, cur).reduce((n, p) => n + p.minutes, 0);
      const raw = (100 * (before + phases[cur]!.minutes * part())) / total;
      start ??= Math.min(raw, 99);
      // A try that carries on may count from lower than the bar was: what is left to do then fills what is left of the bar.
      const at = start < from ? from + ((99 - from) * (raw - start)) / (100 - start) : raw;
      last = Math.max(last, Math.min(99, Math.floor(at)));
    }
    if (note) a.write(last, note);
  };
  const beat = () => {
    const t = now();
    worked += Math.min(GAP_MS, Math.max(0, t - heard));
    heard = t;
  };
  const say = (text: string) => { base = note = text; };
  /** Phases only go forward: a step seen again late is part of where the film already is. */
  const enter = (id: PhaseId): boolean => {
    const i = phases.findIndex((p) => p.id === id);
    if (i <= cur) return i === cur && i >= 0;
    cur = i;
    worked = 0;
    items = exact = null;
    drawn.clear();
    return true;
  };
  const count = (done: number, of: number) => {
    if (!(of > 0)) return;
    if (items?.done !== done) worked = 0;
    items = { done: Math.min(done, of), of };
  };

  return {
    step(name, o = {}) {
      beat();
      const phase = cur >= 0 ? phases[cur]!.id : null;
      const work = name === "review" ? (phase && CHECK_AFTER[phase]) : STEP[name]?.[o.again ? 1 : 0];
      // A sent-back round has no part of its own for objects: they count with the pictures, or with the corrections after them.
      const id = work === "objects" && !phases.some((p) => p.id === "objects") ? (phase === null || phase === "pictures" ? "pictures" : "corrections") : work;
      if (o.shots) shots = o.shots;
      const here = id ? enter(id) : false;
      say(work ? PHASES[work][1] : note || "The AI is working");
      if (here && id === "objects" && o.of) {
        count(o.done ?? 0, o.of);
        say(`Building object ${Math.min((o.done ?? 0) + 1, o.of)} of ${o.of}`);
      }
      emit();
    },
    voice(line, of) {
      beat();
      if (enter("voice")) count(line, of);
      say(`Recording the voice: line ${Math.min(line + 1, of)} of ${of}`);
      emit();
    },
    writing(id) {
      beat();
      if (id !== reply) note = base;
      reply = id;
      emit();
    },
    tool(name) {
      beat();
      if (Object.hasOwn(TOOLS, name)) note = TOOLS[name]!;
      emit();
    },
    file(name) {
      beat();
      const id = /(?:^|\/)shots\/([\w-]+)\.js$/.exec(name)?.[1];
      const i = id ? shots.indexOf(id) : -1;
      if (i >= 0) {
        drawn.add(id!);
        const phase = cur >= 0 ? phases[cur]!.id : null;
        const doing = phase === "pictures" ? "Drawing" : phase === "movement" ? "Adding movement to" : "Correcting";
        say(`${doing} shot ${i + 1} of ${shots.length}`);
      }
      emit();
    },
    render(percent, ready) {
      beat();
      const p = Math.max(0, Math.min(100, percent));
      exact = 0.9 * (p / 100); // the checks of the finished file come after the last frame
      say(`Rendering the final video: ${Math.round(p)}%${ready ? `, ${ready}` : ""}`);
      emit();
    },
    alive() {
      beat();
      emit();
    },
  };
}

interface Reporting {
  progress?(percent: number, note?: string): void;
  log(line: string): void;
}
/**
 * The renderer reports 0 to 100 for every job, however small. Only the final video render may move the film's bar; the
 * rest would jump it to the end. Every line it prints shows that it is drawing.
 */
export function filmRenderer<C extends Reporting, R extends { job: { kind: string } }, A extends unknown[], T, F>(
  inner: { run(ctx: C, req: R): Promise<T>; finish(ctx: C, ...rest: A): Promise<F> },
  progress: FilmProgress,
): { run(ctx: C, req: R): Promise<T>; finish(ctx: C, ...rest: A): Promise<F> } {
  const heard = (ctx: C): C => ({ ...ctx, progress: undefined, log: (line: string) => (progress.alive(), ctx.log(line)) });
  return {
    run: (ctx, req) => inner.run(req.job.kind === "video" ? { ...heard(ctx), progress: (p: number, note?: string) => progress.render(p, note) } : heard(ctx), req),
    finish: (ctx, ...rest) => inner.finish(heard(ctx), ...rest),
  };
}

/** Each step's share of the working time, from the same three films. Test pictures: first round, then the owner's redo. */
const SHARE: Readonly<Record<FilmStage, readonly [first: number, redo: number]>> = { draft: [13, 0], look: [36, 14], render: [37, 0] };

/** The whole film, 0 to 99. `rounds`: how often the step was finished; `percent`: how far the present try is, or null.
 *  A step sent back again holds its place until the film goes on. */
export function filmPercent(plan: readonly FilmStage[], runs: Partial<Record<FilmStage, { rounds: number; percent: number | null }>>): number {
  let at = 0;
  let total = 0;
  plan.forEach((stage, i) => {
    const [first, redo] = SHARE[stage];
    total += first + redo;
    const r = runs[stage];
    if (!r) return;
    const p = (r.percent ?? 0) / 100;
    const later = plan.slice(i + 1).some((s) => runs[s]);
    at += later || r.rounds > 1 ? first + redo : r.rounds === 1 ? first + redo * p : first * p;
  });
  return Math.min(99, Math.floor((100 * at) / total));
}

/** How long ago something was last heard, in seconds, as the page says it. */
export function quietWords(seconds: number | null): string {
  if (seconds === null) return "starting";
  const s = Math.max(0, Math.round(seconds));
  const n = s < 60 ? s : Math.floor(s / 60);
  const unit = `${s < 60 ? "second" : "minute"}${n === 1 ? "" : "s"}`;
  return s < 120 ? `last activity ${n} ${unit} ago` : `no activity for ${n} ${unit}`;
}
