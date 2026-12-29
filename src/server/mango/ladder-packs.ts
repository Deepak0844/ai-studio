import type { LadderNiche } from "./prompts";

// What the treatment run is told for the ladder shape (the shape the owner's winning Shorts share), and one short
// rule per topic area. Prompt text only: it goes into PROMPTS.treatment when the brief asks for a ladder.

/**
 * A worked ladder, for its rhythm only. The opening is the kind that stopped the swipe on our own films (something the viewer does, then trouble);
 * the body runs like the owner's skybridge reel (2026-12-27), in the plainest English. Its facts were checked for the lift film 786e9c19.
 */
export const LADDER_EXAMPLE_LINES = [
  "You step into a lift, the doors close, and the cable breaks.",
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
  "And that's what waits under your feet when...",
] as const;
/** A worked ladder that starts from a home thing (owner, 2026-12-28; the shape of the biggest hits studied that day). Never test the app on this topic. */
export const LADDER_START_LINES = [
  "You hang a wet cloth on your fan, but soon it's dry again.",
  "So, you stand the cloth in a bucket, and a pump keeps it wet.",
  "Now it stays wet, but it cools only your face.",
  "So, you use thick pads of dry grass on three sides of a box.",
  "Your small fan can't pull air through them, and you feel nothing.",
  "So, you put in a big fan, and now the whole room gets cool.",
  "But an hour later, the wet air makes your shirt stick to you.",
  "Open a window, and the wet air goes out.",
  "And your wet cloth is a room cooler.",
] as const;
const START_EXAMPLE = `Example with a START (a different topic; take its rhythm, never its words or facts):
${LADDER_START_LINES.join("\n")}
Its START is "wet cloth", and its first turn's line is the first one.`;
const LIFT_EXAMPLE = `Example without a START (a different topic; take its rhythm, never its words or facts):
${LADDER_EXAMPLE_LINES.join("\n")}
Its chain, first two rows: the cable breaks with you inside -> several cables -> (no name) -> all of them can still break; you fall again -> steel blocks that grab the rails -> (no name) -> nothing pulls them tight.
Heard twice, its last line runs straight into line 1.
Tamil scripts take the rhythm, never these words.`;

const COMPARISON = "- Before a fix that is hard to believe, one comparison from home: something the viewer has done or watched at home or in the street, doing the very same thing the part will do (burst a cracker under a cup and the cup flies up, so burning petrol can push a piston; squeeze a perfume spray and the liquid breaks into drops, so a carburettor sprays petrol). Find this topic's own. It must be true of how the part works and let the viewer guess the fix before it is said; one that only looks alike, or needs explaining itself, is left out, and a fix that is already obvious gets none. In film/TREATMENT.md mark its shot \"COMPARISON\": the picture leaves the main place for 4 to 6 seconds, shows the everyday thing really doing it, close and moving, then comes back to the same spot where the part does the same movement.";

