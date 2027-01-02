import type { LadderNiche } from "./prompts";

// What the treatment run is told for the ladder shape (the shape the owner's winning Shorts share), and one short
// rule per topic area. Prompt text only: it goes into PROMPTS.treatment when the brief asks for a ladder.

/**
 * A worked ladder, for its rhythm only. The opening is the kind that stopped the swipe on our own films (something the viewer does, then trouble);
 * the body runs like the owner's skybridge reel (2026-12-27), in the plainest English. Its facts were checked for the lift film 786e9c19.
 */
export const LADDER_EXAMPLE_LINES = [
  "You step into a lift, and the cable breaks.",
  "So, you use several cables, and often just one can hold it all.",
  "Now, one can break and you won't fall.",
  "But if they all break, you fall again.",
  "So, you put steel blocks under the floor to grab the rails.",
  "But the blocks are falling with you.",
  "You tie them to a rope on a wheel up top.",
  "If you fall too fast, the wheel locks, and the rope pulls the blocks tight.",
  "But now you stop so fast that the floor hits you.",
  "So, you add springs, and fast lifts slow down before they stop.",
  "Now, every cable can break, and those blocks should still catch you.",
  "So, the next time a lift shakes, you know what's waiting under your feet.",
] as const;
/**
 * A worked ladder that says its trouble, then the promise (owner, 2026-12-30), and ends on that trouble beaten. Its facts: NSW and Victoria
 * health guidance on rainwater tanks, CGWB on recharge pits. Never test the app on this topic.
 */
export const LADDER_WANT_LINES = [
  "You turn on the tap, and not a drop comes out.",
  "So, run a pipe from your roof to a drum, for free water.",
  "But the first rain washes bird droppings straight into your drum.",
  "So, you send the first dirty water out through a side pipe.",
  "Now, clean rain fills it. But the sun turns the water green.",
  "So, you use a dark tank with a lid, because that green needs light.",
  "But mosquitoes come in and lay eggs in your water.",
  "So, you cover every opening with a fine net.",
  "Then one night it rains so hard that the tank overflows.",
  "So, you send the extra water into a pit of stones.",
  "Now the tap can run dry, and your tank still has water.",
] as const;
/** How many problems the writer is told to find for the length picked: a new one about every 15 to 22 seconds, leaving room to show how each fix works, as the owner's reference reels do (2026-12-30). */
const problemCount = (maxSeconds: number): string => (maxSeconds <= 60 ? "3" : maxSeconds <= 90 ? "4 to 5" : maxSeconds <= 120 ? "5 to 6" : "6 to 8");

const COMPARISON = "- Before a fix that is hard to believe, one comparison from home: something the viewer has done or watched, doing the very same thing the part will do. It must be true of how the part works and let the viewer guess the fix before it is said; one that only looks alike, or needs explaining itself, is left out, and a fix that is already obvious gets none. In film/TREATMENT.md mark its shot \"COMPARISON\": the picture leaves the main place for 4 to 6 seconds, shows the everyday thing really doing it, then comes back to the same spot where the part does the same.";

