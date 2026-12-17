import type { LadderNiche } from "./prompts";

// What the treatment run is told for the ladder shape (the shape the owner's winning Shorts share), and one short
// rule per topic area. Prompt text only: it goes into PROMPTS.treatment when the brief asks for a ladder.

/** A worked ladder in the owner's reference style (2026-12-17), on a topic neither reference made: for its rhythm only. */
const FAN_EXAMPLE = `Example of the voice (a different topic; take its rhythm, never its words or facts):
The fan hums… but won't spin.
Push one blade with a broom, and off it goes. Why?
Let's build a fan from nothing.
A flat stick, spinning on a nail. That's it.
Spin it fast. You barely feel a breeze.
It slices the air. It doesn't push it.
So who sends the air down to you?
Put your hand out of a bus window. Tilt it a little.
The wind shoves it up.
The same way, tilt each blade a little.
Now every turn throws air down. That tilt is the blade's pitch.
But your arm can't spin it all night.
So, a motor. One thing to notice:
the middle stays still. The whole outer body spins around it.
Now the main problem.
Home power swings back and forth, fifty times a second.
The motor can't tell which way to turn. So it just shakes, and hums.
Who picks the direction?
A small can near the top. This is the capacitor.
It makes a second coil push a moment late, so the push goes round one way.
Last problem. Full speed is too cold at night.
So the switch on your wall gives the motor less. That's the regulator.
Now, that hum.
When the capacitor wears out, nothing picks the direction.
Your broom does that job. Once it turns, it keeps turning.
That's why one push starts it.
Tamil scripts take the rhythm, never these words.`;

const COMPARISON = "- Before a fix that is hard to believe, one comparison from home: something the viewer has done or watched at home or in the street, doing the very same thing the part will do (burst a cracker under a cup and the cup flies up, so burning petrol can push a piston; squeeze a perfume spray and the liquid breaks into drops, so a carburettor sprays petrol). Find this topic's own. It must be true of how the part works and let the viewer guess the fix before it is said; one that only looks alike, or needs explaining itself, is left out, and a fix that is already obvious gets none. In film/TREATMENT.md mark its shot \"COMPARISON\": the picture leaves the main place for 4 to 6 seconds, shows the everyday thing really doing it, close and moving, then comes back to the same spot where the part does the same movement.";

