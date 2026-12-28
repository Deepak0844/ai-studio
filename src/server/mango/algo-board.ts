import { type Algo, ALGO_FILE, countAt, STEP_SECONDS } from "./algo";
import type { AlgoRun } from "./algo-run";
import type { Shot, Storyboard } from "./storyboard";

// What an algorithm film's storyboard must hold: the steps its shots show are the steps that really ran, in order and to the end,
// and the counter on screen never says another number than the voice.

const CODE_SECONDS = [4, 6] as const;
type Steps = NonNullable<Shot["run"]>;

/** The one object that draws the steps. */
export const actorOf = (board: Pick<Storyboard, "objects">) => board.objects.find((o) => o.acts);
const showsActor = (board: Storyboard, s: Shot): boolean => { const a = actorOf(board); return !!a && s.parts.some((p) => p === a.name || p.startsWith(`${a.name}/`)); };

/** The steps a shot runs. One that shows the thing and says nothing holds it where the shot before left it. Null: no steps. */
export function stepsOf(board: Storyboard, shot: Shot, run: AlgoRun): Steps | null {
  if (shot.kind === "card" || shot.card || !showsActor(board, shot)) return null;
  if (shot.run) return shot.run;
  const last = board.shots.slice(0, board.shots.indexOf(shot)).reverse().find((s) => s.run)?.run;
  if (!last) return { way: "fast", from: 0, to: 0 };
  const n = last.way === "both" ? run.fast.steps.length : last.to;
  return { way: last.way === "both" ? "fast" : last.way, from: n, to: n };
}

/** A shot where the thing stands other than the shot before left it, because a way starts anew or two copies come or go. */
export function startsAgain(shots: readonly Shot[], id: string): boolean {
  const i = shots.findIndex((s) => s.id === id), now = shots[i]?.run, last = shots.slice(0, Math.max(0, i)).reverse().find((s) => s.run)?.run;
  return !!now && !!last && (now.way === "both" || last.way !== now.way || last.to !== now.from);
}

/** Must be put right: the film would show steps that never happened, or say one number and show another. */
export function algoBoardProblems(board: Storyboard, algo: Algo, run: AlgoRun): string[] {
  const out: string[] = [], { shots } = board, actors = board.objects.filter((o) => o.acts), name = actors[0]?.name;
  if (!name) return [`no object acts: give the thing that acts out the algorithm "acts": true`];
  if (actors.length > 1) out.push(`${actors.map((o) => o.name).join(" and ")} all act: only one object draws the steps`);
  const race = algo.parts.race, code = algo.parts.code;
  const left = { fast: { to: 0, id: "" }, plain: { to: 0, id: "" } };
  const lineAt = (line: string) => shots.findIndex((s) => s.line === line);
  let atAnswer = 0;
  shots.forEach((s, i) => {
    const isCode = s.card?.layout === "code";
    if (isCode && s.line !== code) out.push(`${s.id} shows the code card, which belongs on line ${code} only`);
    if (isCode && i === shots.length - 1) out.push(`${s.id} ends the film on the code card: end on the real thing with the job done`);
    if (!s.run) return;
    if (s.kind === "card" || s.card) { out.push(`${s.id} runs steps on a card: steps are seen on ${name}, in a 3D shot`); return; }
    if (!showsActor(board, s)) out.push(`${s.id} runs steps but does not show ${name}: put ${name} in its parts`);
    if (s.run.way === "both") {
      if (!race) out.push(`${s.id} races the two ways, but the script has no race: show one way`);
      else if (s.line !== race) out.push(`${s.id} races the two ways, but the race is on line ${race}: only that shot has "way": "both"`);
      return;
    }
    const { way, from, to } = s.run, n = run[way].steps.length, was = left[way];
    if (to > n) out.push(`${s.id} runs to step ${to}, but ${way}() takes ${n} steps`);
    else if (to < from) out.push(`${s.id} runs backwards, from step ${from} to step ${to}`);
    if (from !== was.to) out.push(`${s.id} starts the ${way} way at step ${from}, but ${was.id || "nothing before it"} left it at ${was.to}: start it there`);
    left[way] = { to, id: s.id };
    if (way === "fast" && i <= lineAt(algo.answer)) atAnswer = to;
    // The counter at the end of the shot against what its line says.
    const said = algo.counts.filter((c) => c.line === s.line && c.way === way).map((c) => countAt(run, way, c.upTo)), shown = countAt(run, way, to);
    if (to <= n && said.length && !said.includes(shown)) out.push(`line ${s.line} says ${said.join(" and ")}, but the counter reads ${shown} at the end of ${s.id}: end its steps where the count is ${said.at(-1)}`);
  });
  const all = run.fast.steps.length;
  if (atAnswer < all) out.push(`the trick is finished on line ${algo.answer}, but by the end of its shot the fast way has taken ${atAnswer} of its ${all} steps: spread all of them over the shots of the trick`);
  if (race && shots[lineAt(race)]?.run?.way !== "both") out.push(`the race is on line ${race}: its shot has "run": {"way": "both"}`);
  if (shots[lineAt(code)]?.card?.layout !== "code") out.push(`line ${code} is spoken over the code: its shot is a card with the layout "code"`);
  return out;
}

