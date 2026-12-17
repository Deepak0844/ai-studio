import type { LadderNiche } from "./prompts";
import { SETUP_MAX_WORDS } from "./ladder";

// What the treatment run is told for the ladder shape (the shape the owner's winning Shorts share), and one short
// rule per topic area. Prompt text only: it goes into PROMPTS.treatment when the brief asks for a ladder.

export const LADDER_RULES = `This film is a LADDER, not a plain explainer. Build the whole narration as one chain:
- Line 1 is the hook: the build challenge (\"Can you build a borewell from scratch?\") or the surprising end result in plain words, without how or why it happens (\"Your borewell water comes out of a crack in solid rock. How?\"), saying the topic's common name; never a setup or a negation. Line 2 then sets up the simplest version in ${SETUP_MAX_WORDS} words or fewer: "If you [do one trivial everyday thing], you have a [rough version of the thing]." Viewers leave during a slow setup, so the picture under line 1 already shows that simple version in the worst trouble it will meet later in the film (a flash-forward, before the fix is seen) and line 3 is the first "But". If input/brief.md gives an Opening hook, line 1 of film/lines.json is exactly that text; if that text is not itself the "If you..." setup, the setup comes right after it.
- Then 5 to 8 turns. Each turn is "But [one concrete problem with the version so far]." then "So [one fix]." The fix must cause or reveal the next problem. One or two short lines per turn.
- Make it matter to the viewer within 5 seconds: the first "But" is a loss they would feel (their photos, money, time, safety), said in everyday words, not a part failing.
- Every problem is something that can be drawn happening (it burns, floods, goes dark, snaps, vanishes), and the picture shows it happening.
- A real documented event is optional. Use one, late in the chain, only if it happened to the viewer's kind of person, its source says the very problem the line says, and the line still reads as the next step in the same person's story; say what it meant for people, only as far as the source supports, with that source in film/FACTS.md. Never join the event to a claim its source does not make, and never move the picture to another city for it. Add no sentence that only vouches for it, such as "That really happened." Otherwise leave it out: never invent or stretch one.
- The payoff turns the viewer's view of something they already own or do (the app on their phone, the switch on their wall).
- Keep one person and one place for the whole film. The same person takes the damage in the same spot, worse each time, and the picture returns there (a cut-open view of the same room or machine). Where the problems are caused by someone, such as a thief, keep that one character too.
- One dry, plain joke about what just happened, drawn from this topic, never at a real person's or group's expense.
- Just before the payoff, one surprising fact about the thing that most people do not know, with its source in film/FACTS.md. A well-known story with no reliable source is left out, however good it sounds.
- Name each new part the moment it appears ("This is a jib."), and show it on screen at that moment, not later. Each line's picture shows the problem or the fix.
- The last turn arrives at the real thing and says so, without listing the parts again. Then end with one short question the viewer can answer in a word or two, about this film (\"Would you have dropped the pump down the hole?\"). No intro, no "in this video", and never ask to subscribe, like, follow or ring the bell.
- Keep the narration brisk: spoken fast and plain, within the length in the brief. Use only words a 12-year-old knows; name a real part once and say what it does in the same line.
The owner should approve the narration the first time. Before you finish, check the narration once as a viewer who knows nothing about the topic and hears each line only once, and fix it yourself:
- Simple words that already mean something else are not used for the thing (a "water hole" is where animals drink; say "tiny well").
- A line holds one idea. A line with two commas or more than about 18 words is split or cut down (the 12 to 18 second film keeps its own limit).
- A fix and the next problem never share words that mean different things (a protector that "cuts the power", then "a power cut"): reword one.
- Line 2 calls the simple version by a smaller, different word, never by the name of the payoff, and what it says is true.
- Each "So" line answers the problem in the line just before it; nothing (a real event, a joke, a fact) stands between a problem and its fix.
- No line only repeats the line before it, and the joke makes plain sense on first hearing.
- A problem line says plainly what physically happened ("the water slid back down the pipe"); a joke is added to that fact, never put in its place.
- Every line is one natural sentence a person would say aloud, and the payoff brings in no new comparison or object the film has not shown.
- No line only vouches for another ("That really happened").
Give the first line of film/lines.json a "headline": the words shown large on the first frame, for a viewer with the sound off. 3 to 6 words, at most 32 characters, in the film's language, a question or surprise about this thing that line 1 does not already say word for word (\"Why doesn't it explode?\"), true to the film.
Also write film/TURNS.json beside lines.json: {"turns":[{"line":"n02","problem":"...","fix":"..."}],"payoff":"..."}, the same turns in the same order as the narration, 5 to 8 of them, "line" the id in lines.json of the line where that turn's problem is first said (a different line for each turn, never the first line), and the payoff the name of the real thing.`;