/** The ladder's rules; the 12 to 18 second film has no room for a comparison. */
const ladderRules = (short: boolean): string => `This film is a LADDER: the viewer builds the real thing, one problem and one fix at a time. "You" are the builder: the lines say what you do, and what then goes wrong.
- Start from the real thing, finished: list in film/TREATMENT.md its main parts and, beside each, what a viewer would see go wrong without it. The chain is that list put in order, simplest version first, each failure caused by the fix before it. A part whose absence shows nothing is left out.
- Then write the chain in film/TREATMENT.md, one row a turn: what breaks (what a viewer sees happen) -> what you do -> the part's name -> what is still weak. What is still weak must lead to the next row; where it does not, change the order or drop the row. Write the lines from the chain.
- Before writing, read the rows in order and ask of each: can this happen yet? A problem uses only what the rows before have built (nothing swings on a bend before something moves it). Where it cannot, change the order.
- A reason to care, by the third line: what the finished thing gets a person that the plain one does not, a true thing they would want (no wheels, so no rattling ride). Say it inside a line that does something, never as a line of its own, with no number film/FACTS.md lacks.
- The hook: many viewers swipe away in the first 3 seconds, so nothing calm stands before the first failure. Line 1 already says the first failure, inside a moment the viewer has lived with the real thing: something their own hands or feet do (step in, plug in, turn the key, pour), and in the same breath what goes wrong, as it happens to "you" or to the thing you use. It names the real thing, takes at most 14 words, and says the failure by its end ("You push the plug in. Wrong way. Flip it. Wrong again."). The failure is one the real thing really has. Where the real thing never failed this way, line 1 has you build it or try it wrongly ("You seal a pot shut, light the gas, and the lid blows off."), so nobody thinks the real one broke. Where the topic is far from daily life (a sea tunnel, a data center), start from the moment it touches theirs (the car they drive in, the photo they save), never from the engineering. Where the viewer needs to know what the thing is made of, line 2 says it in one short line; then you start to fix it at once, because most who leave go between second 5 and second 15, while a film explains instead of fixing. A question may close the opening, one only; it is not needed. The opening never says how the real thing solves it. If input/brief.md gives an Opening hook, line 1 of film/lines.json is exactly that text, and where it does not say the first failure, that comes straight after it.
- A START is a second way to open, not the usual one: an everyday thing the viewer owns or uses that can do the real machine's job, badly, by the same physics, and becomes that machine one changed part at a time (a ceiling fan over a chair becomes a helicopter). Open on one only where its picture is strange enough to stop a thumb at a glance and its trouble can be seen in the first frame; else open on the failure, as above. It must be true: a thing that only looks like the machine is no START.
- The hook with a START: line 1 puts the home thing to work as the machine and says in the same breath what goes wrong with it ("You hang a wet cloth on your fan, but soon it's dry again."). A line 1 that only says you now have the machine is not allowed. The picture shows that trouble already beginning in the first frame. It names both, takes at most 14 words, and makes a picture that is a little mad and understood at a glance, already moving. Line 2 is its first fix. Then every fix changes or adds one part; what is not changed stays in view, and the last picture still shows the home thing or what it became.
- The beat of every turn: "But" (what goes wrong) -> "So, you" (what you do, one or two actions, said plainly) -> "Now" (one short line: it works, a breath) -> the next "But". Leave the "Now" line out where two would come close together. Once, near the middle, make the trouble a blow of three to seven words ("But the blocks are falling with you.").
- Then 3 or 4 problems (up to 6 in a film of 120 seconds or more). Each problem line is an event the picture can show, happening to the thing or to you ("the whole stack slides off the deck"), never a judgement ("it is too slow") or a missing feature ("it has no cover"). Fewer problems understood beat more named: give each one room. The third problem has begun by about second 20: between second 5 and second 20 something new goes wrong twice. It is never the same failure twice (a bridge that cracks, then its legs that crack).
- Each problem comes from what the last fix left weak, or from taking the same job one step further (faster, deeper, heavier, downhill, in the rain). Never a new item from a list.
- The fix is something you do, said as the action the picture shows ("you drop a steel cone into the holes and give it a quarter turn"), and it is what the real thing really has. Most parts are named inside the sentence that uses them ("you add springs, and fast lifts slow down before they stop"). One name worth knowing may come last, in its own tiny line ("That's the twist lock."). No line only defines a part or states a side fact.
- The problem and its fix are two different lines, so each gets its own picture.
- Where nobody builds the thing (a body, nature, a rule), you build it in the mind ("blood runs back, so you put a door in the pipe"). Never say that people really made it in this order unless film/FACTS.md does.
${short ? "" : `${COMPARISON}\n`}- "Now the main problem" or "Last problem" may introduce a problem where it helps; neither is needed.
- Keep one place for the whole film, the same machine or room cut open, and the picture returns there. COMPARISON shots are the one exception.
- One share moment, near the middle: a surprising true fact inside the chain that a viewer would want to tell a friend ("the spoke at the bottom carries the whole cart"). It is about a thing they have seen or used, it is not what they would guess, and a picture can show it. Say it in the line that uses it, with its source in film/FACTS.md. A well-known story with no reliable source is left out, however good it sounds.
- A real documented event is optional. Use one only if its source says the very problem the line says; say what it meant for people, only as far as the source supports, with that source in film/FACTS.md. Add no sentence that only vouches for it, such as "That really happened." Otherwise leave it out: never invent or stretch one.
- The real thing is said to be built ("That's a ...") only once the last problem is solved. Said earlier, it sounds like the end, and the viewer leaves before the next problem.
- The ending with a START: the last line says what the home thing has become ("And your wet cloth is a room cooler."), and the picture shows the finished machine at work. No join to line 1, no recap.
- The ending without a START turns the first picture round: what failed in the opening now holds, and the viewer knows why. If the opening asked a question, this line answers it in the question's own words. Then a last line that runs straight into line 1 when the film plays again: it stops on a joining word (when, if, because), and line 1, word for word, finishes the sentence. Read the two aloud together before you save ("And that's what waits under your feet when..." -> "You step into a lift..."). The answer is always said before it; only the join is left open. No recap of the parts. Where input/brief.md asks for a Series tease, the tease is the last line and there is no join.
- Where what the line describes happens too fast to follow (a valve opening, a spark, blades spinning), mark the shot "SLOW MOTION" in the treatment: it is drawn slowed down, with a small "slow motion" tag.
- Where the parts do their work inside a closed body and the viewer has to see them move together in their real places (an engine running, a motor turning), mark the shot "SEE-THROUGH" in the treatment: the outer body turns clear like glass and the working parts inside stay solid. Only for such shots.
The owner should approve the narration the first time. Before you finish, check the narration once as a viewer who knows nothing about the topic and hears each line only once, and fix it yourself:
- A line holds one idea: one thing that happens, or one thing you do with what it does. A small fact is not a line of its own: it goes into the line that uses it ("The door is heavy, so it falls shut", not "The door is heavy. It falls shut.").
- Every word is one a person who learned English at school knows (push, pull, break, stop, fall), and a part's name is said with what it is in easy words the first time ("a piston, a metal plug that slides in a tube").
- Simple words that already mean something else are not used for the thing (a "water hole" is where animals drink; say "tiny well").
- A fix and the next problem never share words that mean different things (a protector that "cuts the power", then "a power cut"): reword one.
- A problem line says plainly what physically happened ("the water slid back down the pipe").
- Each fix answers the problem just before it; only its comparison may stand between them.
- Every line is one natural sentence a person would say aloud, and the ending brings in no new comparison or object the film has not shown. Only the last line may stop open, to run into line 1.
Give the first line of film/lines.json a "headline": the words shown large on the first frame, for a viewer with the sound off. 3 to 6 words, at most 32 characters, in the film's language, about the same trouble line 1 says and the first picture shows, never the fix or the answer, and not line 1 word for word (\"Never seal this pot\"), true to the film. With a START it is about the home thing at work ("Fan + chair = ?"), never the fix.
Also write film/TURNS.json beside lines.json: {"start":"wet cloth","turns":[{"line":"n01","problem":"...","fix":"...","fixLine":"n02","nameLine":"n03","leaves":"..."}],"payoff":"...","payoffLine":"n14","answer":"n15"}, the same turns in the same order as the narration, 3 to 6 of them. "start" is the home thing in the very words line 1 says it with, left out where the film has no START. "line" is the id in lines.json of the line where that turn's problem is first said (a different line for each turn; the first turn's is the first line, or the second only after an Opening hook that does not say the failure); "fixLine" the line where its fix is said, after "line" and before the next problem; "nameLine" the line that names the part, left out where there is none; "leaves" what is still weak, or the next step of the job, that the next problem grows from (not needed on the last turn). "payoff" is the name of the real thing, and "payoffLine" the id of the line that tells the viewer it is now built: the last turn's "fixLine" or a later line. "answer", only when the opening asks a question, is the id of the line that answers it, after at least half the lines. If input/brief.md asks for a Series tease, also "next": the id of the last line, the tease.
${START_EXAMPLE}
${LIFT_EXAMPLE}`;
export const LADDER_RULES = ladderRules(false);