/** Worth one fix round, never a failed film. */
export function algoBoardNotes(board: Storyboard, algo: Algo, secondsOf: (line: string) => number): string[] {
  const out: string[] = [], done = board.shots.findIndex((s) => s.line === algo.answer), name = algo.name?.toLowerCase();
  const named = (s: Shot) => !!name && board.shots.indexOf(s) <= done && [s.headline, ...s.labels].some((t) => t.toLowerCase().includes(name));
  for (const s of board.shots) {
    if (named(s)) out.push(`${s.id} shows the name "${algo.name}" on screen before the trick is done on line ${algo.answer}: say in its headline and labels what is going on with the thing instead`);
    const seconds = secondsOf(s.line), n = s.run?.way === "fast" ? s.run.to - s.run.from : 0;
    if (n > 0 && seconds / n < STEP_SECONDS) out.push(`${s.id} runs ${n} steps of the trick in about ${seconds.toFixed(1)} s: a step needs ${STEP_SECONDS} s to be seen, so move steps to another shot of the trick, and leave the lines as they are`);
    if (s.run?.way === "both" && s.labels.length !== 2) out.push(`${s.id} is the race: give it two labels, the name of the plain way first and that of the fast way second`);
    if (!s.run && s.kind !== "card" && !s.card && showsActor(board, s)) out.push(`${s.id} shows ${actorOf(board)!.name} but has no run: say at which step it stands (the same number as from and to), or which steps it takes`);
    if (s.line === algo.parts.code && (seconds < CODE_SECONDS[0] || seconds > CODE_SECONDS[1])) out.push(`line ${s.line}, over the code, takes about ${seconds.toFixed(1)} s: ${CODE_SECONDS.join(" to ")} s lets it be read without holding the film up; change the line`);
  }
  return out;
}

/** The mood of the boy: worried while the job goes wrong, happy once it is done. */
export function moodOf(board: Storyboard, shot: Shot, algo: Algo): "worried" | "calm" | "happy" {
  const i = board.shots.indexOf(shot), trick = board.shots.findIndex((s) => s.line === algo.parts.trick), answer = board.shots.findIndex((s) => s.line === algo.answer);
  if (i === board.shots.length - 1 && i >= answer) return "happy";
  return i < trick ? "worried" : "calm";
}

