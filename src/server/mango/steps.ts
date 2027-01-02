import { createHash } from "node:crypto";
import path from "node:path";
import { isCartoonWorld, checksItsLook, isCutaway3d, isFlat, isOpen3d } from "@/server/core/film-form";
import { factProofPrompt, type FactProof, judgeProof, proofInput, proofSources } from "./fact-proof";
import type { ReadPage } from "@/server/net/read-page";
import { answered, checkResult, sourcesReviewPrompt, type CheckResult, LADDER_CHECK, LADDER_OPENING_CHECK, BOARD_NOTE_CHECK, algoReviewPrompt, ladderReviewPrompt, coldListenerPrompt, dropMotionOnly, keptLookPrompt, keptLookRedraw, noProgress, parseFindings, redrawPrompt, reviewPrompt, type Finding, scriptReviewPrompt, storyboardReviewPrompt, stillsRedraw, stillsReviewPrompt, motionRedraw } from "./review";
import type { EngineUsage } from "@/server/db/engine-runs";
import { lengthNotes, minTurnsFor, parseTurns, type Turns } from "./ladder";
import type { EngineSession } from "@/server/engine/args";
import { KnownFailure } from "@/server/core/paid-call";
import { castTask } from "./cast";
import { cutawayHere, isCutawayStep } from "./cutaway-prompts";
import { flatLimits, flatNotes, flatProblems, parseFlatBoard } from "./flat-board";
import { flatBoardFix, flatBoardReview, flatBoardTask, flatHere, flatLookNote, flatLookTask, flatMotionTask, flatPicturesFix, flatPicturesReview } from "./flat-prompts";
import { extractLessonsPrompt, formatLessons, PAGE_FAULT, parseLessonRules, scriptLessonPrompt } from "./lessons";
import { type Algo, ALGO_CODE, ALGO_FILE, ALGO_KEEP, parseAlgo } from "./algo";
import { ALGO_CHECK, ALGO_SHOTS, algoBoardNotes, algoBoardProblems } from "./algo-board";
import { type AlgoResult, type AlgoRun, runReport } from "./algo-run";
import { ANSWER_FILE, answerProblems, shapeProblems, SIDECAR } from "./shape-check";
import { parseRiddle } from "./riddle";
import { lengthProblems, spokenSeconds } from "./length-check";
import { hardWords, isLong, isStyle, ladderNotes, lineMax, lineProblems } from "./script-lines";
import { alikeNotes, type PastScript } from "./script-alike";
import { tamilNotes } from "./tamil-lines";
import { ANIMI_PROMPTS } from "@/server/animi/prompts";
import { isAnimiStyle } from "@/server/animi/jobs";
import { boardScales } from "./scale";
import { briefText, PROMPTS as MANGO_PROMPTS, animateDrafts, animateTask, draftedTask, stillsTask, stillsNote, storyboardFix, objectAddTask, objectFix, objectTask, placeFix, placeTask, storyboardTask, BOARD_NOTE, type FilmBrief } from "./prompts";
import { placeFits, type SavedPlace } from "./place-library";
import type { PageCheck } from "./tools";
import { flatData, flatTimes } from "./algo-flat";
import { boardFor, keepShotFields, objectSchema, parseStoryboard, processesThrough, type ObjectSpec, type PlaceChoice, type PlaceSpec, placeLayers, type Storyboard, storyboardProblems, textLimits, turnNotes } from "./storyboard";
import type { FilmSeed } from "@/server/db/films";
import { parseLabels, translationProblems } from "./translation-check";
import { parseLines, readLines, type FilmLine, type Voiced } from "./voice";
import type { Subject } from "@/server/models/subject";

/** The longest a language version may be spoken: under the final check's 180 s, with room for the pictures' own pauses. */
export const VERSION_MAX_S = 170;


/** What the AI picture check did: looked and found nothing, looked and found faults, was not run because every shot still had a
 *  measured fault, gave no answer, or was started and its end never seen. */
export type PictureStatus = "clear" | "found" | "skipped" | "failed" | "unseen";
interface PictureCheck { ready: boolean; sheet(only?: string[]): Promise<boolean>; /** Absent: measured only, no AI look. */ prompt?: string; rounds: number; redraw(found: Finding[], again: boolean): string; /** Its pictures are measured by the page: after the one look and one fix they are only measured again, free. */ measured?: "stills" | "motion" }

// The order of a film: research and treatment (owner), voice, sample frames (owner, only if asked for), build, render and
// check, one fix round. All AI steps are one session, as the terminal's film was (plan 2026-11-30, option A). Everything it
// touches is handed in, and its whole progress is one plain record that is saved after every change, so a film continues
// where it stopped.

export type AiStep = "treatment" | "board" | "object" | "place" | "look" | "build" | "review" | "fix" | "change";
/** The runs that write the film's page, objects and place: the app copies their folder next. */
const DRAWS: ReadonlySet<AiStep> = new Set(["object", "place", "look", "build", "fix", "change"]);
const copyFixTask = (why: string): string =>
  `The app could not copy film/ after your last run: ${why} Fix only that: rename the file and fix what imports it, or delete it if nothing uses it. Change nothing else.`;
export interface AiRequest {
  step: AiStep;
  prompt: string;
  session: EngineSession;
  /** Which read-only files it gets: the treatment's (no demo), or all of the film's. */
  seed: "treatment" | "film" | "review" | "script";
  /** Claude's built-in web search: the research and treatment step only. */
  search: boolean;
  inputs: Record<string, string>;
  keepWork: boolean;
  /** A redraw after the director check: not started without enough money left to finish one. */
  fixRound?: boolean;
}
/** `reloadUsd`: what reopening the run's saved chat can cost, as of its last reply. */
export type AiOutcome = { reloadUsd?: number; /** How big the chat was at its last reply. */ chatTokens?: number } & (
  | { ok: true; usd: number; usage: EngineUsage; turns: number; text?: string }
  | { ok: false; limit: true; resumeAt: Date; usd: number; usage?: EngineUsage; turns?: number }
  | { ok: false; limit: false; message: string; noSession?: boolean; notStarted?: boolean; usd: number; usage?: EngineUsage; turns?: number });

/** faults: the page's SHOT lines on the app's own shots; todo: what the storyboard asks that the app cannot give. */
export type ShotDraft = { faults: string[]; todo: string[] };

export interface FilmDeps {
  ai(r: AiRequest): Promise<AiOutcome>;
  /** A fresh AI edits the script before the owner sees it. */
  editScript?: boolean;
  /** Opens a source page. With it, the film's sourced facts are checked against their pages before the owner approves. */
  readPage?: ReadPage;
  /** The scripts of the films made just before this one. */
  pastScripts?(): Promise<PastScript[]>;
  /** A file the AI wrote (path relative to its work folder), or null. */
  readWork(rel: string): Promise<string | null>;
  /** An algorithm film: runs its code in the sealed box (the same code is run once). Throws a KnownFailure when the box does not answer. */
  algorithm?(): Promise<AlgoResult>;
  /** Copies the AI's film folder as every later step does; null when it copies, else the app's reason it cannot. */
  copyProblem?(): Promise<string | null>;
  /** Puts a file back in the AI's work folder (an object's earlier drawing, when its fix made it worse). */
  writeWork?(rel: string, text: string): Promise<void>;
  voice(lines: FilmLine[]): Promise<Voiced>;
  /** A storyboard film: each shot's still time, then one picture per shot (stills) or three (movement) for a checker. */
  shotStills?(): Promise<number[]>;
  stillsSheet?(only?: string[]): Promise<boolean>;
  /** Writes the first version of every shot from the storyboard and draws it, free: what the page measured, and what the app
   *  could not do itself. Null: not written (the AI draws them all). */
  draftShots?(): Promise<ShotDraft | null>;
  /** The film has only the test tone, the app now speaks, and the page can follow a new voice. */
  voiceOwed?(): Promise<boolean>;
  /** Gives the page the app wrote the times of a new voice. */
  retimePage?(durations: Record<string, number>): Promise<void>;
  /** The approved stills' shots that the app wrote start to move (nothing else in them changes); how many. */
  startMoving?(): Promise<number>;
  /** Draws one object alone for the checker and returns what the page measured; null: it could not be drawn. */
  objectSheet?(name: string): Promise<{ faults: string[] } | null>;
  /** Objects kept from earlier films; `useSaved` puts one into this film (code and storyboard entry) and returns it. */
  savedObjects?(): Promise<ObjectSpec[]>;
  useSaved?(name: string, spec?: ObjectSpec): Promise<ObjectSpec | null>;
  /** Writes the film's storyboard and copies it to the film, where the owner reads it. */
  writeBoard?(text: string): Promise<void>;
  /** The kept object built most like this one, and its code, for the AI to learn from; null when none is. */
  exampleFor?(spec: ObjectSpec): Promise<{ what: string; code: string } | null>;
  /** Saves these objects of the film for later ones. */
  keepObjects?(names: string[]): Promise<void>;
  /** Draws the film's new place alone for the app's free check and returns what the page measured; null: it could not be drawn. */
  placeSheet?(name: string): Promise<{ faults: string[] } | null>;
  /** Places kept from earlier films (and the built-in ready ones); `useSavedPlace` puts a kept one into this film
   *  (film/places/, and the storyboard's place when it is that one) and returns it. */
  savedPlaces?(): Promise<SavedPlace[]>;
  useSavedPlace?(name: string): Promise<PlaceSpec | null>;
  /** Saves the film's new place for later ones. */
  keepPlace?(name: string): Promise<void>;
  /** The pictures of these objects and of the new place, drawn alone, for a checker; false: there are none. */
  sourcesSheet?(objects: string[], place?: string): Promise<boolean>;
  /** Free deterministic faults (`SHOT` / `MOTION`) from the last sheet; non-empty skips the paid Vision Judge. */
  measuredFaults?(gate: "stills" | "motion"): Promise<Finding[]>;
  /** What the page's own checks (flows, word timing) said on the sheet just drawn. */
  pageChecks?(): Promise<PageCheck[]>;
  /** Active generic lessons from earlier films: about the pictures of this style, or about scripts. */
  lessons?(about?: "script"): Promise<string[]>;
  /** Persists a distilled generic lesson (non-fatal). */
  recordLesson?(rule: string, source: "send_back" | "fault", about?: "script"): Promise<void>;
  motionSheet?(only?: string[]): Promise<boolean>;
  /** A storyboard film: the ready parts a shot may name. */
  partNames?: string[];
  /** A storyboard film: the places a shot may name, from the places index. */
  places?: PlaceChoice[];
  /** A language version only: what its main film was approved with. */
  seed?: FilmSeed | null;
  /** A language version only: puts the main film's facts, plan and sidecar into film/ once its lines are translated. */
  useSeed?(): Promise<void>;
  /** A language version only: brings the main film's drawing over, and moves its time and labels to the new voice (no AI). */
  retime?(durations: Record<string, number>): Promise<void>;
  /** Draws the sample frames for the owner to look at; returns their files. */
  frames(times: number[]): Promise<string[]>;
  /** Open 3D films: draws the same moments from the built page and lays each beside the approved picture. False when no sheet could be made. */
  builtLook?(times: number[]): Promise<boolean>;
  /** An Anything in 3D film: the kit it really draws with (a language version keeps its main film's). */
  kit?: 1 | 2 | 3;
  /** `warnings` are for the owner only: they never start a fix round. */
  render(): Promise<{ finalPath: string; failures: string[]; warnings?: string[] }>;
  /** Draws the director check's pictures (all lines, or only these); false when they cannot be made. */
  reviewSheet?(durations: Record<string, number>, only?: string[]): Promise<boolean>;
  /** Anything in 3D only: a free look at the page's own text for a page that bypasses the kit. */
  kitBypass?(): Promise<Finding | null>;
  /** Anything in 3D kit 2: the owner's subject pick, told to every new drawing session. */
  subject?: Subject | null;
  /** Anything in 3D kit 2 with a picked model: why the drawing did not use it, or null. Runs after the look and the build. */
  subjectCheck?(): Promise<string | null>;
  save(state: FilmState): Promise<void>;
  now(): number;
  newId(): string;
}

/** The price (US dollars) of writing a saved chat into the cache again, over which a drawing run starts a new session. About 100k tokens
 *  at the 5-minute cache's price. */
