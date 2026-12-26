import type { FilmStyle, ScriptShape } from "@/server/core/film-form";
import { FLAT_FRAMINGS, FLAT_KINDS, FLAT_MAX_LINES, FLAT_MAX_SHOTS, FLAT_RULES, flatLimits, flatShapeRules } from "./flat-board";
import { WORD_CAPTIONS } from "./ladder-packs";
import { BATCH, DRAW_IN_PARTS, ENGINE, pictureRules, PROMPTS, SOUND_REFERENCE, type WebStyle } from "./prompts";
import { findingsNotes, type Finding } from "./review";

// What the AI is asked in a new 2D film after its script: the storyboard, its check and one fix, one finished picture a shot,
// their check and one fix, then movement and sound on the same drawing. Films started before keep PROMPTS.look and PROMPTS.build.

type Limits = ReturnType<typeof flatLimits>;

const rulesFor = (shape?: ScriptShape): string => [FLAT_RULES, flatShapeRules(shape)].filter(Boolean).join("\n");
const SIDE_FILES = "film/TURNS.json, film/RIDDLE.json, film/STORY.json or film/ANSWER.json, whichever the film has";

const HERE_BOARD = `You are planning the pictures of one 2D film. The owner's brief is in input/brief.md. Do not ask the owner questions.
- You have no shell and no internet. milestone(name) reports progress. film/ is your folder.
- Every reply re-reads everything so far: read all you need in one reply and write each file whole, in one go.`;

/** What a new session of each step is told first: it has read nothing yet. */
export const flatHere = (step: string, style?: FilmStyle): string => (step === "board" ? HERE_BOARD : `${PROMPTS.here(style)}

This is a new session and you have read nothing yet. The owner approved the script and film/STORYBOARD.json, the plan of every picture: read both first, with ref/style/STYLE.md, input/brief.md and what is already in film/, all in one reply. Where film/TREATMENT.md differs from the storyboard, the storyboard wins.`);

export const flatBoardTask = (shape?: ScriptShape): string => `Your task now: the storyboard. Draw nothing and write no code.
Read first, all in one reply: input/brief.md, film/lines.json, film/TREATMENT.md, film/FACTS.md, ref/style/STYLE.md, and ${SIDE_FILES}.
Imagine the film on a phone with the sound off. Write film/STORYBOARD.json, in plain words, so that someone else can draw each picture without asking you anything:
{"form": "flat", "topic": "...", "cast": [{"name", "what", "colors", "keeps"}], "shots": [{"id": "s01", "lines": ["n01"], "kind", "framing", "where", "shows", "start", "action", "end", "why", "cast": ["..."], "word", "feeling", "jump", "headline", "labels": [], "learns"}]}
- "cast" is every person or thing that comes back in more than one shot, at most 6: "what" it looks like, its "colors", and "keeps", what never changes about it.
- "shots": at most ${FLAT_MAX_SHOTS} shots. Every line of film/lines.json is in exactly one shot, in order. One line a shot is usual; 2 or ${FLAT_MAX_LINES} lines in a row share one only when they happen in the same picture, or when the film has more than ${FLAT_MAX_SHOTS} lines.
- "kind" is one of ${FLAT_KINDS.join(", ")}; "framing" one of ${FLAT_FRAMINGS.join(", ")}. "scene" is a real place or thing, "diagram" shows how something works, "chart" shows amounts, "text" is a card of words, for a rule or a list only.
- "where" is the place; "shows" the finished picture, with what is large and where it stands; "start", "action" and "end" what changes; "why" the cause of it, true to film/FACTS.md.
- "cast" names who and what of the cast is in the shot. "word" is the one spoken word of its lines the action lands on, spelled as the line has it.
- "jump" only when time or place has changed since the last shot: say why. "feeling" only in a story.
- "headline" (or "") and at most 3 "labels", in the film's language, a few words each: they must be read while the shot lasts.
- "learns" is what a viewer with the sound off knows after the shot.
- The first shot is the film's most striking moment, already happening, with the thing and its trouble both in the picture.
Picture rules:
${rulesFor(shape)}
Where the owner's notes in the brief ask for something, the notes win. State nothing that is not in film/FACTS.md. If input/notes.md exists, the owner sent the last version back: follow it. Then stop.`;