/** The storyboard's own rules for such a film, told alike to the AI that writes it, to its check and to the fix. */
export const ALGO_BOARD = `- This film is an ALGORITHM film: one real thing acts out steps that the app really ran. ${ALGO_FILE} holds the story's parts by line, the unit counted and the code shown; input/run.md lists every step of both ways, counted from 1.
  - Exactly one object acts: the thing of the story. Give it "acts": true and "moves": []: the app moves it, step by step, from the run. What the run has as items are parts of this one object, drawn from the run's own data; in "what" say how an item looks at rest, looked at, ruled out (it leaves the picture: it falls, slides off, sinks) and found. Build no second object unless the story cannot be told without it.
  - "run": {"way":"plain|fast|both","from":0,"to":3} on every shot that shows the acting object: the shot begins with that way's first "from" steps done and ends with its first "to" steps done. Each way begins at 0 and goes on in the next shot where the last one of that way stopped. The same number twice holds the thing still there (0 and 0: before any step). "state" is never given for this object.
  - The first shot's headline says the trouble of line 1 in a few words. No headline or label shows the algorithm's name before the line that ${ALGO_FILE} calls "answer" is over.
  - The hook and the slow part show the plain way going on, and going wrong. The trick's shots share out all the steps of the fast way, each step with ${STEP_SECONDS} s or more where the lines leave that time (never change a line to make time for steps), and the last of them is taken by the line that ${ALGO_FILE} calls "answer". Where a line says a count, its shot ends on the step with that very count: the app's counter stands in the picture. Never write a count in a headline or a label yourself.
  - The way starts anew on a whole thing where the story turns from the plain way to the fast one, and again after the race: that is no jump and needs none.
  - Only when ${ALGO_FILE} has a race, its line's shot has "run": {"way":"both"} and exactly two labels: a short name for the plain way, then one for the fast way. The app stands two copies of the thing in the one place, each with its own counter. These two copies and two counters are the one exception to the picture rules, and only in this shot.
  - The code line's shot is {"kind":"card","card":{"layout":"code","items":["code"]}}: the app puts the code in. No other shot shows code, and it is never the last one.
  - The last shot is the real thing again, at the fast way's last step, with the job done.
  - place: where the thing really stands, a listed place whenever one fits.
  - people: true puts the app's own boy beside the acting object, on his feet and pointing at each step: use it in the hook, in the clue, in two or three shots of the trick and in the last shot, never in a macro or close-up shot or in a place without a floor. In the race the app puts him between the two copies itself, once he is in the hook. He never touches the thing, and no other person is in the film.
`;

/** Added to the task of an acting object: what the app calls on it. */
export const actsContract = (start: AlgoRun["start"]): string => {
  const shown = (o: Record<string, unknown>) => JSON.stringify(Object.fromEntries(Object.entries(o).slice(0, 12)));
  return `
This object ACTS: the app draws the steps of an algorithm on it. It is make(f, parent, start), and it returns two more things beside group, parts and set:
- start = { items, value, link, at }: the names of all items in order, and by name what is written on each, the item it points to (or null) and the place it stands in. In this film: ${start.items.length} items (${JSON.stringify(start.items.slice(0, 12))}${start.items.length > 12 ? ", ..." : ""}), value ${shown(start.value)}, link ${shown(start.link)}, at ${shown(start.at)}. Build one real piece for each item from start alone, whatever their number, and never write an item's name or value into the code. What start.value gives is written on the piece, big enough to read (a canvas texture): these are the only words allowed on the object.
- step(a, b, k): draws the thing between two states, k from 0 to 1: at 0 it is a, at 1 it is b. A state is { items, look, out, done, link, value, at }: look (what is looked at now), out (ruled out for good) and done (found or settled) are Sets of item names; link, value and at are as in start, with every change so far.
  - Everything drawn follows from a, b and k alone: the same three give the same picture in any order, whatever was drawn before. Keep nothing between calls.
  - Every step plainly shows: what is looked at opens, lights or lifts; what is newly out leaves the picture (falls, slides off) and is gone at k = 1; what is done stays set apart from the rest; a changed link, value or at moves over from the old to the new one.
  - The picture at the end of one step is the picture at the start of the next.
- spot(id): the world position (a THREE.Vector3) of the front of that item's piece as it stands now, or null: where a finger points at it.
For many like pieces use one THREE.InstancedMesh per material. The app checks the first, the middle and the last step.`;
};
/** Said with the shots the app wrote for such a film. */
export const ALGO_SHOTS = `
This is an algorithm film: in its shot files the options run, hero and the code card are the app's and stay as they are. The app moves the acting object through the steps that really ran, draws the counter, the boy and the code, so never set the object's moves, add a counter, a gauge, a person or code yourself, and never write a count in a headline or label. What you may change is the camera, the framing, the labels' places, the headline and what stands round the thing.`;
/** Said after the storyboard's review rules. */
export const ALGO_CHECK = `
The storyboard was also written to these rules, which stand above the others. Read input/algo.json and input/run.md too:
${ALGO_BOARD}Report also, as kind learn, a shot whose steps a silent viewer would not understand from the thing itself; and never report the thing being whole again where a way starts anew, the two copies in the race, or an object with no moves.`;