export const BIG_CHAT_USD = 0.25;
/** A storyboard film's drawing chat goes on (the next object, a fix) while it is no bigger than this and no older than
 *  CHAT_WARM_MS. The 5-minute cache can be gone by then and the chat is written again (at most $0.20): the 17% saving
 *  measured on 7 films (run.ts) counts those. Replayed on 20 films (2026-12-25): the price of a new chat for each run, with the work remembered; one chat for
 *  the whole film would have cost 42% more, as every reply reads all of it again. */
export const BIG_CHAT_TOKENS = 80_000;
export const CHAT_WARM_MS = 55 * 60_000;
/** A run cut off part way carries on in its chat, cold or not, up to this size: over it, starting anew from the files is cheaper. */
export const CUT_OFF_CHAT_TOKENS = 150_000;
const SAME_CHAT = "This is the same film and the same chat: where the task below says to read a file you have already read here, do not read it again.";
const CUT_OFF = "An earlier run of this task was stopped part way, and its chat was too big to reopen. What it made is in film/: read that first, keep what is done, and finish only what is missing or wrong.";
const DRAWING_STEPS: readonly AiStep[] = ["look", "build", "fix", "change"];
/** Fix rounds an object gets before it is kept as drawn. */
const OBJECT_FIXES = 1;
/** Fix rounds the film's new place gets before it is kept as drawn, with its faults shown. */
export const PLACE_FIXES = 1;
export type Gate = "treatment" | "look";
export interface ReportRow { step: string; minutes: number; turns: number; input: number; output: number; cacheRead: number; cacheWrite: number; usd: number }
export interface FilmState {
  brief: FilmBrief;
  /** The shape problems (ladder or story) a repair run is working on. Set only while that run is open, so a stopped repair resumes as a repair. */
  shapeFix?: string[];
  /** What the script still lacks for the length picked, told to the owner at script approval. */
  lengthNote?: string;
  done: Array<"treatment" | "voice" | "look" | "build" | "retime" | "render">;
  gate: { id: Gate; files: string[] } | null;
  /** The owner's words for the next run. */
  notes: string | null;
  /** The film's AI session: the research's, then the drawing's. */
  session?: string;
  /** That session's last run: which step it was, how big the chat was at its end, and when. */
  lastChat?: { step: AiStep; tokens?: number; at: number };
  /** The drawing runs have their own session: the research conversation is not carried into every drawing reply. */
  drawing?: true;
  /** The id of the last send-back whose note was given to the AI, so each one is applied once. */
  appliedSendBack?: string;
  /** The same for the test pictures of a 3D film. */
  appliedLookSendBack?: string;
  /** Stop at six sample frames before the build. Off by default. */
  reviewFrames: boolean;
  /** Anything in 3D: the kit version the film started with (2 = bright look, models, action). Absent: an older film, kit 1. */
  kit?: 2 | 3;
  /** The step whose run was started and has not finished: its session is continued. */
  open: AiStep | null;
  /** `warnings`: lines kept though no take passed its word check. */
  voice: { durations: Record<string, number>; words: Voiced["words"]; warnings?: string[] } | null;
  checks: string[] | null;
  /** A new Cutaway 3D film: a storyboard before drawing, stills before movement. Absent: drawn as before. */
  storyboard?: true;
  /** A new 2D film: its own storyboard (flat-board.ts), then one finished picture a shot, then movement on the same drawing.
   *  Never set with `storyboard`, which also turns on Cutaway's objects and places. */
  flatBoard?: true;
  /** A new algorithm film: the app draws it in 2D from its real run (algo-flat.ts). No storyboard, no AI drawing or picture check. */
  appDrawn?: true;
  /** A storyboard film's objects, built and passed one by one before any picture. `reviewing`: an older film's paid check.
   *  `adds`: brought from the library, and what this film adds to it. */
  objects?: Record<string, { stage: "building" | "fixing" | "checking" | "reviewing" | "passed" | "failed"; round: number; faults: Finding[]; hash?: string; saved?: true; kept?: true; adds?: { parts: string[]; moves: string[] }; before?: { code: string; faults: Finding[]; badness: number }; fromLook?: true }>;
  /** The film's one new place (STORYBOARD.json "place"): checked free by the app's page, never by a paid look. `saved`: brought
   *  from the library; `kept`: still has faults after its fix; `before`: the drawing before the fix, while it is checked. */
  place?: { name: string; stage: "building" | "fixing" | "checking" | "passed"; round: number; faults: string[]; hash?: string; saved?: true; kept?: true; before?: { code: string; entry: string | null; faults: string[] }; fromLook?: true };
  /** The one look at the new objects and place before any shot is made with them. Left at checking: its end was never seen,
   *  and it is not bought again. */
  sourceCheck?: "checking" | "done";
  /** The moments of the approved stills. */
  lookTimes?: number[];
  /** The app wrote the shots of this film: what it measured in them and left to the AI. */
  drafted?: ShotDraft;
  /** A storyboard film's movement: added, then compared with the approved stills. */
  motion?: "drawn" | "kept";
  /** Shots whose movement still does not explain, told to the owner with the film. */
  motionLeft?: string[];
  /** Where the storyboard stands. Once set, the research is not run again (an owner's note clears it). */
  board?: "writing" | "checking" | "done";
  /** The storyboard's own chat: the research chat is kept for a script sent back. */
  boardSession?: string;
  /** Before boardCheck (an older film): what the storyboard check found. Read once into boardCheck. */
  boardFound?: Finding[];
  /** The storyboard check: its answer on the storyboard as written, and the faults its one fix round was given (set once that
   *  ran; [] when the fix had only the app's own notes). Each is kept so it is never bought twice; a check that gave no
   *  answer stops the film, and only Run again asks it again.
   *  `before`: the storyboard as it was before the fix, kept until what the fix deleted from it is put back. */
  boardCheck?: { first?: CheckResult; fix?: Finding[]; before?: string };
  /** What the check found and the one fix changed, for the owner to look at in the storyboard. */
  boardOpen?: Finding[];
  /** The wrong "how it works" claims the fix put right, for the owner to read with the storyboard. */
  boardFacts?: Finding[];
  /** How the script check went (absent: not run). One with no answer is told to the owner (ownerWarnings). */
  scriptCheck?: Pick<CheckResult, "status" | "message"> & { /** Found on a script sent back: told to the owner, never edited over their note. */ left?: string[] };
  /** The fact check, and the facts file it read: a changed file is checked again. */
  factProof?: { of: string; rows: FactProof[] };
  /** The script editor, once a film: the edits still to be applied, or done. */
  scriptEdit?: Finding[] | "done";
  /** The plan is written but could not be checked (the box was down): the next try checks it and does not research again. */
  written?: true;
  fixed: boolean;
  /** What the owner should check before publishing (a downloaded file with an unclear source). */
  warnings?: string[];
  /** Moments where the finished film lost what the owner approved in the test pictures, and was not put right. */
  lookDrift?: string[];
  /** A finished film sent back: the note is still to be applied, applied and being measured, or waiting for its render. */
  changing?: "drawing" | "checking" | "rendering";
  /** The id of the last such send-back, so each one is applied once. */
  appliedVideoSendBack?: string;
  /** What the owner asked after seeing pictures or the video, and what the AI said it did. */
  chat?: Array<{ gate: "look" | "video"; note: string; reply: string }>;
  /** The director check: done once a film. `open` is what it still found wrong. */
  /** checked: an AI picture check ran and its answer is what open shows. measured: what the page's own measurements found (a
   *  check that measures). picture: what the AI picture check did, said apart: it never reads as passed when it did not run.
   *  redrawn (the list): what the AI look found and was then drawn again; only measured since, so the owner looks at those.
   *  Stage redrawn: the redraw ran and was saved, and what follows it has not started, so a Retry does not draw again. */
  review?: { stage: "checking" | "redraw" | "redrawn" | "rechecking" | "done"; checked: boolean; open: Finding[]; round?: number; unfixed?: string; sourced?: true; looked?: true; measured?: "clear" | "found"; picture?: PictureStatus; redrawn?: Finding[]; checks?: PageCheck[] };
  /** The owner's note on the test pictures or the finished film: what each file was before its drawing run, then what that run changed (a shot's id,
   *  "object/NAME", "place/NAME" or "shared"); open is what is wrong and is told to the owner, not drawn again. */
  sentBack?: { open: Finding[]; before?: Record<string, string>; changed?: string[] };
  /** This step's drawing is saved as made but the app cannot copy it: Retry has it repaired first, it is not drawn again. */
  uncopied?: AiStep;
  /** The subject model check failed on this step's drawing. While `recheck`, Retry checks the same drawing again (free);
   *  after a second failure Retry draws again (paid). */
  subjectFail?: { step: "look" | "build"; recheck: boolean };
  finalPath: string | null;
  /** How far the video page's bar was, for the step it belongs to. */
  bar?: { stage: string; percent: number };
  spentUsd: number;
  /** What reopening the film's saved chat can cost: its size at the last reply, priced as a fresh cache write. */
  reloadUsd?: number;
  rows: ReportRow[];
}
/** How often the director check may send a drawing back before the owner sees it. */
const roundsFor = (style?: FilmBrief["style"]): number => (checksItsLook(style) ? 3 : 1);
/** What the owner should check beside the finished film: the render's warnings (replaced at each render), the voice's, a script check
 *  that gave no answer, the approved pictures the film drifted from, and the shots whose movement may not explain. */
export const ownerWarnings = (s: FilmState): string[] => [
  ...(s.warnings ?? []),
  ...(s.voice?.warnings ?? []),
  ...(s.scriptCheck && !["passed", "found", "skipped"].includes(s.scriptCheck.status) ? [`The script check gave no answer (${s.scriptCheck.status}: ${s.scriptCheck.message ?? "no reason given"}), so no second reader edited the script.`] : []),
  ...(s.scriptCheck?.left ?? []).map((f) => `The script check still finds, on your changed script: ${f}`),
  ...(s.lookDrift ?? []),
  ...(s.motionLeft ?? []),
];

export const newFilmState = (brief: FilmBrief, o: { reviewFrames?: boolean } = {}): FilmState => ({ brief, done: [], gate: null, notes: null, reviewFrames: o.reviewFrames ?? false, open: null, voice: null, checks: null, fixed: false, finalPath: null, spentUsd: 0, rows: [], ...(isOpen3d(brief.style) && { kit: 3 as const }), ...(isCutaway3d(brief.style) && !brief.source && (brief.shape === "algorithm" ? { appDrawn: true as const, reviewFrames: true } : { storyboard: true as const, reviewFrames: true })), ...(isFlat(brief.style) && brief.checkPictures && !brief.source && { flatBoard: true as const, reviewFrames: true }) });

export type FilmOutcome =
  | { status: "waiting"; gate: Gate; files: string[] }
  | { status: "paused"; until: Date }
  | { status: "failed"; message: string }
  | { status: "done"; finalPath: string; failures: string[] };

class Stop extends Error {
  constructor(readonly outcome: FilmOutcome) { super("stop"); }
}