export const LADDER_PACKS: Record<LadderNiche, string> = {
  objects: "Topic area: how a physical object works. Start from the simplest thing a person could make by hand (a rope over a branch, stones across a stream). Each problem is a real physical failure of the previous version (it tips, leaks, snaps, overheats). Each fix adds one part. Stop when the real object appears.",
  tech: "Topic area: how software or the internet works. Start from the simplest possible version (a postcard, one list in one file). Each problem must be a real failure of the previous version (anyone can read it, it is too slow, it breaks at scale), never trivia. Where a step is a simplification of how it really works, say \"roughly\".",
  "science-history": "Topic area: an invention or discovery. Each turn is a real problem the people of the time had and the fix they found, in the true order. Every date, name and number must be in film/FACTS.md with a source, or be left out. Say \"about\" where sources differ.",
  money: "Topic area: how a money system works (UPI, tax, loans). Explain how it works and give no advice: no \"you should\", no guaranteed returns. Every rule, rate or limit needs a source in film/FACTS.md and is stated as of its date. A legal or safety claim must be sourced from an official body.",
};

const SHORT_LADDER = "This film is only 12 to 18 seconds, which overrides the turn counts above: the hook line only as the opening (no separate \"If you...\" setup line), then exactly 2 turns, then a payoff of one short line. Keep the whole narration under about 40 spoken words. Leave out the real-event line, the joke and the surprising fact; keep the one person and place. film/TURNS.json has those 2 turns.";

/** A ladder of a minute or more has room for what makes a viewer work the answer out: a comparison from home before a hard fix. */
const COMPARE_LADDER = `This film is a minute or longer, so it explains with comparisons from home. These rules replace the ones above where they differ:
- 4 to 6 turns, not 5 to 8: a comparison takes words, and fewer parts understood beat more parts named. film/TURNS.json has those turns.
- Before each of the 3 or 4 fixes that are hardest to believe, put one comparison between the problem and its fix: something the viewer has done or watched at home or in the street, doing the very same thing the part will do (burst a cracker under a cup and the cup flies up, so burning petrol can push a piston; squeeze a perfume spray and the liquid breaks into drops, so a carburettor sprays petrol). Those are examples of the kind: find this topic's own.
- The turn then runs: "But" the problem, asked as a question the viewer can try to answer ("So who pushes it down now?"), the comparison in one or two short lines, "So" the fix, in the same way. This is the one thing that may stand between a problem and its fix.
- A comparison must be true of how the part works and must let the viewer guess the fix before it is said. One that only looks alike, or that needs explaining itself, is left out; a fix that is already obvious gets none.
- Show it first, name it last: the part appears and does its job, in everyday words ("a metal block running in a pipe"), and only then is it named ("That's a piston."). This replaces naming a part the moment it appears.
- In film/TREATMENT.md mark each comparison's shot "COMPARISON": the picture leaves the main place for 4 to 6 seconds, shows the everyday thing really doing it, close and moving, then comes back to the same spot where the part does the same movement. This is the one exception to one person and one place.
- Where what the line describes happens too fast to follow (a valve opening, a spark, blades spinning), mark the shot "SLOW MOTION" in the treatment: it is drawn slowed down, with a small "slow motion" tag.
- Where the parts do their work inside a closed body and the viewer has to see them move together in their real places (an engine running, a motor turning), mark the shot "SEE-THROUGH" in the treatment: the outer body turns clear like glass and the working parts inside stay solid. Only for such shots.`;

/** The build rule for a ladder film's burned captions: a few words at a time, on the voice. */
export const WORD_CAPTIONS = `Captions: this film is a ladder Short, so its burned captions are word captions, which replace the style's caption box and any caption design in the treatment.
- Show 1 to 3 words at a time, large (at least 64 px on a 1080 wide film), centred in the upper third, on a small plate in the style's colours. Never cover the subject.
- Each group appears exactly when its first word is spoken, from input/words.json (times count from each line's start). Take the spelling from film/lines.json, not from words.json.
- In window.TEXTS give each group an id starting "word-" and pass: true. They follow the voice, so the reading-time rule is not for them.
- film/cues.json still holds the whole narration lines, for the subtitle file.`;

/** A tech idea has nothing a person adds, and people, hands and second worlds are what made these films dear to draw and redraw. */
const TECH_PICTURES = `How a tech film is drawn. These rules replace any above, and in the style's guides, that ask for a person, a hero or another place:
- No people in the picture: no person, face, hands or character in any shot, unless the topic is about a person or the body. The viewer is the person: the lines say "you", and the trouble happens to the thing on screen. What a hand would do happens by itself (text types itself, a button presses itself, ink writes itself). Write "NO PEOPLE" at the top of film/TREATMENT.md, so the drawing follows it.
- One set, built once and reused for the whole film: a desk with the phone or laptop the topic is about. A new idea is shown on its screen, or on one card, paper or everyday object on the same desk. No second world, machine hall or new room. A shot marked COMPARISON is drawn on this desk or its screen too.
- At most about 8 camera shots in a film up to a minute, and about one more for each 10 seconds beyond that. Several lines share a shot, and what changes is on the screen or the desk. Count them in film/TREATMENT.md before you finish.`;

export const ladderBlock = (niche?: LadderNiche, short = false, compare = false): string => [LADDER_RULES, niche ? LADDER_PACKS[niche] : "", short ? SHORT_LADDER : "", compare ? COMPARE_LADDER : "", niche === "tech" ? TECH_PICTURES : ""].filter(Boolean).join("\n");