export const flatBoardFix = (faults: readonly Finding[], notes: readonly string[], shape?: ScriptShape): string => `A viewer who only had the lines and the storyboard, and the app's own check, found these faults in film/STORYBOARD.json:
${[findingsNotes([...faults]), ...notes.map((n) => `- ${n}`)].filter(Boolean).join("\n")}
Read film/STORYBOARD.json and film/lines.json again and fix every one in this one round: write the whole file once, keep what already works, and keep its form (every line in exactly one shot, in order, at most ${FLAT_MAX_SHOTS} shots of at most ${FLAT_MAX_LINES} lines). Never change the lines. The fixed storyboard keeps these rules:
${rulesFor(shape)}
Then stop.`;

export const flatBoardReview = (shape?: ScriptShape): string => `Read every file in input/: brief.md, lines.json, storyboard.json, facts.md, and the script type's own file when there is one (turns.json, riddle.json or story.json). Write no file.
Someone else planned the pictures of a short 2D film in the look the brief names; they will be drawn exactly as written. Imagine watching it on a phone with the sound off, then read the lines.
The storyboard was written to these rules:
${rulesFor(shape)}
Report a shot when (the word before each is the fault's kind):
- moment: it holds separate moments that need a cut, a split screen or a jump in time;
- object: it needs someone or something that comes back and is not in "cast", or shows a cast member differently from its "what", "colors" or "keeps";
- order: it does not follow on from the shot before it and has no "jump", or a script type's rule about order is broken;
- cause: its line states a result and neither it nor the shot before it shows the cause, or the result is only written as text;
- learn: a silent viewer would not learn from it what its "learns" says, or it only decorates the line;
- real: it could not be so in real life, in a film that explains something real;
- facts: its picture, "why", headline or labels say what facts.md does not support or what is known to be untrue;
- place: a viewer would not know where they are.
These limits are fixed, so never ask to break them: at most ${FLAT_MAX_SHOTS} shots, at most ${FLAT_MAX_LINES} lines a shot, each line in one shot, the lines as they are, everything drawn as flat pictures. Where the brief's notes ask for something, it is not a fault.
Report only clear faults, never taste.
Answer with JSON only, at most 12 items, the worst first: [{"line":"s02","kind":"cause","wrong":"what is wrong","show":"what to show instead"}], or [] if it works.`;

const limitLines = (limits: Limits): string => limits.map((l) => `- ${l.id} (${l.lines.join(", ")}) ${l.seconds} s, ${l.maxChars ? `at most ${l.maxChars} characters each` : "no headline and no label"}`).join("\n");
const captions = (shape?: ScriptShape): string => (shape === "ladder" ? `\n${WORD_CAPTIONS}` : "");
const FRAMES = `Write film/FRAMES.json as {"s01": 3.2, "s02": 7.5, ...}: for every shot, one second inside its own lines at which its picture is complete, with every part, label and headline of it on screen and nothing half drawn or fading.`;

export const flatLookTask = (limits: Limits, style?: FilmStyle, shape?: ScriptShape): string => `Your task now: one finished picture for every shot of film/STORYBOARD.json. No movement and no sound yet: no mix.py, no cues.json.
Read in full, in one reply: ref/guides/TECHNIQUE.md, input/durations.json and input/words.json (the real voice: time the film to it). You may read ref/style/DEMO.md and ref/style/demo/ to learn technique, never its story, shots or timings. ${ENGINE[(style ?? "iso-infographic") as WebStyle]}
Do not read the code under ref/core/: what you need of it is in TECHNIQUE.md.
- film/index.html is the whole film's page, on its real timeline: each line starts where the voice puts it, and window.EV has {type: "line", id, t} for the second each line of film/lines.json starts, beside the usual window.DUR, window.render(t), window.READY and window.TEXTS.
- Draw each shot as it stands when it is complete ("shows" and "end"), and hold that picture for the whole shot. A look that draws itself stroke by stroke shows the finished drawing now; its strokes come with the movement.
- Keep each shot's drawing in a function or file of its own that is given the shot's own time from 0 to 1, so that movement can be added later without drawing it again.
- Draw each member of the cast once, as one reusable drawing, and use it in every shot.
- Captions are on screen as they will be in the film, and nothing sits under them.
- How long each shot lasts, and the longest headline or label it has time for:
${limitLines(limits)}
${FRAMES}
${DRAW_IN_PARTS}
Where a rule below differs from film/STORYBOARD.json, the storyboard wins: the owner approved it.
${pictureRules()}${captions(shape)}
Then look at every shot once at its time in film/FRAMES.json: is it what the storyboard says, in the style of ref/style/STYLE.md and ref/style/poster.jpg, with nothing cropped, overlapping, half drawn or too small for a phone, and each cast member the same in every shot? Fix everything you found in one reply, then look again only at the shots you changed. Then stop.`;