export const LADDER_PACKS: Record<LadderNiche, string> = {
  objects: "Topic area: how a physical object works. Open on the real thing at its simplest as it fails, or on a START (a stack of steel boxes on a ship in the first big wave, a wooden disc on an axle that splits). Each problem is a real physical failure of the previous version (it tips, leaks, breaks, overheats). Each fix adds one part. Stop when the real object appears.",
  tech: "Topic area: how software or the internet works. Open on the simplest version of it as it fails (a postcard a stranger reads, one list two people change at once). Each problem must be a real failure of the version before it, seen happening (a stranger reads the card, the screen freezes, two people take the last seat), never trivia. Where a step is a simplification of how it really works, say \"roughly\".",
  "science-history": "Topic area: an invention or discovery. Each turn is a real problem the people of the time had and the fix they found, in the true order: drop a row that does not lead on, never move it. Every date, name and number must be in film/FACTS.md with a source, or be left out. Say \"about\" where sources differ.",
  money: "Topic area: how a money system works (UPI, tax, loans). Explain how it works and give no advice: no \"you should\", no guaranteed returns. Every rule, rate or limit needs a source in film/FACTS.md and is stated as of its date. A legal or safety claim must be sourced from an official body.",
};

const SHORT_LADDER = "This film is only 12 to 18 seconds, which overrides the counts above: exactly 2 turns, the first one failing in line 1, then one short line that ends it (the answer, if the opening asked a question). Keep the whole narration under about 40 spoken words. Leave out comparisons, the real event, the surprising fact and any \"main problem\" or \"last problem\". film/TURNS.json has those 2 turns.";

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

export const ladderBlock = (niche?: LadderNiche, short = false): string => [ladderRules(short), niche ? LADDER_PACKS[niche] : "", short ? SHORT_LADDER : "", niche === "tech" ? TECH_PICTURES : ""].filter(Boolean).join("\n");