/** The ladder's rules; the 12 to 18 second film has no room for a comparison. */
const ladderRules = (short: boolean): string => `This film is a LADDER: it builds the real thing up from its simplest form, one problem and one fix at a time.
- The hook (the first ~8 seconds, one or several short lines) is a moment the viewer has lived or seen, and a who, why or how question about it, saying the thing's common name ("One kick, and the engine keeps spinning. Who keeps it going?"). It never says how or why. If input/brief.md gives an Opening hook, line 1 of film/lines.json is exactly that text.
- Then, only if the film really builds it, one short promise line ("Let's build one from nothing.").
- Start from the real simplest early form of the thing, or from what the viewer's body or home already does, said as fact in one to three tiny lines ("A wooden disc. A hole in the middle. That's it."). Never a made-up "If you…, you have a…" setup. The first problem comes within about 15 seconds.
- Then 3 to 5 problems (up to 6 in a film of 120 seconds or more). Each is one a viewer would really ask about, felt or heard, and drawable as it happens (it slips, leaks, snaps, overheats, goes dark), and the picture shows it happening. Ask many of them as the viewer's own question ("So who pushes the piston down now?"). Each fix causes or reveals the next problem. Fewer problems understood beat more named: give each one room.
- The fix is told as an action ("cut away the wood you don't need"), shown doing its job in everyday words, then named in two to four words ("This is a spoke."). Show it first, name it last.
${short ? "" : `${COMPARISON}\n`}- Introduce the hardest problem with "Now the main problem" (about 60 to 75% into the film), and the final one with "Last problem". A tally ("Now you have spokes, an iron rim and height. But…") may launch a new problem, never end the film.
- Keep one place for the whole film, the same machine or room cut open, and the picture returns there. COMPARISON shots are the one exception.
- One surprising fact inside the chain that most people do not know ("the spoke at the bottom carries the whole cart"), with its source in film/FACTS.md. A well-known story with no reliable source is left out, however good it sounds.
- A real documented event is optional. Use one only if its source says the very problem the line says; say what it meant for people, only as far as the source supports, with that source in film/FACTS.md. Add no sentence that only vouches for it, such as "That really happened." Otherwise leave it out: never invent or stretch one.
- The ending: a line that answers the hook in the hook's own words ("That's why one kick is enough."), then, if it is true, one line that points at something the viewer owns ("Look at your cycle wheel…"). No recap of the parts.
- Where what the line describes happens too fast to follow (a valve opening, a spark, blades spinning), mark the shot "SLOW MOTION" in the treatment: it is drawn slowed down, with a small "slow motion" tag.
- Where the parts do their work inside a closed body and the viewer has to see them move together in their real places (an engine running, a motor turning), mark the shot "SEE-THROUGH" in the treatment: the outer body turns clear like glass and the working parts inside stay solid. Only for such shots.
The owner should approve the narration the first time. Before you finish, check the narration once as a viewer who knows nothing about the topic and hears each line only once, and fix it yourself:
- A line holds one idea, normally 3 to 8 spoken words.
- Simple words that already mean something else are not used for the thing (a "water hole" is where animals drink; say "tiny well").
- A fix and the next problem never share words that mean different things (a protector that "cuts the power", then "a power cut"): reword one.
- A problem line says plainly what physically happened ("the water slid back down the pipe").
- Each fix answers the problem just before it; only its comparison may stand between them.
- Every line is one natural sentence a person would say aloud, and the ending brings in no new comparison or object the film has not shown.
Give the first line of film/lines.json a "headline": the words shown large on the first frame, for a viewer with the sound off. 3 to 6 words, at most 32 characters, in the film's language, a question or surprise about this thing that line 1 does not already say word for word (\"Why doesn't it explode?\"), true to the film.
Also write film/TURNS.json beside lines.json: {"turns":[{"line":"n05","problem":"...","fix":"..."}],"payoff":"...","answer":"n22","main":"n17"}, the same turns in the same order as the narration, 3 to 6 of them: "line" is the id in lines.json of the line where that turn's problem is first said (a different line for each turn, never the first line), "payoff" the name of the real thing, "answer" the id of the line that answers the hook (after at least half the lines) and "main" the id of the "Now the main problem" line (between half and 85% of the lines). If input/brief.md asks for a Series tease, also "next": the id of the last line, the tease.
${FAN_EXAMPLE}`;
export const LADDER_RULES = ladderRules(false);

export const LADDER_PACKS: Record<LadderNiche, string> = {
  objects: "Topic area: how a physical object works. Start from the real simplest early form of the thing, or from what the viewer's body or home already does (a wooden disc with a hole, a cycle pedal). Each problem is a real physical failure of the previous version (it tips, leaks, snaps, overheats). Each fix adds one part. Stop when the real object appears.",
  tech: "Topic area: how software or the internet works. Start from the simplest possible version (a postcard, one list in one file). Each problem must be a real failure of the previous version (anyone can read it, it is too slow, it breaks at scale), never trivia. Where a step is a simplification of how it really works, say \"roughly\".",
  "science-history": "Topic area: an invention or discovery. Each turn is a real problem the people of the time had and the fix they found, in the true order. Every date, name and number must be in film/FACTS.md with a source, or be left out. Say \"about\" where sources differ.",
  money: "Topic area: how a money system works (UPI, tax, loans). Explain how it works and give no advice: no \"you should\", no guaranteed returns. Every rule, rate or limit needs a source in film/FACTS.md and is stated as of its date. A legal or safety claim must be sourced from an official body.",
};

const SHORT_LADDER = "This film is only 12 to 18 seconds, which overrides the counts above: the hook only as the opening (no promise line, no separate start line), then exactly 2 turns, then one short line that answers the hook. Keep the whole narration under about 40 spoken words. Leave out comparisons, the real event, the surprising fact and the main-problem and last-problem signposts. film/TURNS.json has those 2 turns and \"answer\", and no \"main\".";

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