export const flatLookNote = (limits: Limits): string => `The owner looked at the pictures and sent them back: read input/notes.md in full. Change only what the note asks for, and leave every other shot as it is.
Read first, all in one reply, what you have not read in this chat: film/STORYBOARD.json, film/FRAMES.json and the drawing code of the shots the note is about.
- Where the note differs from film/STORYBOARD.json, the note wins: leave the storyboard file as it is.
- Pictures only: no movement and no sound yet.
- How long each shot lasts, and the longest headline or label it has time for:
${limitLines(limits)}
${FRAMES}
Look at the changed shots, fix what is still wrong, then stop.`;

export const flatPicturesReview = (shape?: ScriptShape): string => `Read input/storyboard.json, ref/review/lines.txt, every picture ref/review/sheet-*.jpg and ref/review/target.jpg. Write no file.
There is one finished picture per shot of a short 2D film: sheet-N.jpg is the shot on line N of lines.txt. A SHOT line there is a fault the app measured: leave it, it is already reported. Movement is added later: never report that nothing moves or that an action has not happened yet.
ref/review/target.jpg shows how this look is meant to be drawn, with another subject: compare only how it is drawn, never what it shows.
Report a shot when its picture:
- does not show what the storyboard's "shows", "end" and "where" say, or a viewer could not name what they see;
- is half drawn: an outline with no filling the look gives everything else, part of a word, a shape still fading in, an empty box;
- shows a member of the cast in another shape, colour or size than its "what", "colors" and "keeps", or than in the other pictures;
- has something cropped by accident, hidden, overlapping, floating or in pieces, or a label that covers the thing, points at the wrong thing or touches the captions;
- has its subject too small or too pale to read on a phone, or a large empty part;
- has a word misspelled, cut off or in the wrong language, or a number the storyboard does not have;
- is drawn far worse than the target, or not in its look.
${flatShapeRules(shape) ? `The storyboard was also held to this; report a picture that breaks it:\n${flatShapeRules(shape)}\n` : ""}If input/notes.md exists, the owner asked for those changes after the storyboard was written. Where a note differs from the storyboard, the note wins: report what a note asks for that the picture does not show, and never report what a note took out or changed.
Report only clear faults, never taste.
Answer with JSON only, at most 12 items, the worst first: [{"line":"s02","wrong":"what is wrong in the picture","show":"what it should show"}], or [] if every picture is right. "line" is the shot id.`;

export const flatPicturesFix = (f: Finding[]): string => `A checker compared the pictures with film/STORYBOARD.json and found these, by shot:
${findingsNotes(f)}
If input/notes.md exists, the owner's note wins over the storyboard and over a fault above: never bring back what it took out or changed.
Fix each one in that shot's own drawing, all in one reply, and change no other shot. Pictures only: no movement and no sound. ${FRAMES} Then look once at the shots you changed, and stop.`;

export const flatMotionTask = (shape?: ScriptShape): string => `The owner approved one picture per shot (input/notes.md holds any notes). Your task now: the movement and the sound, on the same drawing. Do not draw the shots again.
Read first, all in one reply: film/STORYBOARD.json, film/FRAMES.json, film/index.html and the drawing files beside it, input/durations.json, input/words.json and ref/guides/TECHNIQUE.md.
- Each shot goes from its "start", through its "action", to its "end", the way ref/style/STYLE.md says this look moves (drawn stroke by stroke, cut out, on twos). A viewer with the sound off must see what causes what.
- The main action lands on the shot's "word": in input/words.json a word's startS counts from the start of its line.
- The approved picture is what each shot shows at its time in film/FRAMES.json: every move, stroke and fade of it is finished by then, and nothing in it is moved, resized, recoloured, reworded or taken out. Leave film/FRAMES.json as it is.
- A shot starts where the last one ended, unless its "jump" says otherwise.
- Where input/notes.md differs from film/STORYBOARD.json, the note wins, in the movement too.
- Keep window.EV's {type: "line", id, t} for the start of every line.${captions(shape)}
${SOUND_REFERENCE}
Then write film/mix.py, film/cues.json and film/CREDITS. Run the review loop of TECHNIQUE.md section 8: contact sheets over the whole film, a few 0.2 s strips for the key actions that need them, events, readcheck, sound_check. ${BATCH} Then stop.`;