export async function runFilm(deps: FilmDeps, s: FilmState, decision?: { approve: true } | { notes: string } | { change: string }): Promise<FilmOutcome> {
  if ("sessions" in s) return { status: "failed", message: "This film was started before the one-session change and cannot be continued. Start a new one." };
  if (decision && "change" in decision) {
    if (!s.done.includes("render")) throw new Error("only a finished film can be changed");
    s.notes = decision.change.slice(0, 4000);
    s.changing = "drawing";
    s.done = s.done.filter((x) => x !== "render");
    s.checks = null;
    s.finalPath = null;
    s.fixed = false;
    await deps.save(s);
  } else if (decision) {
    if (!s.gate) throw new Error("nothing is waiting for an answer");
    if ("approve" in decision) {
      s.done.push(s.gate.id);
      s.notes = null;
      delete s.sentBack;
      // The owner kept the pictures: their objects are saved (not one that was only kept after its fixes ran out). A full disk must not undo the approval.
      // The same for the film's new place: saved only when it passed its check here, not brought from the library or kept with faults.
      // Nor one the pictures check still finds wrong (its fix was cut off): a later film would start from that fault.
      const wrong = (source: string) => !!s.review?.open.some((f) => f.where === source);
      if (s.gate.id === "look" && s.place?.stage === "passed" && !s.place.kept && !s.place.saved && !wrong(`place/${s.place.name}`)) await deps.keepPlace?.(s.place.name).catch(() => undefined);
      if (s.gate.id === "look" && s.objects) await deps.keepObjects?.(Object.keys(s.objects).filter((n) => s.objects![n]!.stage === "passed" && !s.objects![n]!.kept && !wrong(`object/${n}`))).catch(() => undefined);
      s.gate = null;
      await deps.save(s);
    } else {
      const sentBackLook = s.gate.id === "look", sentBackScript = s.gate.id === "treatment";
      const script = sentBackScript ? ((await deps.readWork("film/lines.json").catch(() => null)) ?? "") : "";
      const openFaults = sentBackLook ? (s.review?.open ?? []).map((f) => `${f.line}: ${f.wrong}`) : [];
      s.notes = decision.notes.slice(0, 4000);
      // A changed script gets a new storyboard.
      if (sentBackScript) { delete s.board; delete s.boardSession; delete s.boardFound; delete s.boardCheck; delete s.boardOpen; delete s.boardFacts; delete s.objects; delete s.scriptEdit; delete s.scriptCheck; }
      // The owner's redraw is checked like the first drawing, so they are not the one who finds its faults.
      if (sentBackLook && !s.appDrawn) { s.sentBack = { open: s.review?.open ?? [] }; delete s.review; }
      // Save the owner's decision BEFORE any optional lesson-extraction call so a crash/retry never re-buys it.
      s.gate = null;
      await deps.save(s);
      if (((sentBackLook && !s.appDrawn) || sentBackScript) && deps.recordLesson && s.notes) {
        const from = deps.now();
        const prompt = sentBackScript ? scriptLessonPrompt(s.notes, script, (await deps.lessons?.("script").catch(() => [])) ?? []) : extractLessonsPrompt(s.notes, openFaults);
        const r = await deps.ai({ step: "review", prompt, session: { id: deps.newId(), resume: false }, seed: "script", search: false, inputs: {}, keepWork: false }).catch(() => null);
        if (r) {
          s.spentUsd += r.usd;
          const u = r.usage;
          if (r.usd || u) s.rows.push({ step: "review", minutes: (deps.now() - from) / 60_000, turns: r.turns ?? 0, input: u?.inputTokens ?? 0, output: u?.outputTokens ?? 0, cacheRead: u?.cacheReadTokens ?? 0, cacheWrite: u?.cacheCreationTokens ?? 0, usd: r.usd });
          await deps.save(s);
          if (r.ok) for (const rule of parseLessonRules(r.text)) await deps.recordLesson(rule, "send_back", ...(sentBackScript ? ["script" as const] : [])).catch(() => undefined);
        }
      }
    }
  }
  if (s.gate) return { status: "waiting", gate: s.gate.id, files: s.gate.files };
  // A stop-motion film is asked in its own words, and has no sample-frame step.
  const animi = isAnimiStyle(s.brief.style);
  const PROMPTS = animi ? ANIMI_PROMPTS : MANGO_PROMPTS;

  /** Every note the owner wrote on the test pictures, oldest first. The storyboard still says what it said before them, so
   *  whoever checks, corrects or moves the pictures needs them all: lift film 786e9c19 had a noted change checked back out. */
  const everyNote = (): string | null => {
    const notes = [...new Set([...(s.chat ?? []).filter((c) => c.gate === "look").map((c) => c.note), ...(s.notes ? [s.notes] : [])])];
    return notes.length ? notes.join("\n\nA later note, right where it differs from the one above:\n\n") : null;
  };
  const inputs = (notes = s.notes): Record<string, string> => ({
    "brief.md": briefText(s.brief),
    ...(s.voice ? { "durations.json": JSON.stringify(s.voice.durations), "words.json": JSON.stringify(s.voice.words) } : {}),
    ...(s.brief.source && deps.seed ? { "source-lines.json": JSON.stringify(deps.seed.lines), "source-texts.json": JSON.stringify(deps.seed.texts), "source-treatment.md": deps.seed.treatment } : {}),
    ...(s.brief.series ? { "series.md": s.brief.series.story } : {}),
    ...(notes ? { "notes.md": notes } : {}),
    ...(s.checks?.length ? { "checks.md": s.checks.map((c) => `- ${c}`).join("\n") } : {}),
  });

  /** One AI run in the film's session: the first one starts it, every later one continues it. */
  const ai = async (step: AiStep, task: string, o: { search?: boolean; optional?: boolean; fixRound?: boolean; saved?: () => void; copyFix?: true; files?: Record<string, string> } = {}): Promise<string | undefined> => {
    // A big saved chat (mostly the pictures it looked at) costs more to reopen than a new session costs to start: the page, the
    // notes and the pictures are all files, so a new session reads them again and takes a fresh still. Anything in 3D drawing only.
    const slot = step === "board" ? "boardSession" : "session";
    const interrupted = s.open === step;
    // A storyboard film's drawing step carries on its own last chat while that is small and warm. Another step's is never
    // reopened: its tools differ, so Claude would be paid to take in the whole chat again.
    const short = (!!s.storyboard || !!s.flatBoard) && (DRAWING_STEPS.includes(step) || step === "object" || step === "place");
    const last = s.lastChat?.step === step ? s.lastChat : undefined;
    const goesOn = interrupted ? (last?.tokens ?? 0) <= CUT_OFF_CHAT_TOKENS : last?.tokens !== undefined && last.tokens <= BIG_CHAT_TOKENS && deps.now() - last.at <= CHAT_WARM_MS;
    if (short && !goesOn) { delete s.session; delete s.reloadUsd; delete s.lastChat; }
    const fresh = !short && s.session !== undefined && isOpen3d(s.brief.style) && (deps.kit ?? s.kit ?? 1) >= 2 && DRAWING_STEPS.includes(step) && (s.reloadUsd ?? 0) > BIG_CHAT_USD;
    if (fresh) {
      delete s.session;
      delete s.reloadUsd; // the new chat is small: the old figure no longer holds
    }
    const resume = s[slot] !== undefined;
    const session = { id: s[slot] ?? deps.newId(), resume };
    s[slot] = session.id;
    s.open = step;
    await deps.save(s);
    const from = deps.now();
    // A new session after the plan (the old one was lost) has not read how this app works: it is told first.
    // A storyboard run (Cutaway or 2D) gets its step's own header, which says what this step reads and uses and nothing else.
    const header = resume ? null : s.storyboard && isCutawayStep(step) ? cutawayHere(step, !!o.files?.["shots.json"]) : s.flatBoard && step !== "treatment" ? flatHere(step, s.brief.style) : null;
    const asked = header !== null ? `${header}\n\n${interrupted ? `${CUT_OFF}\n\n` : ""}${task}`
      : !resume && step !== "treatment" ? `${animi ? ANIMI_PROMPTS.here() : MANGO_PROMPTS.here(s.brief.style, deps.kit ?? s.kit, deps.subject)}\n\n${s.storyboard ? "" : `${PROMPTS.reread}\n\n`}${fresh ? `${MANGO_PROMPTS.handoff}\n\n` : ""}${task}` : resume && short ? `${SAME_CHAT}\n\n${task}` : task;
    // Only the film's first run starts from an empty folder: every later one needs the files the earlier runs wrote.
    const r = await deps.ai({ step, prompt: interrupted && resume ? PROMPTS.resume(task) : asked, session, seed: step === "treatment" ? "treatment" : "film", search: o.search ?? step === "treatment", inputs: { ...inputs(o.fixRound || step === "build" ? everyNote() : s.notes), ...o.files }, keepWork: resume || step !== "treatment", ...(o.fixRound && { fixRound: true }) });
    // Refused before anything started (the film is over its limit): nothing changed, so the open step and its session stay
    // as they were and the next try still carries on where the cut-off run stopped.
    if (!r.ok && !r.limit && r.notStarted) {
      if (!resume) delete s[slot];
      s.open = interrupted ? step : null;
      await deps.save(s);
      if (o.optional) return r.message;
      throw new Stop({ status: "failed", message: r.message });
    }
    s.spentUsd += r.usd;
    if (r.reloadUsd !== undefined && slot === "session") s.reloadUsd = r.reloadUsd;
    if (slot === "session") s.lastChat = { step, at: deps.now(), ...(r.chatTokens !== undefined && { tokens: r.chatTokens }) };
    const u = r.usage; // a stopped run reports what it used too
    s.rows.push({ step, minutes: (deps.now() - from) / 60_000, turns: r.turns ?? 0, input: u?.inputTokens ?? 0, output: u?.outputTokens ?? 0, cacheRead: u?.cacheReadTokens ?? 0, cacheWrite: u?.cacheCreationTokens ?? 0, usd: r.usd });
    if (!r.ok) {
      if (!r.limit) {
        s.open = null;
        // Claude saves the session even for a run cut off part way (limit, time, error): only when it says the session is gone
        // does the next try start a new one. Keeping it means Retry does not pay for the research again.
        // A first run with no turn and no usage never reached Claude, so it saved no session either.
        if (r.noSession || (!resume && !r.turns && !r.usage)) delete s[slot];
        // Airbag film 5d4802d6: seven runs stopped at the money limit cost $10.60, and every Retry started its step over. A
        // storyboard film's step stays open, so Retry carries it on; an optional one is not asked for again.
        else if ((short || slot === "boardSession") && !o.optional) s.open = step;
        await deps.save(s);
        if (o.optional) return r.message; // an extra redraw that failed: the film keeps its earlier drawing
        throw new Stop({ status: "failed", message: r.message });
      }
      await deps.save(s);
      throw new Stop({ status: "paused", until: r.resumeAt });
    }
    s.open = null;
    o.saved?.(); // goes into the same write, so a restart cannot buy this run again
    // The notes of these two steps are always the owner's answer to something seen.
    if (s.notes && !o.copyFix && (step === "look" || step === "change")) s.chat = [...(s.chat ?? []), { gate: step === "look" ? "look" as const : "video" as const, note: s.notes, reply: (r.text ?? "").trim().slice(0, 1000) }].slice(-30);
    await deps.save(s);
    // A drawing the app cannot copy (a stray shots/_fix.js in brake film 2a450fe0) stops the film at the next copy, and the AI
    // never hears why: it is told once, right after its run, and the film stops with the app's reason if that does not clear it.
    if (!o.copyFix && DRAWS.has(step) && deps.copyProblem) await copied(step, !!(o.saved || o.fixRound));
  };
  /** `kept`: Retry does not ask for this drawing again, so the repair is what it has to come back to. */
  const copied = async (step: AiStep, kept: boolean) => {
    const why = await deps.copyProblem!();
    if (why) {
      if (kept) {
        s.uncopied = step;
        await deps.save(s);
      }
      const failed = await ai(step, copyFixTask(why), { optional: true, copyFix: true });
      const still = failed ?? (await deps.copyProblem!());
      if (still) throw new Stop({ status: "failed", message: still });
    }
    if (s.uncopied) {
      delete s.uncopied;
      await deps.save(s);
    }
  };
  const need = async (rel: string): Promise<string> => {
    const text = await deps.readWork(rel);
    if (!text) throw new Stop({ status: "failed", message: `The AI did not write ${rel}.` });
    return text;
  };
  const wait = async (id: Gate, files: string[]) => {
    s.gate = { id, files };
    await deps.save(s);
    throw new Stop({ status: "waiting", gate: id, files });
  };
  /** The first drawing run starts its own session from the approved files. A film that already drew in its old session (saved
   *  before this rule, or cut off part way) carries on in it. */
  const drawingSession = async (step: "look" | "build") => {
    if (isOpen3d(s.brief.style) || s.flatBoard || s.drawing || s.open === step || s.done.includes("look")) return;
    delete s.session;
    s.drawing = true;
    await deps.save(s);
  };
  /** The page's own measurements (free), then, when `paid`, one look by a fresh AI outside the film's session. */
  /** What the last judge() did, for the review it ends. */
  let seen: { measured?: "clear" | "found"; picture: PictureStatus; saw?: Finding[]; checks?: PageCheck[] } = { picture: "unseen" };
  const judge = async (check: PictureCheck, only?: string[], paid = true): Promise<Finding[] | null> => {
    seen = { picture: "failed" };
    const drawn = await check.sheet(only);
    if (!drawn) return null;
    if (check.measured && deps.pageChecks) {
      const checks = await deps.pageChecks();
      if (checks.length) seen.checks = checks;
    }
    const free = check.measured && deps.measuredFaults ? await deps.measuredFaults(check.measured) : [];
    if (check.measured && deps.measuredFaults) seen.measured = free.length ? "found" : "clear";
    // The one look sees every shot, those with a measured fault too: all of it goes back in the one fix.
    if (!paid || !check.prompt) {
      seen.picture = "skipped";
      return free;
    }
    const looked = await look(check.prompt);
    seen.picture = looked === null ? "failed" : looked.length ? "found" : "clear";
    if (looked?.length) seen.saw = looked;
    return looked === null && !free.length ? null : [...free, ...(looked ?? [])];
  };
  /** One paid AI look at the sheet just drawn. null: no answer. */
  const look = async (prompt: string, board?: string): Promise<Finding[] | null> => {
    const lessons = (await deps.lessons?.()) ?? [], notes = everyNote();
    const from = deps.now();
    const r = await deps.ai({ step: "review", prompt: prompt + formatLessons(lessons), session: { id: deps.newId(), resume: false }, seed: "review", search: false, inputs: { ...(notes && { "notes.md": notes }), ...((s.storyboard || s.flatBoard) && { "storyboard.json": board ?? await need("film/STORYBOARD.json") }) }, keepWork: false });
    s.spentUsd += r.usd;
    const u = r.usage;
    if (r.usd || u) s.rows.push({ step: "review", minutes: (deps.now() - from) / 60_000, turns: r.turns ?? 0, input: u?.inputTokens ?? 0, output: u?.outputTokens ?? 0, cacheRead: u?.cacheReadTokens ?? 0, cacheWrite: u?.cacheCreationTokens ?? 0, usd: r.usd });
    const found = r.ok ? parseFindings(r.text) : null;
    return found && dropMotionOnly(found);
  };
  /** The approved test pictures against the finished page, by a fresh AI. Anything that goes wrong means "not checked". */
  const keptLook = async (): Promise<Finding[] | null> => {
    let times: unknown;
    try { times = s.lookTimes ?? JSON.parse((await deps.readWork("film/FRAMES.json")) ?? ""); } catch { return null; }
    if (!Array.isArray(times) || !times.every((t) => typeof t === "number") || !(await deps.builtLook!(times as number[]))) return null;
    const from = deps.now();
    const r = await deps.ai({ step: "review", prompt: keptLookPrompt(s.brief.topic), session: { id: deps.newId(), resume: false }, seed: "review", search: false, inputs: {}, keepWork: false });
    s.spentUsd += r.usd;
    const u = r.usage;
    if (r.usd || u) s.rows.push({ step: "review", minutes: (deps.now() - from) / 60_000, turns: r.turns ?? 0, input: u?.inputTokens ?? 0, output: u?.outputTokens ?? 0, cacheRead: u?.cacheReadTokens ?? 0, cacheWrite: u?.cacheCreationTokens ?? 0, usd: r.usd });
    return r.ok ? parseFindings(r.text) : null;
  };
  /** After the build: what the owner approved must still be in the film. One fix, one more look; what is left is told to the owner. */
  const keepApprovedLook = async () => {
    let found = await keptLook();
    let why = "";
    if (found?.length) {
      const failed = await ai("build", keptLookRedraw(found), { optional: true, fixRound: true });
      if (failed === undefined) found = await keptLook();
      else why = ` The fix did not run: ${failed}`;
    }
    if (found?.length) s.lookDrift = [`The film no longer matches the approved test pictures: ${found.map((f) => `at ${f.line.replace(/^t/, "")} s ${f.wrong}`).join("; ")}.${why}`.slice(0, 900)];
    else delete s.lookDrift;
    await deps.save(s);
  };
  /** The film's code, really run. A box that does not answer stops the film with the plan kept as written: nothing is bought twice. */
  const algorithm = async (): Promise<AlgoResult> => {
    if (!deps.algorithm) throw new Stop({ status: "failed", message: "This film's code needs the sealed box, and this look has none." });
    return deps.algorithm().catch(async (e: unknown) => {
      if (e instanceof KnownFailure) { s.written = true; await deps.save(s); }
      throw e;
    });
  };
  /** An algorithm film's sheet and run, once its script has passed its check; null for any other film. */
  const ranAlgo = async (): Promise<{ algo: Algo; run: AlgoRun; raw: string; report: string } | null> => {
    if (s.brief.shape !== "algorithm") return null;
    const raw = await need(ALGO_FILE), sheet = parseAlgo(raw), ran = await algorithm();
    if (!sheet.ok || !ran.ok) throw new Stop({ status: "failed", message: sheet.ok ? (ran.ok ? "" : ran.problem) : sheet.problem });
    return { algo: sheet.value, run: ran.run, raw, report: runReport(ran) };
  };
  /** A script task, with what an algorithm film's other files need kept in step. */
  const keeping = (task: string): string => (s.brief.shape === "algorithm" ? `${task}\n${ALGO_KEEP}` : task);
  /** One read of the script by a fresh AI, outside the film's session. Anything that goes wrong means no edits, never a failed
   *  film: the result says so, and the owner is told. */
  const reader = async (prompt: string, inputs: Record<string, string>, max: number): Promise<CheckResult> => {
    const from = deps.now();
    const r = await deps.ai({ step: "review", prompt, session: { id: deps.newId(), resume: false }, seed: "script", search: false, inputs, keepWork: false });
    s.spentUsd += r.usd;
    const u = r.usage;
    if (r.usd || u) s.rows.push({ step: "script check", minutes: (deps.now() - from) / 60_000, turns: r.turns ?? 0, input: u?.inputTokens ?? 0, output: u?.outputTokens ?? 0, cacheRead: u?.cacheReadTokens ?? 0, cacheWrite: u?.cacheCreationTokens ?? 0, usd: r.usd });
    if (!r.ok && r.limit) throw new Stop({ status: "paused", until: r.resumeAt });
    return checkResult(r, max);
  };
  /** What the owner's notes on earlier scripts taught, for the writer and the editor. */
  const scriptLessons = async (): Promise<string> => {
    const rules = (await deps.lessons?.("script")) ?? [];
    return rules.length ? `${formatLessons(rules)}\nWhere one of these goes against a rule above, the rule above wins.` : "";
  };
  const critique = async (): Promise<CheckResult> => {
    const ladder = s.brief.shape === "ladder", ran = s.brief.shape === "algorithm" ? await algorithm() : null;
    const inputs = { "brief.md": briefText(s.brief), "lines.json": await need("film/lines.json"), "treatment.md": await need("film/TREATMENT.md"), "facts.md": await need("film/FACTS.md"), ...(ladder && { "turns.json": (await deps.readWork(SIDECAR.ladder)) ?? "" }), ...(ran && { "algo.json": (await deps.readWork(ALGO_FILE)) ?? "", "run.md": runReport(ran) }) };
    const edit = await reader((ladder ? ladderReviewPrompt : ran ? algoReviewPrompt : scriptReviewPrompt) + (await scriptLessons()), inputs, 8);
    if (!ladder) return edit;
    const heard = JSON.stringify(parseLines(inputs["lines.json"]).map(({ id, text }) => ({ id, text })));
    const cold = await reader(coldListenerPrompt, { "heard.json": heard }, 4);
    const findings = [...edit.findings, ...cold.findings];
    // Either reader giving no answer means the script is not called checked.
    const silent = [edit, cold].find((c) => !answered(c));
    if (silent) return { ...silent, findings };
    return { status: findings.length ? "found" : "passed", findings };
  };
  /** Each sourced fact against the pages it names, read by a fresh AI. A check that fails leaves the facts marked unchecked,
   *  never a failed film, and is not repeated for the same facts. */
  const proveFacts = async (read: ReadPage) => {
    const facts = await need("film/FACTS.md");
    if (s.factProof?.of === facts) return;
    const from = deps.now();
    const sources = await proofSources(facts, read);
    let said: string | undefined;
    if (sources.pages.size) {
      const r = await deps.ai({ step: "review", prompt: factProofPrompt, session: { id: deps.newId(), resume: false }, seed: "script", search: false, inputs: { "pages.md": proofInput(sources) }, keepWork: false });
      s.spentUsd += r.usd;
      const u = r.usage;
      if (r.usd || u) s.rows.push({ step: "fact check", minutes: (deps.now() - from) / 60_000, turns: r.turns ?? 0, input: u?.inputTokens ?? 0, output: u?.outputTokens ?? 0, cacheRead: u?.cacheReadTokens ?? 0, cacheWrite: u?.cacheCreationTokens ?? 0, usd: r.usd });
      if (!r.ok && r.limit) throw new Stop({ status: "paused", until: r.resumeAt });
      if (r.ok) said = r.text;
    }
    s.factProof = { of: facts, rows: judgeProof(sources, said) };
    await deps.save(s);
  };
  /** The storyboard of a flagged film, after its lines are final: written, read as a silent film by a fresh AI, and repaired
   *  once a try. The stage is saved with each run, so a restart or a Retry never buys one twice. */
  const storyboard = async (checkLines: () => Promise<string[]>) => {
    if (s.board === "done") return;
    const lines = async () => parseLines(await need("film/lines.json"));
    const keptPlaces = async () => ((await deps.savedPlaces?.()) ?? []).filter((p) => !p.builtIn);
    /** A ladder film's turns, read each time (the fix may change them). Null: another shape, or a file that is missing or
     *  cannot be read; the film is then drawn as any other. */
    const ladderTurns = async (): Promise<Turns | null> => {
      const read = s.brief.shape === "ladder" ? parseTurns((await deps.readWork(SIDECAR.ladder)) ?? "") : null;
      return read?.ok ? read.value : null;
    };
    const { flatBoard: flat, brief: { shape } } = s;
    const noted = s.notes ? BOARD_NOTE : "";
    const ran = await ranAlgo(), runFile = ran && { files: { "run.md": ran.report } };
    /** An algorithm film's storyboard against the run; its sheet is read again, since the fix may change the lines. */
    const actsProblems = async (board: Storyboard | null, soft: boolean): Promise<string[]> => {
      const now = ran && board && (await ranAlgo());
      if (!now) return [];
      const spoken = new Map((await lines()).map((l) => [l.id, spokenSeconds([l], s.brief.lang, s.brief.slowerPct)]));
      return [...algoBoardProblems(board, now.algo, now.run), ...(soft ? algoBoardNotes(board, now.algo, (id) => spoken.get(id) ?? 0) : [])].map((n) => `film/STORYBOARD.json: ${n}`);
    };
    const codeProblems = async (soft = true) => {
      if (flat) {
        const text = await deps.readWork("film/STORYBOARD.json"), said = await lines(), board = parseFlatBoard(text);
        const riddle = shape === "riddle" ? parseRiddle((await deps.readWork(SIDECAR.riddle)) ?? "") : null;
        const notes = soft && board ? flatNotes(board, said, { shape, turns: await ladderTurns() }) : [];
        return [...flatProblems(text, said.map((l) => l.id), { riddle: riddle?.ok ? riddle.value : null }), ...notes.map((n) => `film/STORYBOARD.json: ${n}`)];
      }
      const kept = await keptPlaces();
      const names = deps.places ? [...deps.places.map((p) => p.name), ...kept.map((p) => p.name)] : [];
      const parts = deps.places ? [...deps.places.flatMap((p) => p.parts.map((x) => `${p.name}/${x}`)), ...kept.flatMap((p) => Object.keys(placeLayers(p)).map((x) => `${p.name}/${x}`))] : [];
      const text = await deps.readWork("film/STORYBOARD.json");
      const board = parseStoryboard(text), turns = soft ? await ladderTurns() : null;
      const seen = board && turns ? turnNotes(board, turns).map((n) => `film/STORYBOARD.json: ${n}`) : [];
      return [...storyboardProblems(text, (await lines()).map((l) => l.id), deps.partNames ?? [], ((await deps.savedObjects?.()) ?? []).map((o) => o.name), soft, names, parts, kept.map((p) => p.name)), ...seen, ...(await actsProblems(board, soft))];
    };
    if (s.board !== "checking") {
      s.board = "writing";
      await deps.save(s);
      await ai("board", (flat ? flatBoardTask(shape) : storyboardTask(await deps.savedObjects?.(), deps.places, await keptPlaces(), !!(await ladderTurns()), !!ran)) + noted, { ...runFile, saved: () => { s.board = "checking"; } });
    }
    // An older film kept only the first check's faults: they are its first answer (a [] may also be one already fixed).
    if (s.boardFound && !s.boardCheck) s.boardCheck = { first: { status: s.boardFound.length ? "found" : "passed", findings: s.boardFound } };
    delete s.boardFound;
    const c = (s.boardCheck ??= {});
    /** A fresh AI reads the storyboard as a silent film. */
    const check = async (): Promise<CheckResult> => {
      const from = deps.now();
      const turns = await ladderTurns();
      // The script type's own file (which line breaks, which gives the answer, who the story is about).
      const own = flat && shape && shape !== "explain" ? SIDECAR[shape] : null, side = own && (await deps.readWork(own));
      const inputs = { "lines.json": await need("film/lines.json"), "storyboard.json": await need("film/STORYBOARD.json"), "facts.md": await need("film/FACTS.md"), ...(s.notes && { "notes.md": s.notes }), ...(flat ? { "brief.md": briefText(s.brief), ...(side && { [path.basename(own).toLowerCase()]: side }) } : { "refs.md": (await deps.readWork("film/REFS.md")) ?? "", ...(turns && { "turns.json": JSON.stringify(turns) }), ...(ran && { "algo.json": await need(ALGO_FILE), "run.md": ran.report }) }) };
      const r = await deps.ai({ step: "review", prompt: (flat ? flatBoardReview(shape) : storyboardReviewPrompt + (turns ? LADDER_CHECK : ran ? ALGO_CHECK : "")) + (s.notes ? BOARD_NOTE_CHECK : ""), session: { id: deps.newId(), resume: false }, seed: "script", search: false, inputs, keepWork: false });
      s.spentUsd += r.usd;
      const u = r.usage;
      if (r.usd || u) s.rows.push({ step: "storyboard check", minutes: (deps.now() - from) / 60_000, turns: r.turns ?? 0, input: u?.inputTokens ?? 0, output: u?.outputTokens ?? 0, cacheRead: u?.cacheReadTokens ?? 0, cacheWrite: u?.cacheCreationTokens ?? 0, usd: r.usd });
      if (!r.ok && r.limit) { await deps.save(s); throw new Stop({ status: "paused", until: r.resumeAt }); }
      // Refused before it started (over the film's limit): nothing was bought, so it is still to be done.
      if (!r.ok && r.notStarted) { await deps.save(s); throw new Stop({ status: "failed", message: r.message }); }
      return checkResult(r, 12);
    };
    // A check with no answer is never taken for a pass: the film stops, and Run again (the owner's choice) buys it again.
    const unanswered = (r: CheckResult) => new Stop({ status: "failed", message: `The storyboard check gave no answer (${r.status}: ${r.message ?? "no reason given"}). Run again checks it again, which costs money.`.slice(0, 900) });
    if (!answered(c.first)) {
      c.first = await check();
      await deps.save(s);
    }
    const first = c.first;
    if (!answered(first)) throw unanswered(first);
    // One fix round, given the check's faults and the app's own notes; never a second without Run again.
    const fix = c.fix ?? (await (async () => {
      const asked = first.findings;
      const notes = await codeProblems();
      c.before ??= (await deps.readWork("film/STORYBOARD.json")) ?? undefined; // a fix cut off part way keeps the first one
      if (notes.length || asked.length) await ai("board", (flat ? flatBoardFix(asked, notes, shape) : storyboardFix(asked, notes, !!(await ladderTurns()), !!ran)) + `\nA line you change holds at most ${lineMax(s.brief.lang, shape === "ladder")} spoken words, even where a suggested line above is longer: count them.` + noted, { ...runFile, saved: () => { c.fix = asked; } });
      c.fix = asked;
      await deps.save(s);
      return asked;
    })());
    // A shot rewritten in the fix can lose a field it must have (airbag film 7f7325a1): put back, free, never a failed film.
    if (c.before) {
      const whole = keepShotFields(c.before, await deps.readWork("film/STORYBOARD.json"));
      if (whole) await deps.writeBoard?.(whole);
      delete c.before;
    }
    // Blueprint gaps left after the fix (a part's spot, an object's state) are shown with the storyboard, never a failed film.
    const said = (await checkLines()).filter((p) => !isStyle(p)), long = said.filter(isLong);
    const left = [...(await codeProblems(false)), ...said.filter((p) => !isLong(p))];
    if (left.length) {
      delete c.fix; // Run again gets one more fix round
      await deps.save(s);
      throw new Stop({ status: "failed", message: left.join(" ").slice(0, 900) });
    }
    // It is not read again (the second read cost as much as the first): the owner sees what the check had changed and judges it.
    s.boardOpen = fix.filter((f) => f.line !== "facts");
    s.boardFacts = fix.filter((f) => f.line === "facts");
    if (long.length) s.lengthNote = [s.lengthNote, ...long].filter(Boolean).join(" ");
    s.board = "done";
    await deps.save(s);
  };
  /** Every object of the storyboard, one at a time: built alone, measured by the page, fixed at most
   *  OBJECT_FIXES times. One that is still not right after that is kept as drawn (kept: true): a film is not lost over a detail, and
   *  the pictures check and the owner's approval still judge what is made from it. */
  /** The film's one new place, built before the objects so they and the stills stand in it: a kept place a shot names is
   *  brought in, free; the new place is reused from the library when a kept one has all it asks for, else built. The app's page
   *  checks it, free: one fix, then the better drawing is kept with what is still wrong, for the owner to see. */
  const buildPlace = async (): Promise<string | undefined> => {
    const board = parseStoryboard(await need("film/STORYBOARD.json"));
    if (!board) throw new Stop({ status: "failed", message: "film/STORYBOARD.json cannot be read." });
    const kept = ((await deps.savedPlaces?.()) ?? []).filter((p) => !p.builtIn);
    for (const name of new Set(board.shots.map((x) => x.place))) {
      if (name && name !== board.place?.name && kept.some((k) => k.name === name) && (await deps.readWork(`film/places/${name}.js`)) === null) await deps.useSavedPlace?.(name);
    }
    if (!board.place) return;
    let spec = board.place;
    const p = (s.place ??= { name: spec.name, stage: "building", round: 0, faults: [] });
    const files = async () => ({ code: await deps.readWork(`film/places/${spec.name}.js`), entry: await deps.readWork(`film/places/${spec.name}.json`) });
    const hash = async (): Promise<string | null> => { const f = await files(); return f.code === null ? null : createHash("sha256").update(`${f.code}\n${f.entry ?? ""}`).digest("hex"); };
    const stop = async (stage: typeof p.stage, message: string): Promise<never> => {
      p.stage = stage;
      await deps.save(s);
      throw new Stop({ status: "failed", message: message.slice(0, 900) });
    };
    // A later run that changed the passed place (the stills session may edit it) has it checked again.
    if (p.stage === "passed" && p.hash !== undefined) {
      const h = await hash();
      if (h === null) await stop("checking", `film/places/${spec.name}.js is missing.`);
      if (h !== p.hash) Object.assign(p, { stage: "checking", round: 0 });
    }
    const old = kept.find((k) => k.name === spec.name);
    if (p.stage === "building" && !p.round && old && placeFits(old, spec)) {
      const got = await deps.useSavedPlace?.(spec.name);
      if (got) { spec = got; Object.assign(p, { stage: "checking", saved: true }); await deps.save(s); }
    }
    while (p.stage !== "passed") {
      if (p.stage === "building" || p.stage === "fixing") {
        const rules = p.stage === "building" ? ((await deps.lessons?.()) ?? []) : [];
        const failed = await ai("place", p.stage === "building" ? placeTask(spec, rules, processesThrough(board, spec.name)) : placeFix(spec, p.faults), { ...(p.stage === "fixing" && { fixRound: true }), ...(p.fromLook && { optional: true }), saved: () => { p.stage = "checking"; } });
        if (failed !== undefined) {
          await deps.writeWork?.(`film/places/${spec.name}.js`, p.before!.code); // a cut-off run may have left half a change
          if (p.before!.entry !== null) await deps.writeWork?.(`film/places/${spec.name}.json`, p.before!.entry);
          p.faults = p.before!.faults; p.stage = "passed"; delete p.before; delete p.fromLook;
          await deps.save(s);
          return failed;
        }
        continue;
      }
      const drawn = await deps.placeSheet!(spec.name);
      if (!drawn) await stop("checking", `The app could not draw the place ${spec.name} to check it. Run again draws it again, free.`);
      const found = drawn!.faults;
      p.faults = found;
      if (found.length) delete p.saved; // changed for this film: judged like a new one
      if (!found.length) { p.stage = "passed"; delete p.kept; delete p.before; const h = await hash(); if (h !== null) p.hash = h; }
      else if (p.round >= PLACE_FIXES) {
        // The fix is used up: the drawing with fewer faults is kept, with what is left wrong in p.faults for the owner.
        // a first drawing whose page could not load is worse than any drawn one, whatever the count
        if (p.before && !p.before.faults.some((f) => f.startsWith(PAGE_FAULT)) && found.length > p.before.faults.length && deps.writeWork) {
          await deps.writeWork(`film/places/${spec.name}.js`, p.before.code);
          if (p.before.entry !== null) await deps.writeWork(`film/places/${spec.name}.json`, p.before.entry);
          p.faults = p.before.faults;
        }
        delete p.before;
        p.stage = "passed"; p.kept = true; const h = await hash(); if (h !== null) p.hash = h;
      } else {
        const f = await files();
        if (f.code !== null) p.before = { code: f.code, entry: f.entry, faults: found };
        p.round += 1; p.stage = "fixing";
      }
      if (p.stage === "passed") delete p.fromLook;
      await deps.save(s);
    }
  };
  const buildObjects = async (): Promise<string | undefined> => {
    let why: string | undefined;
    const board = parseStoryboard(await need("film/STORYBOARD.json"));
    if (!board) throw new Stop({ status: "failed", message: "film/STORYBOARD.json cannot be read." });
    const start = board.objects.some((o) => o.acts) ? (await ranAlgo())?.run.start : undefined;
    for (const listed of board.objects) {
      let spec = listed;
      const all = (s.objects ??= {});
      const o = (all[spec.name] ??= { stage: "building", round: 0, faults: [] });
      const code = async (): Promise<string | null> => {
        const text = await deps.readWork(`film/objects/${spec.name}.js`);
        return text === null ? null : createHash("sha256").update(text).digest("hex");
      };
      const stop = async (stage: typeof o.stage, message: string): Promise<never> => {
        o.stage = stage;
        await deps.save(s);
        throw new Stop({ status: "failed", message: message.slice(0, 900) });
      };
      // A later run that changed (or removed/oversized) a previously hashed passed object gets it checked or reported explicitly.
      if (o.stage === "passed" && o.hash !== undefined) {
        const hash = await code();
        if (hash === null) await stop("failed", `film/objects/${spec.name}.js is missing or too large.`);
        if (hash !== o.hash) Object.assign(o, { stage: "checking", round: 0 });
      }
      if (o.stage === "failed") Object.assign(o, { stage: "fixing", round: 1 }); // Run again: the owner asked for another try
      if (o.stage === "reviewing") o.stage = "checking"; // an older film's paid check
      // Kept from an earlier film: brought over and only measured, so nothing is paid to build or judge it again.
      // Only when it has every part and move the storyboard lists. One that lacks some (an arm, an outlet) is brought over too,
      // and only those are drawn; when most of it would be new, or it would be too big for a storyboard, it is built new.
      const old = (await deps.savedObjects?.())?.find((x) => x.name === spec.name);
      if (o.stage === "building" && !o.round && !o.adds && old) {
        const parts = spec.parts.filter((p) => !old.parts.some((q) => q.name === p.name)), moves = spec.moves.filter((m) => !old.moves.some((q) => q.name === m.name));
        const more = parts.length + moves.length, fuller = { ...old, parts: [...old.parts, ...parts], moves: [...old.moves, ...moves] };
        if (more <= old.parts.length + old.moves.length && objectSchema.safeParse(fuller).success) {
          const kept = await deps.useSaved?.(spec.name, more ? fuller : undefined);
          if (kept) {
            spec = kept;
            Object.assign(o, more ? { adds: { parts: parts.map((p) => p.name), moves: moves.map((m) => m.name) } } : { stage: "checking", saved: true });
            await deps.save(s);
          }
        }
      }
      while (o.stage !== "passed") {
        if (o.stage === "building" || o.stage === "fixing") {
          const whole = { ...spec, processes: processesThrough(board, spec.name) };
          const like = o.stage === "building" && !o.adds ? await deps.exampleFor?.(spec) : null;
          const built = (rules: string[]) => (o.adds ? objectAddTask(whole, o.adds, rules, start) : objectTask(whole, rules, like?.what, start));
          const rules = o.stage === "building" ? ((await deps.lessons?.()) ?? []) : [];
          const failed = await ai("object", o.stage === "building" ? built(rules) : objectFix(spec, o.faults, start), { ...(like && { files: { "example-object.js.txt": like.code } }), ...(o.stage === "fixing" && { fixRound: true }), ...(o.fromLook && { optional: true }), saved: () => { o.stage = "checking"; } });
          if (failed !== undefined) {
            await deps.writeWork?.(`film/objects/${spec.name}.js`, o.before!.code); // a cut-off run may have left half a change
            o.faults = o.before!.faults; o.stage = "passed"; delete o.before; delete o.fromLook;
            await deps.save(s);
            why = failed;
          }
          continue;
        }
        const drawn = await deps.objectSheet!(spec.name);
        if (!drawn) await stop("checking", `The app could not draw ${spec.name} to check it. Run again draws it again, free.`);
        // The page measures it. What only an eye can see is judged once, with the shots it stands in (stillsReviewPrompt).
        const found: Finding[] = drawn!.faults.map((wrong) => ({ line: spec.name, wrong, show: "" }));
        o.faults = found;
        // A drawing the page measures as wrong is worse than one it finds right (999, fixSources); then fewer faults is better.
        const badness = (found.length ? 1000 : 0) + found.length;
        if (found.length) delete o.saved; // changed for this film: judged like a new one
        if (!found.length) { o.stage = "passed"; delete o.kept; delete o.before; const h = await code(); if (h !== null) o.hash = h; }
        else if (o.round >= OBJECT_FIXES) {
          // The fixes are used up: the better of the drawing before the fix and after it is kept, with what is left wrong in
          // o.faults; the pictures check and the owner still see the result. A first drawing whose page could not load is
          // never the better one.
          if (o.before && !o.before.faults.some((f) => f.wrong.startsWith(PAGE_FAULT)) && badness > o.before.badness && deps.writeWork) { await deps.writeWork(`film/objects/${spec.name}.js`, o.before.code); o.faults = o.before.faults; }
          delete o.before;
          o.stage = "passed"; o.kept = true; const h = await code(); if (h !== null) o.hash = h;
        } else {
          const text = await deps.readWork(`film/objects/${spec.name}.js`);
          if (text !== null) o.before = { code: text, faults: found, badness };
          o.round += 1; o.stage = "fixing";
        }
        if (o.stage === "passed") delete o.fromLook;
        await deps.save(s);
      }
    }
    return why;
  };
  /** What a fault of the test pictures is drawn in, when that is an object or the new place of this film: a shot's redraw may not
   *  change either, so a fault left with it comes back (heart film b801413c: "the atria are a flat slab", before and after). */
  const sourceOf = (f: Finding): string | null =>
    f.where?.startsWith("object/") && deps.objectSheet && s.objects?.[f.where.slice(7)] ? f.where
      : f.where?.startsWith("place/") && deps.placeSheet && s.place?.name === f.where.slice(6) ? f.where : null;
  /** Gives each such object and place one more fix round, with its own checks; one the fix breaks is put back. Says why when a
   *  fix did not run. */
  const fixSources = async (found: Finding[]): Promise<string | undefined> => {
    for (const source of new Set(found.map(sourceOf))) {
      if (!source) continue;
      const [kind, name] = source.split("/") as ["object" | "place", string], faults = found.filter((f) => sourceOf(f) === source);
      const code = await deps.readWork(`film/${kind}s/${name}.js`);
      if (code === null) continue;
      if (kind === "place") {
        const p = s.place!;
        Object.assign(p, { stage: "fixing", round: PLACE_FIXES, fromLook: true, before: { code, entry: await deps.readWork(`film/places/${name}.json`), faults: p.faults }, faults: faults.map((f) => `in the picture of ${f.line}: ${f.wrong}. Show: ${f.show}`) });
      } else {
        const o = s.objects![name]!;
        // Put back only when the fix measures wrong (1000 or more) and the drawing before it did not.
        Object.assign(o, { stage: "fixing", round: OBJECT_FIXES, fromLook: true, before: { code, faults: o.faults, badness: o.kept ? 1000 + o.faults.length : 999 }, faults });
        delete o.saved;
      }
    }
    if (s.review) s.review.sourced = true; // in the same write, so a restart carries these fixes on and never asks for them twice
    await deps.save(s);
    return (await buildPlace()) ?? (await buildObjects());
  };
  /** What was built new for this film is looked at once by a fresh AI before any shot is made with it, and put right then. One
   *  found wrong only in the shots is drawn again, and so are they. Not for a film whose pictures were begun. */
  const checkSources = async () => {
    if (!deps.sourcesSheet || s.sourceCheck || s.drafted || s.review || s.lookTimes || (await deps.readWork("film/index.html")) !== null) return;
    const objects = Object.entries(s.objects ?? {}).filter(([, o]) => !o.saved).map(([n]) => n), place = s.place && !s.place.saved ? s.place.name : undefined;
    if ((!objects.length && !place) || !(await deps.sourcesSheet(objects, place))) return;
    s.sourceCheck = "checking";
    await deps.save(s);
    const board = parseStoryboard(await need("film/STORYBOARD.json"));
    // Only what the things are: the shots are most of the storyboard, and none is made yet.
    const found = (await look(sourcesReviewPrompt, board ? JSON.stringify({ topic: board.topic, objects: board.objects.filter((o) => objects.includes(o.name)), ...(place && { place: board.place }) }) : undefined))?.filter(sourceOf) ?? [];
    s.sourceCheck = "done";
    if (found.length) await fixSources(found); // saves both in one write
    else await deps.save(s);
  };
  /** The fingerprint of every file the owner's note can change, by what it draws. */
  const drawnFiles = async (shots: ReadonlyArray<{ id: string }>): Promise<Record<string, string>> => {
    const files: [string, string][] = [
      ...shots.map((x): [string, string] => [x.id, `shots/${x.id}.js`]),
      ...Object.keys(s.objects ?? {}).map((n): [string, string] => [`object/${n}`, `objects/${n}.js`]),
      ...(s.place ? ["js", "json"].map((x): [string, string] => [`place/${s.place!.name} ${x}`, `places/${s.place!.name}.${x}`]) : []),
      ...["look.js", "common.js", "index.html"].map((f): [string, string] => [`shared ${f}`, f]),
    ];
    return Object.fromEntries(await Promise.all(files.map(async ([key, f]) => [key, createHash("sha256").update((await deps.readWork(`film/${f}`)) ?? "").digest("hex")])));
  };
  /** Heart film b1a82089: the check drew an object again that the note said to leave, and it came back worse: what the note
   *  keeps (keep, said by the check, which reads the notes) is only told to the owner. Skybridge film 398c78d4: everything
   *  outside the note was left as well, so the owner had to send back five faults the check had found itself: those are fixed. */
  const noteLimits = () => {
    const changed = s.sentBack?.changed;
    if (!changed) return null;
    const shots = changed.filter((k) => !k.includes("/") && k !== "shared");
    return {
      nothing: !changed.length,
      // A changed object, place or shared file is in other shots too: then every picture is looked at.
      only: shots.length === changed.length && shots.length ? shots : undefined,
      // The page says its faults at the cuts of every shot, also when only some are measured: a finished film's other shots
      // were watched by the owner and stay as they are.
      mine: (f: Finding) => !f.keep && (!s.changing || shots.length !== changed.length || shots.includes(f.line)),
      touched: (f: Finding) => { const source = sourceOf(f); return source ? changed.includes(source) : shots.length ? shots.includes(f.line) : changed.includes("shared"); },
    };
  };
  /** What is left wrong, with what the owner's note left alone, each once. */
  const withLeftAlone = (open: Finding[]): Finding[] => [...open, ...(s.sentBack?.changed ? s.sentBack.open : [])].filter((f, i, all) => all.findIndex((o) => o.line === f.line && o.wrong === f.wrong) === i);
  /** What a picture check looks at, how it asks, and how often it may send a drawing back. */
  const lineCheck = (): PictureCheck => ({ ready: !!deps.reviewSheet, sheet: (only) => deps.reviewSheet!(s.voice!.durations, only), prompt: reviewPrompt(s.brief.topic, s.brief.style), rounds: roundsFor(s.brief.style), redraw: redrawPrompt });
  const stillsCheck = (): PictureCheck => ({ ready: !!deps.stillsSheet, sheet: (only) => deps.stillsSheet!(only), prompt: stillsReviewPrompt + (s.brief.shape === "ladder" ? LADDER_OPENING_CHECK : ""), rounds: 2, redraw: stillsRedraw, measured: "stills" });
  const flatCheck = (): PictureCheck => ({ ...stillsCheck(), rounds: 1, prompt: flatPicturesReview(s.brief.shape), redraw: flatPicturesFix });
  const motionCheck = (): PictureCheck => ({ ready: !!deps.motionSheet, sheet: (only) => deps.motionSheet!(only), rounds: 1, redraw: motionRedraw, measured: "motion" });
  /** A drawing run, then the director check with at most check.rounds redraws, each followed by another look. The stage is saved before each
   *  run, so a restart never repeats a check, and a paused redraw carries on without drawing the film again. */
  const drawAndReview = async (step: "look" | "build", task: string | null, check: PictureCheck = lineCheck()) => {
    if (task !== null && (!s.review || s.review.stage === "done")) await ai(step, task);
    if (s.sentBack?.before && !s.sentBack.changed) {
      const before = s.sentBack.before, now = await drawnFiles(Object.keys(before).filter((k) => !/[/ ]/.test(k)).map((id) => ({ id })));
      s.sentBack.changed = [...new Set(Object.keys(now).filter((k) => now[k] !== before[k]).map((k) => k.split(" ")[0]!))];
      s.sentBack.open = s.sentBack.open.filter((f) => !noteLimits()!.touched(f));
      delete s.sentBack.before;
      await deps.save(s);
    }
    if (!check.ready || !(isCartoonWorld(s.brief.style) || isOpen3d(s.brief.style) || s.flatBoard) || s.review?.stage === "done") return;
    // checked is true only when the AI picture check that open comes from really answered.
    const done = async (open: Finding[], unfixed?: string, last = seen) => {
      const checked = last.picture === "clear" || last.picture === "found";
      s.review = { stage: "done", checked, open: withLeftAlone(open), ...(unfixed && { unfixed }), ...(last.measured && { measured: last.measured }), picture: last.picture, ...(last.saw && !unfixed && { redrawn: last.saw }), ...(last.checks && { checks: last.checks }) };
      await deps.save(s);
    };
    // A stop on the way keeps what the last look did, so a run that carries on after a restart still reports it.
    const at = async (stage: "checking" | "redraw" | "redrawn" | "rechecking", open: Finding[], round = s.review?.round, looked = s.review?.looked) => {
      s.review = { stage, checked: false, open, ...(round && { round }), ...(looked && { looked }), ...(stage !== "checking" && seen.measured && { measured: seen.measured }), ...(stage !== "checking" && { picture: seen.picture }), ...(stage !== "checking" && seen.saw && { redrawn: seen.saw }), ...(stage !== "checking" && seen.checks && { checks: seen.checks }) };
      await deps.save(s);
    };
    seen = { ...(s.review?.measured && { measured: s.review.measured }), picture: s.review?.picture ?? "unseen", ...(s.review?.redrawn && { saw: s.review.redrawn }), ...(s.review?.checks && { checks: s.review.checks }) };
    // What is only measured is free, so one that was cut off is simply done again.
    if (s.review?.stage === "checking" && !check.prompt) delete s.review;
    const cut = s.review?.stage === "rechecking"; // that look may already be paid for: it is not bought again
    if (cut && check.measured) s.review!.stage = "redrawn";
    // Found still checking: that run's end was never seen, and it is not run again.
    if (s.review?.stage === "checking") return done([], undefined, { picture: "unseen" });
    if (s.review?.stage === "rechecking") return done(s.review.open, undefined, { picture: "unseen" });
    if (!s.review) {
      await at("checking", []);
      const bypass = isOpen3d(s.brief.style) && deps.kitBypass ? await deps.kitBypass() : null;
      if (bypass) {
        await at("redraw", [bypass]);
      } else {
        const limits = check.measured === "stills" || s.changing ? noteLimits() : null;
        if (s.changing && limits?.nothing) return done([]); // only the sound was changed
        const all = await judge(check, limits?.only, !limits?.nothing), looked = limits && all ? all.filter(limits.mine) : all;
        if (limits && all) {
          s.sentBack!.open = [...all.filter((f) => !limits.mine(f)), ...s.sentBack!.open.filter((f) => limits.nothing || (limits.only && !limits.only.includes(f.line)))];
          if (seen.saw) seen.saw = seen.saw.filter(limits.mine);
          if (!seen.saw?.length) delete seen.saw;
        }
        // A 2D film's drawing files are not one per shot, so what a note's own run changed cannot be told apart: what the look
        // finds after a note is told to the owner, and no redraw touches the shots the note left alone.
        if (s.flatBoard && s.sentBack) {
          delete seen.saw;
          return done(looked ?? []);
        }
        if (!looked?.length) return done([]);
        await at("redraw", looked);
      }
    }
    for (;;) {
      const found = s.review!.open;
      const round = s.review!.round ?? 1;
      const before = seen;
      // Brake film 2a450fe0: the copy after the redraw stopped the film, and Retry reported the faults from before the redraw.
      if (s.review!.stage === "redraw" && !s.review!.sourced && check.measured === "stills" && found.some(sourceOf)) {
        const failed = await fixSources(found);
        if (failed !== undefined) return done(found, failed, before);
      }
      const sourced = found.some(sourceOf), shots = sourced ? found.filter((f) => !sourceOf(f)) : found;
      if (s.review!.stage !== "redrawn" && shots.length) {
        const board = s.storyboard && check.measured === "stills" ? parseStoryboard(await need("film/STORYBOARD.json")) : null, few = board && boardFor(board, shots.map((f) => f.line));
        const failed = await ai(step, check.redraw(shots, round > 1), { optional: true, fixRound: true, ...(few?.shots.length && { files: { "shots.json": JSON.stringify(few) } }), saved: () => { s.review = { stage: "redrawn", checked: false, open: found, round, picture: before.picture, ...(before.saw && { redrawn: before.saw }) }; } });
        if (failed !== undefined) return done(found, failed, before); // not fixed: the owner is told why, and no second look is paid for
      }
      // An object or place is drawn again by a run that never sees it in its shots (skybridge film 398c78d4: a cup went to the
      // owner wrong four times), so those pictures get one more look, and one more fix. looked: a restart never buys it twice.
      const lookAgain = check.measured === "stills" && sourced && round < check.rounds && !s.review!.looked;
      await at("rechecking", found, round, lookAgain || s.review!.looked);
      const again = found.some((f) => f.line === "kit") && deps.kitBypass ? await deps.kitBypass() : null;
      const lines = [...new Set(found.filter((f) => f.line !== "kit").map((f) => f.line))];
      // Sewing film 82ec39f1: a redrawn shot was only measured, so faults the check had seen went to the owner unfixed and unsaid.
      // Every redraw is looked at again; a changed object is in other shots too.
      const left = await judge(check, lines.length && !sourced ? lines : undefined, !check.measured || !cut);
      if (lookAgain && left && seen.picture === "found") {
        const limits = noteLimits(), more = left.filter((f) => !limits || limits.mine(f));
        if (limits) s.sentBack!.open = [...left.filter((f) => !limits.mine(f)), ...s.sentBack!.open];
        if (more.length) {
          seen.saw = [...(before.saw ?? []), ...(seen.saw ?? []).filter((f) => !f.keep)];
          await at("redraw", more, round + 1);
          continue;
        }
        return done([], undefined, { ...seen, picture: before.picture, ...(before.saw && { saw: before.saw }) });
      }
      if (check.measured) {
        const limits = noteLimits(); // what the note said to leave is told to the owner as before
        const picture = before.picture === "found" || !(seen.picture === "clear" || seen.picture === "found") ? before.picture : seen.picture;
        return done([...(again ? [again] : []), ...(left ? (limits ? left.filter(limits.mine) : left) : found)], undefined, { ...seen, picture, saw: left ? before.saw : undefined });
      }
      const open = [...(again ? [again] : []), ...(left ?? found.filter((f) => f.line !== "kit"))];
      // A second round only for faults a look really saw; no look means no more paid redraws.
      if (round >= check.rounds || !open.length || left === null || noProgress(found, open)) return done(open); // a redraw that cleared nothing is not paid for again
      await at("redraw", open, round + 1);
    }
  };
  const checkMotion = async () => {
    await drawAndReview("build", null, motionCheck());
    const left = s.review?.open ?? [];
    if (left.length) s.motionLeft = [`The app measured these shots' movement as still wrong after one fix: ${left.map((f) => `${f.line} ${f.wrong}`).join("; ")}.`.slice(0, 900)];
    else delete s.motionLeft;
  };
  /** True when this Retry only checks the same drawing again: the drawing run is skipped. */
  const recheckOnly = (step: "look" | "build") => s.subjectFail?.step === step && s.subjectFail.recheck;
  /** The app's own check that the drawing used the picked model. A first failure stops the step and Retry checks the
   *  same drawing again, free; a second failure on that drawing makes the next Retry draw again, which is paid. */
  const checkSubject = async (step: "look" | "build") => {
    const problem = deps.subjectCheck ? await deps.subjectCheck() : null;
    if (!problem) {
      if (s.subjectFail) {
        delete s.subjectFail;
        await deps.save(s);
      }
      return;
    }
    const again = recheckOnly(step);
    s.subjectFail = { step, recheck: !again };
    if (again) delete s.review;
    await deps.save(s);
    throw new Stop({ status: "failed", message: again ? `${problem} It failed again on the same drawing, so Retry now redraws this step with the AI, which costs money.` : `${problem} Retry checks the same drawing again, free.` });
  };
  const finish = async (step: FilmState["done"][number]) => {
    s.done.push(step);
    await deps.save(s);
  };
  const render = async () => {
    const from = deps.now();
    const r = await deps.render();
    s.rows.push({ step: "render and check", minutes: (deps.now() - from) / 60_000, turns: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0 });
    s.checks = r.failures;
    s.finalPath = r.finalPath;
    if (r.warnings?.length) s.warnings = r.warnings;
    else delete s.warnings;
    await deps.save(s);
  };

  // A language version has the main film's pictures: it translates the narration and labels, voices them, and moves the
  // main film's time to the new voice. It never researches, never draws, and has no fix round (the voice set the length).
  const version = s.brief.source ? s.brief.source : null;
  if (version && !deps.seed) return { status: "failed", message: "This language film has no plan to start from. Start it again from its main film." };

  /** What a series part's drawing runs are also told. */
  const cast = s.brief.series ? castTask(s.brief.series.role) : "";
  const algoShots = s.brief.shape === "algorithm" ? ALGO_SHOTS : "";

  try {
    if (s.uncopied && deps.copyProblem) await copied(s.uncopied, true);
    if (version && !s.done.includes("treatment")) {
      const seed = deps.seed!;
      const check = async (): Promise<string[]> => {
        const labels = parseLabels(await need("film/labels.json"));
        if (!labels) return ["film/labels.json must be an object of label id to words, each at most 200 characters."];
        const lines = parseLines(await need("film/lines.json"));
        // A retelling runs longer than its main film; past VERSION_MAX_S the final check (at most 180 s) would refuse the film.
        return [...translationProblems(parseLines(JSON.stringify(seed.lines)), lines, seed.texts, labels), ...lineProblems(lines, s.brief.lang, s.brief.shape === "ladder"), ...lengthProblems({ lines, seconds: [0, VERSION_MAX_S], lang: s.brief.lang, ladder: s.brief.shape === "ladder", ...(s.brief.slowerPct && { slowerPct: s.brief.slowerPct }) })];
      };
      await ai("treatment", MANGO_PROMPTS.translate(s.brief), { search: false });
      // How the Tamil sounds joins the one fix round, but never fails the film.
      const sound = s.brief.lang === "ta" ? tamilNotes(parseLines(await need("film/lines.json"))).map((n) => `${n.line}: ${n.wrong}. Write: ${n.show}.`) : [];
      let problems = [...(await check()), ...sound];
      if (problems.length) {
        await ai("treatment", MANGO_PROMPTS.translateFix(problems), { search: false });
        problems = await check();
      }
      if (problems.length) throw new Stop({ status: "failed", message: problems.join(" ").slice(0, 900) });
      await deps.useSeed!();
      await wait("treatment", ["film/FACTS.md", "film/TREATMENT.md", "film/lines.json", "film/labels.json"]);
    }
    if (!version && !s.done.includes("treatment")) {
      // s.shapeFix is set once the plan has failed its shape check (a repair is open or failed): Retry repairs again, at most one
      // repair per try, and never researches again.
      if (!s.shapeFix && !s.board) {
        // Edits waiting to be applied mean the plan is already written: a Retry or a pause does not research again.
        if (!Array.isArray(s.scriptEdit) && !s.written) {
          // A note on a script already written goes to its own task (stop-motion keeps its own words).
          await ai("treatment", s.notes && s.session && !animi ? keeping(MANGO_PROMPTS.scriptSentBack) : PROMPTS.treatment(s.brief.style, { ...s.brief, ...(s.appDrawn && { appDrawn: true }) }) + (await scriptLessons()));
          await need("film/FACTS.md");
          await need("film/TREATMENT.md");
          parseLines(await need("film/lines.json"));
        }
        // Explainers and ladders only (a riddle, story or tale has its own form). A script sent back is read too, but what
        // is found is only told to the owner: an edit could undo their note.
        if (deps.editScript && !animi && s.scriptEdit !== "done" && (!s.brief.shape || s.brief.shape === "explain" || s.brief.shape === "ladder" || s.brief.shape === "algorithm")) {
          if (!Array.isArray(s.scriptEdit)) {
            const read = await critique();
            const said = parseLines(await need("film/lines.json")), { lang, topic, hook } = s.brief;
            const turns = s.brief.shape === "ladder" ? parseTurns((await deps.readWork(SIDECAR.ladder)) ?? "") : null;
            const own = [...hardWords(said, lang, { topic, ...(hook && { hook: hook.text }) }), ...(s.brief.shape === "ladder" ? [...ladderNotes(said, lang), ...alikeNotes(said, lang, (await deps.pastScripts?.()) ?? []), ...lengthNotes({ lines: said, seconds: s.brief.seconds, lang, ...(s.brief.slowerPct && { slowerPct: s.brief.slowerPct }), ...(turns?.ok && { turnLines: turns.value.turns.map((t) => t.line) }) })] : [])];
            const edits = [...read.findings, ...own];
            s.scriptEdit = edits.length && !s.notes ? edits : "done";
            s.scriptCheck = { status: read.status, ...(read.message && { message: read.message }), ...(s.notes && edits.length && { left: edits.map((f) => `${f.line}: ${f.wrong}`) }) };
            await deps.save(s);
          }
          if (Array.isArray(s.scriptEdit)) {
            await ai("treatment", keeping(MANGO_PROMPTS.scriptEdit(s.scriptEdit)), { search: false, optional: true, saved: () => { s.scriptEdit = "done"; } });
            s.scriptEdit = "done";
            await deps.save(s);
          }
        }
      }
      const files = ["film/FACTS.md", "film/TREATMENT.md", "film/lines.json"];
      const shape = s.brief.shape && s.brief.shape !== "explain" ? s.brief.shape : null;
      // The script is checked for its shape (when it has one) and for its length, whatever the shape: one repair round fixes both.
      {
        const check = async (): Promise<string[]> => {
          const { lines, problem } = readLines(await need("film/lines.json"));
          if (!lines) return [problem!];
          const algo = shape === "algorithm" ? { result: await algorithm(), code: (await deps.readWork(ALGO_CODE)) ?? "", facts: await need("film/FACTS.md") } : null;
          return [
            ...(problem ? [problem] : []),
            ...(shape
              ? shapeProblems(shape, await deps.readWork(SIDECAR[shape]), lines, { lang: s.brief.lang, ...(s.brief.hook && { hook: s.brief.hook }), minTurns: minTurnsFor(s.brief.seconds[1]), ...(algo && { algo }), ...(s.brief.tease && { tease: true }) })
              : [...lineProblems(lines, s.brief.lang), ...(animi ? [] : answerProblems(await deps.readWork(ANSWER_FILE), lines))]),
            ...lengthProblems({ lines, seconds: s.brief.seconds, lang: s.brief.lang, ladder: shape === "ladder", ...(s.brief.slowerPct && { slowerPct: s.brief.slowerPct }) }),
          ];
        };
        // A repair cut off part way (s.open) carries on with its list; any other try checks the plan again, so a Retry never
        // pays for a repair against problems that are already gone or changed.
        let problems = s.shapeFix && s.open === "treatment" ? s.shapeFix : await check();
        if (problems.length) {
          s.shapeFix = problems;
          // The repair may change the code and so its steps: the storyboard that shares them out is planned anew.
          if (shape === "algorithm") { delete s.board; delete s.boardCheck; delete s.boardOpen; delete s.boardFacts; }
          await deps.save(s);
          await ai("treatment", keeping(PROMPTS.shapeFix(problems, shape ? SIDECAR[shape] : animi ? null : ANSWER_FILE)));
          problems = await check();
        }
        if (problems.length) s.shapeFix = problems;
        else delete s.shapeFix;
        delete s.written;
        await deps.save(s);
        // Lines opening on But or So are style, not a broken script: asked for once, then told to the owner, never a lost film.
        const style = problems.filter(isStyle);
        const broken = problems.filter((p) => !style.includes(p));
        if (broken.length) throw new Stop({ status: "failed", message: broken.join(" ") });
        delete s.shapeFix;
        if (shape) files.push(SIDECAR[shape]);
        delete s.lengthNote;
        if (shape === "ladder" && !s.brief.source) {
          const turns = parseTurns((await deps.readWork(SIDECAR.ladder)) ?? "");
          const left = lengthNotes({ lines: parseLines(await need("film/lines.json")), seconds: s.brief.seconds, lang: s.brief.lang, ...(s.brief.slowerPct && { slowerPct: s.brief.slowerPct }), ...(turns.ok && { turnLines: turns.value.turns.map((t) => t.line) }) });
          if (turns.ok && left.length) s.lengthNote = left.map((n) => (n.line === "the whole script" ? `The script is shorter than the ${s.brief.seconds[0]} to ${s.brief.seconds[1]} seconds you picked: this topic gave ${turns.value.turns.length} real problems. A shorter length may suit it better.` : `Line ${n.line}: ${n.wrong}.`)).join(" ");
          await deps.save(s);
        }
        if (style.length) { s.lengthNote = [s.lengthNote, ...style].filter(Boolean).join(" "); await deps.save(s); }
        if (shape === "algorithm") files.push(ALGO_CODE);
        if (s.storyboard || s.flatBoard) await storyboard(check);
      }
      if (deps.readPage && !animi) await proveFacts(deps.readPage);
      await wait("treatment", files);
    }
    // A film drawn to the test tone is spoken once the app has its voice on, before its pictures are drawn again. Not after they
    // are approved: the movement is compared with them at their own times.
    if ((s.storyboard || s.appDrawn) && !version && s.done.includes("voice") && !s.done.includes("look") && !s.done.includes("build") && !s.motion && (await deps.voiceOwed?.())) s.done = s.done.filter((x) => x !== "voice");
    if (!s.done.includes("voice")) {
      const v = await deps.voice(parseLines(await need("film/lines.json")));
      s.voice = { durations: v.durations, words: v.words, ...(v.warnings.length && { warnings: v.warnings.slice(0, 20) }) };
      await deps.retimePage?.(v.durations);
      await finish("voice");
    }
    if (version && !s.done.includes("retime")) {
      await deps.retime!(s.voice!.durations);
      await finish("retime");
    }
    if (s.storyboard && deps.placeSheet && !s.done.includes("look")) await buildPlace();
    if (s.storyboard && deps.objectSheet && !s.done.includes("look")) await buildObjects();
    if (s.storyboard && !s.done.includes("look")) await checkSources();
    if (s.appDrawn && !s.done.includes("look")) {
      // The app's own drawing of the real run: the test pictures cost nothing, and a note on them cannot change a drawing.
      if (s.notes) {
        (s.chat ??= []).push({ gate: "look", note: s.notes, reply: "The app draws these pictures from the script, so a note here cannot change them. Approve them, or start the film again with other words." });
        s.notes = null;
      }
      const ran = await ranAlgo(), lines = parseLines(await need("film/lines.json"));
      s.lookTimes = flatTimes(flatData({ algo: ran!.algo, run: ran!.run, lines, durations: s.voice!.durations }));
      await deps.save(s);
      await wait("look", await deps.frames(s.lookTimes));
    }
    if (s.reviewFrames && !s.appDrawn && !animi && !version && !s.done.includes("look")) {
      await drawingSession("look");
      if (s.storyboard) {
        const board = parseStoryboard(await need("film/STORYBOARD.json"));
        if (!board) throw new Stop({ status: "failed", message: "film/STORYBOARD.json cannot be read." });
        const limits = textLimits(board.shots, s.voice!.durations);
        const drawn = (await deps.readWork("film/index.html")) !== null;
        // The app writes the shots once, before the AI's first look at them: never over what the AI has changed.
        if (!drawn && !s.drafted && !recheckOnly("look")) {
          const draft = await deps.draftShots?.();
          if (draft) { s.drafted = draft; await deps.save(s); }
        }
        // The owner's note on stills that are there changes what it names; the task for every shot is not asked again.
        const lessons = (await deps.lessons?.()) ?? [], scales = boardScales(board);
        if (s.sentBack && drawn && !s.sentBack.before && !s.sentBack.changed) { s.sentBack.before = await drawnFiles(board.shots); await deps.save(s); }
        const task = s.notes && drawn ? stillsNote(limits) : s.drafted ? draftedTask(limits, s.drafted, lessons, scales) : stillsTask(limits, lessons, scales);
        if (!recheckOnly("look")) await drawAndReview("look", task + cast + algoShots, stillsCheck());
        await checkSubject("look");
        if (deps.objectSheet) {
          const before = new Map(Object.entries(s.objects ?? {}).map(([n, o]) => [n, o.hash]));
          await buildObjects();
          // An object changed by the stills run was measured again just now: so are the pictures, free.
          const changed = Object.entries(s.objects ?? {}).some(([n, o]) => before.has(n) && before.get(n) !== o.hash);
          if (changed && s.review) {
            const left = await judge(stillsCheck(), undefined, false);
            if (left && !s.review.unfixed) Object.assign(s.review, { open: withLeftAlone(left), ...(seen.measured && { measured: seen.measured }) });
            await deps.save(s);
          }
        }
        // A page that cannot say its shots' times is drawn again on the next Run, not checked as broken for ever.
        s.lookTimes = await deps.shotStills!().catch(async (e: unknown) => { delete s.review; await deps.save(s); throw e; });
        await deps.save(s);
        await wait("look", await deps.frames(s.lookTimes));
      }
      if (s.flatBoard) {
        const board = parseFlatBoard(await need("film/STORYBOARD.json"));
        if (!board) throw new Stop({ status: "failed", message: "film/STORYBOARD.json cannot be read." });
        const limits = flatLimits(board, s.voice!.durations), drawn = (await deps.readWork("film/index.html")) !== null;
        const task = s.notes && drawn ? flatLookNote(limits) : flatLookTask(limits, s.brief.style, s.brief.shape);
        // Drawn and looked at, and only the last frames failed: they are taken again, free.
        if (s.review?.stage !== "done") await drawAndReview("look", task + cast, flatCheck());
        s.lookTimes = await deps.shotStills!().catch(async (e: unknown) => { delete s.review; await deps.save(s); throw e; });
        await deps.save(s);
        await wait("look", await deps.frames(s.lookTimes));
      }
      if (!recheckOnly("look")) await drawAndReview("look", PROMPTS.look(s.brief.style, s.brief.shape, deps.kit ?? s.kit) + cast);
      await checkSubject("look");
      let times: unknown;
      try { times = JSON.parse(await need("film/FRAMES.json")); } catch (e) { if (e instanceof Stop) throw e; }
      if (!Array.isArray(times) || times.length < 1 || times.length > 6 || !times.every((t) => typeof t === "number" && t >= 0 && t <= 600)) throw new Stop({ status: "failed", message: "film/FRAMES.json must list 1 to 6 times in seconds." });
      await wait("look", await deps.frames(times as number[]));
    }
    if (s.appDrawn && !s.done.includes("build")) await finish("build");
    if (!version && !s.done.includes("build")) {
      await drawingSession("build");
      // A film with test pictures was checked before the owner saw them.
      const build = PROMPTS.build(s.reviewFrames, s.brief.style, s.brief.shape, deps.kit ?? s.kit) + cast;
      if (recheckOnly("build")) {
        // Retry after a failed subject check: the same drawing is checked again below, nothing is drawn.
      } else if (s.storyboard) {
        // The movement is added once, compared with the approved stills, then measured.
        const moving = !s.motion && s.drafted ? ((await deps.startMoving?.()) ?? 0) : 0;
        if (!s.motion) await ai("build", (moving ? animateDrafts() : animateTask()) + cast + algoShots, { saved: () => { s.motion = "drawn"; delete s.review; } });
        if (s.motion === "drawn") {
          if (deps.builtLook) await keepApprovedLook();
          s.motion = "kept";
          await deps.save(s);
        }
        await checkMotion();
      } else if (s.flatBoard) {
        // The movement goes on the approved drawing once, and is then held to the approved pictures.
        if (!s.motion) await ai("build", flatMotionTask(s.brief.shape) + cast, { saved: () => { s.motion = "drawn"; } });
        if (s.motion === "drawn") {
          if (deps.builtLook) await keepApprovedLook();
          s.motion = "kept";
          await deps.save(s);
        }
      } else if (s.reviewFrames) {
        await ai("build", build);
        if (isOpen3d(s.brief.style) && deps.kitBypass) {
          const bypass = await deps.kitBypass();
          if (bypass) {
            await ai("build", redrawPrompt([bypass]), { optional: true });
            const still = await deps.kitBypass();
            const { open: was = [], checked = false, picture = "unseen", measured, checks } = s.review ?? {};
            const open = was.filter((f) => f.line !== "kit");
            // No new look was paid for: what the AI picture check did is still the look stage's.
            s.review = { stage: "done", checked, open: still ? [...open, still] : open, picture, ...(measured && { measured }), ...(checks && { checks }) };
            await deps.save(s);
          }
        }
        if (isOpen3d(s.brief.style) && deps.builtLook) await keepApprovedLook();
      } else await drawAndReview("build", build);
      await checkSubject("build");
      await finish("build");
    }
    if (s.changing === "drawing" && s.appDrawn) {
      (s.chat ??= []).push({ gate: "video", note: s.notes ?? "", reply: "The app draws this film from the script, so a note cannot change the drawing. It is rendered again as it was." });
      s.changing = "rendering";
      await deps.save(s);
    }
    if (s.changing === "drawing") {
      const board = s.storyboard && deps.motionSheet ? parseStoryboard(await need("film/STORYBOARD.json")) : null;
      if (board && !s.sentBack) {
        s.sentBack = { open: s.review?.open ?? [], before: await drawnFiles(board.shots) };
        await deps.save(s);
      }
      await ai("change", MANGO_PROMPTS.change(s.brief.style) + cast);
      if (board) delete s.review;
      s.changing = board ? "checking" : "rendering";
      await deps.save(s);
    }
    // Car wash film e82b4cb3: the change hid the mirror in two shots, and the film was rendered without measuring it again.
    if (s.changing === "checking") {
      await checkMotion();
      delete s.sentBack;
      s.changing = "rendering";
      await deps.save(s);
    }
    if (!s.done.includes("render")) {
      if (s.checks === null) await render();
      if (s.checks!.length > 0 && !s.fixed && !version && !s.appDrawn) {
        await ai("fix", PROMPTS.fix(s.brief.style) + cast);
        s.fixed = true;
        await deps.save(s);
        await render();
      }
      if (s.changing) {
        delete s.changing;
        s.notes = null;
      }
      await finish("render");
    }
    return { status: "done", finalPath: s.finalPath!, failures: s.checks ?? [] };
  } catch (e) {
    if (e instanceof Stop) return e.outcome;
    if (e instanceof KnownFailure) return { status: "failed", message: e.message };
    throw e;
  }
}