/** The ladder's rules; the 12 to 18 second film has no room for a comparison. */
const ladderRules = (short: boolean, maxSeconds: number): string => `This film is a LADDER: the viewer builds the real thing, one problem and one fix at a time. "You" are the builder: the lines say what you do, and what then goes wrong.
- Start from the real thing, finished: list in film/TREATMENT.md its main parts and, beside each, what a viewer would see go wrong without it. The chain is that list put in order, simplest version first, each failure caused by the fix before it. A part whose absence shows nothing is left out.
- Then write the chain in film/TREATMENT.md, one row a turn: what breaks (what a viewer sees happen) -> what you do -> the part's name -> what is still weak. What is still weak leads to the next row, and a problem uses only what the rows before have built (nothing swings on a bend before something moves it); where not, change the order or drop the row. Write the lines from the chain.
- A reason to care, by the third line: what the finished thing gets a person that the plain one does not, a true thing they would want. Say it inside a line that does something, with no number film/FACTS.md lacks.
- The opening is DISASTER or PUZZLE when the thing has a surprise; else TROUBLE, then the PROMISE. If input/brief.md gives an Opening hook, line 1 of film/lines.json is exactly that text. Where that hook is a DISASTER or PUZZLE, follow the PUZZLE rule for line 2. Otherwise the promise comes straight after it, or after the failure where that line says none. Many swipe away in the first 3 seconds, so no line only describes, defines or explains. The opening never says how the real thing solves it. It may ask one question, answered near the end; none is needed.
- DISASTER, the first choice for line 1: the worst true thing that happens to the thing, the one a viewer would least expect, said as happening to you, together with what should have stopped it (it is new, it is switched on, it is locked), so they have to know why. Take it from anywhere in the chain, often the last problem. It takes at most 11 words, Tamil 8. Set "puzzle": true in film/TURNS.json and follow the PUZZLE rule: no answer in line 1, Leave "want" out. Line 2 stays on line 1's trouble, in that same picture, and says what it costs you: it does not jump to a later injury or restart the chain. If line 1 is a later disaster, the chain's first failure comes by line 3. If line 1 asks a question, answer it after at least half the lines. Where the thing has no such surprise, open with TROUBLE.
- A harm to people that film/FACTS.md calls rare is never the opening, and a later line that says it also says it is rare. A rare failure of the thing may open only as one moment ("the cable breaks"), never as what usually happens.
- STRENGTH: a stranger who hears only line 1 must want to know why or what happens next. A thing everyone already knows or expects is not enough, however well it fits the form. Write three openings, pick the one hardest to scroll past, and list all three in film/TREATMENT.md.
- PUZZLE: line 1 may instead state, about the real object, two true things that seem not to fit together, both of which a picture shows. It gives no answer. Set "puzzle": true in film/TURNS.json, Leave "want" out, keep line 2 on line 1's trouble in that same picture and say what it costs you, put the chain's first failure by line 3 if line 1 is a later disaster, and answer the puzzle after at least half the lines ("answer"). Where line 1 is a puzzle, the TROUBLE and PROMISE rules below do not apply.
- TROUBLE: Line 1 already says the first failure, inside a moment the viewer has lived: something their own hands or feet do (turn, plug in, pour), and in the same breath what goes wrong, to "you" or to the thing you use, at the place where the thing gets built. What goes wrong is something a still picture shows (it spills, snaps, jams, stays dry): being slow, tiring or hard is not it. It takes at most 11 words, Tamil 8. It names what the viewer already uses; where line 2 is a PROMISE, neither line names the thing you are going to build. The failure is one the real thing really has; where it never failed this way, you build it or try it wrongly, so nobody thinks the real one broke. Where the topic is far from daily life, start where it touches theirs.
- PROMISE, only after TROUBLE: line 2 is the first fix, said as what you do and what you get, for their own life or home, in at most 15 words, Tamil 10. What you get is the thing they want (something useful they would really want), never the machine's name and never a fact to admire. The picture shows it really working. Then the next line takes it away, by about second 9. Where no honest promise exists, line 2 is the plain first fix and "want" is left out.
- START, only for an Opening hook, or the idea's opening in the notes, that puts a home thing to work: the thing does the real machine's job, badly, by the same physics, and becomes that machine one changed part at a time. Line 2 is its first fix. What is not changed stays in view, and the last picture still shows the home thing or what it became.
- Most who leave go between second 5 and second 15, while a film explains. So by about second 12 the viewer has heard a fix, seen it work and seen it fail; and by about second 20 a second fix is under way.
- The beat of every turn: what goes wrong -> what you add or do, said plainly -> HOW IT WORKS -> the next problem. "But" and "So" may join them, never on more than 3 lines in a row. Once, near the middle, make the trouble a blow of three to seven words.
- Then ${problemCount(maxSeconds)} problems, each bigger than the last: a new one every 15 to 22 seconds, each explained properly, until the length in input/brief.md is filled with real ones. Each problem line is an event the picture can show, happening to the thing or to you, never a judgement or a missing feature. The line says what it costs "you", not only what happens to a part. It is never the same failure twice.
- Each problem comes from what the last fix left weak, or from taking the same job one step further (faster, deeper, heavier, downhill, in the rain). Never a new item from a list. Walk the finished thing through what real life does to it, the small things too, each where it really happens to this thing (wind, rain, lightning, heat, night, a power cut, dirt, noise, someone using it wrongly), and how it copes: these are the next problems once it first works.
- The fix is something you do, said as the action the picture shows, and it is what the real thing really has. A new part is tied to the others: its line, or the next, says which part already there moves it or holds it. The last fix is a part the real thing has, not only advice. No line states a side fact.
- HOW IT WORKS: after the fix, one to three short lines walk the viewer through it in the order it happens, each one thing the picture can show: what moves or changes, what that pushes or stops, and why the problem is now gone. The viewer should be able to explain it to a friend. Where the part has a real name worth knowing, it comes after it is seen working, in its own tiny line or inside the last of these lines. Use everyday words, and add a number only where it helps picture the thing. A fix that is obvious gets one line, so nothing is padded.
- The problem and its fix are two different lines, so each gets its own picture.
- Where nobody builds the thing (a body, nature, a rule), you build it in the mind. Never say that people really made it in this order unless film/FACTS.md does.
${short ? "" : `${COMPARISON}\n`}- "Now the main problem" or "Last problem" may introduce a problem where it helps; neither is needed.
- Keep one place for the whole film: the same machine or room, cut open, where every problem happens and every fix is added. COMPARISON shots are the one exception.
- One share moment, near the middle: a surprising true fact inside the chain that a viewer would want to tell a friend. It is not what they would guess, and a picture can show it. Say it in the line that uses it, with its source in film/FACTS.md. A well-known story with no reliable source is left out, however good it sounds.
- A real documented event is optional. Use one only if its source says the very problem the line says; say what it meant for people, only as far as the source supports, with that source in film/FACTS.md. Add no sentence that only vouches for it, such as "That really happened." Otherwise leave it out: never invent or stretch one.
- The real thing is said to be built ("That's a ...") only once the last problem is solved. Said earlier, it sounds like the end. That line does not add advice to sit, wear or hold it differently.
- The ending of a START: the last line says what the home thing has become, and the picture shows it at work. No recap.
- Every other ending turns the first picture round: what failed in the opening now holds, and the viewer knows why. If the opening asked a question, this line answers it in the question's own words. The last line is a whole sentence that leaves the viewer satisfied: that trouble beaten, said as one plain picture, or one true thing they can now do or notice. It never stops half way ("because", "when..."). No recap of the parts.
- Where input/brief.md asks for a Series tease, the tease is the last line.
- Where what the line describes happens too fast to follow, mark the shot "SLOW MOTION" in the treatment: it is drawn slowed down, with a small tag that says so.
- Where the parts do their work inside a closed body and must be seen moving together, mark the shot "SEE-THROUGH" in the treatment: the outer body turns clear like glass, the working parts stay solid.
The owner should approve the narration the first time. Before you finish, check the narration once as a viewer who knows nothing about the topic and hears each line only once, and fix it yourself:
- A line holds one idea: one thing that happens, or one thing you do with what it does. A small fact is not a line of its own: it goes into the line that uses it.
- Every word is one a person who learned English at school knows (push, pull, break, stop, fall), and a part's name is said with what it is in easy words the first time.
- Simple words that already mean something else are not used for the thing.
- A fix and the next problem never share words that mean different things: reword one.
- A problem line says plainly what physically happened.
- Each fix answers the problem just before it; only its comparison may stand between them.
- Every line is one natural sentence a person would say aloud, and the ending brings in no new comparison or object the film has not shown.
Give the first line of film/lines.json a "headline": the words shown large on the first frame, for a viewer with the sound off. 3 to 6 words, at most 32 characters, in the film's language, true, not line 1 word for word, never the fix or the answer: about the same trouble line 1 says, or a START's home thing at work.
Also write film/TURNS.json beside lines.json: {"puzzle":true,"want":"...","turns":[{"line":"n01","problem":"...","fix":"...","fixLine":"n02","nameLine":"n03","leaves":"..."}],"payoff":"...","payoffLine":"n14","answer":"n15"}, the same turns in the same order as the narration, ${problemCount(maxSeconds)} of them. "puzzle": true only for a DISASTER or PUZZLE opening; then leave "want" out, and the first turn's "line" is line 2 or line 3. "want" is what the promise gives, in the very words the first fix says it with; "start" is a START's home thing, in line 1's words; leave out the ones the film does not have. "line" is the id in lines.json of the line where that turn's problem is first said (a different line for each turn; the first turn's is the first line, or a later one only after an Opening hook that does not say the failure); "fixLine" the line where its fix is said, after "line" and before the next problem; "nameLine" the line that names the part, left out where there is none; "leaves" what is still weak, or the next step of the job, that the next problem grows from (not needed on the last turn). "name" is the everyday name of the whole thing, as a viewer would type it; "payoff" is the name of the real thing, and "payoffLine" the id of the line that tells the viewer it is now built: the last turn's "fixLine" or a later line. "answer", only when the opening asks a question, is the id of the line that answers it, after at least half the lines. If input/brief.md asks for a Series tease, also "next": the id of the last line, the tease.`;
export const LADDER_RULES = ladderRules(false, 60);

