import type { LadderNiche } from "./prompts";

// What the treatment run is told for the ladder shape (the shape the owner's winning Shorts share), and one short
// rule per topic area. Prompt text only: it goes into PROMPTS.treatment when the brief asks for a ladder.

/** A worked ladder in the style of the owner's reference reels (2026-12-25), on a topic none of them made: for its rhythm only. */
const LIFT_EXAMPLE = `Example of the voice (a different topic; take its rhythm, never its words or facts):
Step up to a ski lift, and the chair sweeps you off your feet.
It hangs from a steel rope that never slows down.
So you slow the rope to walking pace.
But one rope pulls every chair, so now the whole mountain crawls.
Keep the rope fast instead, and hang each chair from a clamp that lets go.
At the station, a rail pushes a lever, and the jaws open.
That's the detachable grip.
But your chair is still flying in at full speed.
So you add a row of spinning tires that slows it down, tire by tire.
Now it's at walking pace, and you just sit down.
But clamp a slow chair to a fast rope, and it jerks like a dog on a leash.
More tires speed you back up until you match the rope, and the jaws bite.
And the rope that knocked you over? It never slowed down for you.
Its chain, first two rows: the chair sweeps you off your feet -> slow the rope -> (no name) -> every chair is slow now; the whole mountain crawls -> a clamp that lets go of the fast rope -> detachable grip -> the loose chair is still fast.
Tamil scripts take the rhythm, never these words.`;

const COMPARISON = "- Before a fix that is hard to believe, one comparison from home: something the viewer has done or watched at home or in the street, doing the very same thing the part will do (burst a cracker under a cup and the cup flies up, so burning petrol can push a piston; squeeze a perfume spray and the liquid breaks into drops, so a carburettor sprays petrol). Find this topic's own. It must be true of how the part works and let the viewer guess the fix before it is said; one that only looks alike, or needs explaining itself, is left out, and a fix that is already obvious gets none. In film/TREATMENT.md mark its shot \"COMPARISON\": the picture leaves the main place for 4 to 6 seconds, shows the everyday thing really doing it, close and moving, then comes back to the same spot where the part does the same movement.";

/** The ladder's rules; the 12 to 18 second film has no room for a comparison. */
const ladderRules = (short: boolean): string => `This film is a LADDER: the viewer builds the real thing, one problem and one fix at a time. "You" are the builder: the lines say what you do, and what then goes wrong.
- First write the chain in film/TREATMENT.md, one row a turn: what breaks (what a viewer sees happen) -> what you do -> the part's name -> what is still weak. What is still weak must lead to the next row; where it does not, change the order or drop the row. Write the lines from the chain.
- The hook: many viewers swipe away in the first 3 seconds, so nothing calm stands before the first failure. Line 1 already says the first failure, as it happens to "you" or to the thing you use, and names the real thing ("Your lift hangs from one cable, and it snaps."): the failure is said within its first 10 words or so, and it is one the real thing really has. Where the viewer needs to know what the thing is made of, line 2 says it in one short line; then you start to fix it. A question may close the opening, one only; it is not needed. The opening never says how the real thing solves it. If input/brief.md gives an Opening hook, line 1 of film/lines.json is exactly that text, and where it does not say the first failure, that comes straight after it.
- Then 3 to 5 problems (up to 6 in a film of 120 seconds or more). Each problem line is an event the picture can show, happening to the thing or to you ("the whole stack slides off the deck"), never a judgement ("it is too slow") or a missing feature ("it has no cover"). Fewer problems understood beat more named: give each one room.
- Each problem comes from what the last fix left weak, or from taking the same job one step further (faster, deeper, heavier, downhill, in the rain). Never a new item from a list.
- The fix is something you do, said as the action the picture shows ("you drop a steel cone into the holes and give it a quarter turn"), and it is what the real thing really has. Show it first, name it last, in its own tiny line ("That's the twist lock."), only where the name is worth knowing.
- The problem and its fix are two different lines, so each gets its own picture.
- Where nobody builds the thing (a body, nature, a rule), you build it in the mind ("blood runs back, so you put a door in the pipe"). Never say that people really made it in this order unless film/FACTS.md does.
${short ? "" : `${COMPARISON}\n`}- "Now the main problem" or "Last problem" may introduce a problem where it helps; neither is needed.
- Keep one place for the whole film, the same machine or room cut open, and the picture returns there. COMPARISON shots are the one exception.
- One surprising fact inside the chain that most people do not know ("the spoke at the bottom carries the whole cart"), with its source in film/FACTS.md. A well-known story with no reliable source is left out, however good it sounds.
- A real documented event is optional. Use one only if its source says the very problem the line says; say what it meant for people, only as far as the source supports, with that source in film/FACTS.md. Add no sentence that only vouches for it, such as "That really happened." Otherwise leave it out: never invent or stretch one.
- The ending turns the first picture round: what failed in the opening now holds, and the viewer knows why. If the opening asked a question, this line answers it in the question's own words. Then, if it is true, one line with a twist or something the viewer owns. No recap of the parts.
- Where what the line describes happens too fast to follow (a valve opening, a spark, blades spinning), mark the shot "SLOW MOTION" in the treatment: it is drawn slowed down, with a small "slow motion" tag.
- Where the parts do their work inside a closed body and the viewer has to see them move together in their real places (an engine running, a motor turning), mark the shot "SEE-THROUGH" in the treatment: the outer body turns clear like glass and the working parts inside stay solid. Only for such shots.
The owner should approve the narration the first time. Before you finish, check the narration once as a viewer who knows nothing about the topic and hears each line only once, and fix it yourself:
- A line holds one idea: one thing that happens, or one thing you do with what it does.
- Simple words that already mean something else are not used for the thing (a "water hole" is where animals drink; say "tiny well").
- A fix and the next problem never share words that mean different things (a protector that "cuts the power", then "a power cut"): reword one.
- A problem line says plainly what physically happened ("the water slid back down the pipe").
- Each fix answers the problem just before it; only its comparison may stand between them.
- Every line is one natural sentence a person would say aloud, and the ending brings in no new comparison or object the film has not shown.
Give the first line of film/lines.json a "headline": the words shown large on the first frame, for a viewer with the sound off. 3 to 6 words, at most 32 characters, in the film's language, a question or surprise about this thing that line 1 does not already say word for word (\"Why doesn't it explode?\"), true to the film.
Also write film/TURNS.json beside lines.json: {"turns":[{"line":"n01","problem":"...","fix":"...","fixLine":"n03","nameLine":"n04","leaves":"..."}],"payoff":"...","answer":"n15"}, the same turns in the same order as the narration, 3 to 6 of them. "line" is the id in lines.json of the line where that turn's problem is first said (a different line for each turn; the first turn's is the first line, unless an Opening hook was given that does not say the failure); "fixLine" the line where its fix is said, after "line" and before the next problem; "nameLine" the line that names the part, left out where there is none; "leaves" what is still weak, or the next step of the job, that the next problem grows from (not needed on the last turn). "payoff" is the name of the real thing. "answer", only when the opening asks a question, is the id of the line that answers it, after at least half the lines. If input/brief.md asks for a Series tease, also "next": the id of the last line, the tease.
${LIFT_EXAMPLE}`;
export const LADDER_RULES = ladderRules(false);

export const LADDER_PACKS: Record<LadderNiche, string> = {
  objects: "Topic area: how a physical object works. Open on the real thing at its simplest as it fails (a stack of steel boxes on a ship in the first big wave, a wooden disc on an axle that splits). Each problem is a real physical failure of the previous version (it tips, leaks, snaps, overheats). Each fix adds one part. Stop when the real object appears.",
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