/** The terminal film this engine is measured against: its saved session ($1.78) and its 4 searches. */
const BAR = { minutes: 24, usd: 1.83 };

export function report(s: FilmState, rate: number): string {
  const inr = (usd: number) => `₹${Math.round(usd * rate)}`;
  const minutes = s.rows.reduce((a, r) => a + r.minutes, 0);
  return [
    `# ${s.brief.topic}`,
    "",
    "| Step | Minutes | Replies | Input | Written | Re-read | New memory | Cost |",
    "|---|---|---|---|---|---|---|---|",
    ...s.rows.map((r) => `| ${r.step} | ${r.minutes.toFixed(1)} | ${r.turns} | ${r.input} | ${r.output} | ${r.cacheRead} | ${r.cacheWrite} | ${inr(r.usd)} |`),
    `| **Total** | **${minutes.toFixed(1)}** | | | | | | **${inr(s.spentUsd)}** |`,
    "",
    `Terminal film: ${BAR.minutes} min, ${inr(BAR.usd)} with its 4 searches. Target: close to it; up to ₹200 counts as close. Cost is list price at ₹${rate} a dollar; your approval waits are not counted.`,
    ...(s.checks?.length ? ["", "Checks still failing:", ...s.checks.map((c) => `- ${c}`)] : []),
  ].join("\n");
}