export const LADDER_PACKS: Record<LadderNiche, string> = {
  objects: "Topic area: how a physical object works. Open on the real thing at its simplest, as it fails. Each problem is a real physical failure of the previous version (it tips, leaks, breaks, overheats). Each fix adds one part. Stop when the real object appears.",
  tech: "Topic area: how software or the internet works. Open on the simplest version of it as it fails. Each problem must be a real failure of the version before it, seen happening, never trivia. Where a step is a simplification of how it really works, say \"roughly\".",
  "science-history": "Topic area: an invention or discovery. Each turn is a real problem the people of the time had and the fix they found, in the true order: drop a row that does not lead on, never move it. Every date, name and number must be in film/FACTS.md with a source, or be left out. Say \"about\" where sources differ.",
  money: "Topic area: how a money system works (UPI, tax, loans). Explain how it works and give no advice: no \"you should\", no guaranteed returns. Every rule, rate or limit needs a source in film/FACTS.md and is stated as of its date. A legal or safety claim must be sourced from an official body.",
};

const SHORT_LADDER = "This film is only 12 to 18 seconds, which overrides the counts above: exactly 2 turns, a TROUBLE opening with the first one failing in line 1, then one short line that ends it (the answer, if the opening asked a question). Keep the whole narration under about 40 spoken words. Leave out HOW IT WORKS lines, comparisons, the real event, the surprising fact and any \"main problem\" or \"last problem\". film/TURNS.json has those 2 turns.";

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

export const ladderBlock = (niche?: LadderNiche, short = false, maxSeconds = 60): string => [ladderRules(short, maxSeconds), niche ? LADDER_PACKS[niche] : "", short ? SHORT_LADDER : "", niche === "tech" ? TECH_PICTURES : ""].filter(Boolean).join("\n");
