"use client";

import Image from "next/image";
import { useActionState, startTransition, useRef, useState } from "react";
import { isAnimiStyle } from "@/server/animi/jobs";
import { defaultLength, type FilmSize, FILM_LANGUAGES, FILM_PACES, FILM_SIZES, FILM_STYLES, GENRES, is3d, lengthsFor, longLook, PICTURE_BUDGET_INR, SEEN_AT, isBlender, isCartoonWorld, isHiddenLook, houseLooks, IDEA_HOOK, isFlat, isOpen3d, matchesLook, versionOk, NOTES_MAX, STORY_THEMES, stylePoster, stylesFor, suitsShape, TOPIC_MAX, type ScriptShape } from "@/server/core/film-form";
import { cn, control, fade, focusRing } from "@/ui/lib/cn";
import { Button } from "@/ui/primitives/button";
import { Input } from "@/ui/primitives/input";
import { Label } from "@/ui/primitives/label";
import type { FilmPrefill } from "@/server/db/ideas";
import { costWarning } from "@/server/core/film-cost";
import type { HookChoice, HookKind } from "@/server/core/hook-suggest";
import type { StoryIdea } from "@/server/core/story-ideas";
import { autoVoice, voiceFits } from "@/server/core/voice-profiles";
import type { VoiceChoices } from "@/server/db/voice-profiles";
import { startFilmAction, suggestHooksAction, suggestStoryIdeasAction, type NewFilmState } from "./actions";

const MAX_ATTEMPTS = 10;
import type { Locked } from "@/server/db/series-context";
import { StatusLine } from "@/ui/states/status-line";
type Shape = ScriptShape;
const SHAPES: ReadonlyArray<{ id: Shape; title: string; line: string; best: string }> = [
  { id: "explain", title: "Explainer", line: "Step-by-step breakdown.", best: "Default structure" },
  { id: "ladder", title: "Ladder", line: "You build it: each fix leads to the next problem.", best: "Great for retention" },
  { id: "algorithm", title: "Algorithm", line: "The code runs for real, drawn by the app in simple 2D.", best: "Coding and DSA topics" },
  { id: "riddle", title: "Riddle", line: "Question, pause, then reveal.", best: "Comment-friendly" },
  { id: "tale", title: "Story", line: "Narrative: mystery, comedy, folk, drama.", best: "2D looks only" },
  { id: "story", title: "Kids story", line: "Character fable with a moral.", best: "Character look" },
];
const NICHES = [{ id: "objects", label: "How objects work" }, { id: "tech", label: "Tech and software" }, { id: "science-history", label: "Science and history" }, { id: "money", label: "Money and finance" }] as const;

const selectClass = cn("w-full rounded-control border border-control bg-surface px-4 text-body text-text", control, fade, focusRing);
const areaClass = cn("w-full rounded-control border border-control bg-surface px-4 py-2 text-body text-text", control, fade, focusRing);

/** One choice of a radio group: the real input is hidden but stays in the form; the box next to it shows the state. */
function Choice({ name, value, checked, onChange, disabled, hidden, className, children }: { name: string; value: string; checked: boolean; onChange: () => void; disabled?: boolean; /** Out of sight but still in the form, so what is chosen is always sent. */ hidden?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <label hidden={hidden} className={cn("relative block min-w-0", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} disabled={disabled} className="peer sr-only" />
      <span className={cn("flex min-h-11 w-full rounded-control border border-control bg-surface text-body text-text sm:min-h-8", fade, "peer-checked:border-text peer-checked:bg-raised peer-checked:ring-1 peer-checked:ring-text peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-text peer-disabled:bg-raised", className)}>{children}</span>
    </label>
  );
}

const HOOK_KINDS: Record<HookKind, string> = { home: "Home thing at work", trouble: "Trouble in the line", calm: "Calm line, look again" };

const Section = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <section className="flex min-w-0 flex-col gap-2.5 rounded-card border border-border bg-surface p-pad">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="m-0 text-body font-semibold">{title}</h2>
      {hint ? <p className="m-0 text-small text-muted">{hint}</p> : null}
    </div>
    {children}
  </section>
);

/** `prefill` fills the form in when it was opened from Ideas or a series (`from` says which); nothing starts until Start film is pressed. */
export function NewFilmForm({ requestId, limitInr, model, rate, channels, prefill = null, from = {}, threeDProblem = null, voices, series = null }: { /** Opened from a series part: 2D tall only, with the series' genre and Part 1's settings. */ series?: { genre: string | null; locked: Locked | null } | null; /** Why 3D cannot be chosen now, or null. */ threeDProblem?: string | null; /** The voice profiles on offer (empty when narration does not come from VoiceStudio or it did not answer). */ voices: VoiceChoices; requestId: string; limitInr: number; /** The Claude model films run on now, or null when they run elsewhere. */ model: "sonnet" | "opus" | null; /** Rupees per dollar. */ rate: number; channels: ReadonlyArray<{ channelId: string; title: string; language?: string; look?: string | null }>; prefill?: FilmPrefill | null; from?: Record<string, string> }) {
  const [state, run, pending] = useActionState<NewFilmState, FormData>(startFilmAction, {});
  const lock = series?.locked ?? null;
  const [shape, setShape] = useState<Shape>(lock?.shape ?? (series?.genre ? "tale" : (prefill?.shape ?? "explain")));
  const [channelId, setChannelId] = useState(channels.some((c) => c.channelId === prefill?.channelId) ? prefill!.channelId! : "");
  // The look the channel's films are made in. With no channel chosen yet: the one saved look, unless the channels differ.
  const savedLooks = channelId ? [channels.find((c) => c.channelId === channelId)?.look] : [...new Set(channels.flatMap((c) => c.look ?? []))];
  const homeLook = savedLooks.length === 1 ? houseLooks().find((s) => s.id === savedLooks[0] && ((shape !== "tale" && !series) || longLook(s.id))) : undefined;
  /** null: not picked, so the look follows the channel. */
  const [pickedStyle, setStyle] = useState<string | null>(null);
  const style = lock?.style ?? (shape === "algorithm" ? "cutaway-3d" : pickedStyle) ?? homeLook?.id ?? FILM_STYLES[0].id;
  // A free-form 3D look stops at sample pictures unless the owner unticks it.
  const [pickedCheck, setCheckPictures] = useState<boolean | null>(null);
  const checkPictures = pickedCheck ?? isOpen3d(style);
  const flat = isFlat(style); // a 2D film always stops at its pictures
  const [search, setSearch] = useState("");
  const three = is3d(style) || isOpen3d(style); // all tall only
  const [pictureBudget, setPictureBudget] = useState<number>(PICTURE_BUDGET_INR.usual);
  const stopMotion = isAnimiStyle(style);
  const styleNote = three || flat;
  const formRef = useRef<HTMLFormElement>(null);
  const [tease, setTease] = useState(false);
  const [niche, setNiche] = useState<string>("objects");
  /** Set only by the owner's own pick: until then the length follows the language, script type and look. */
  const [pickedLength, setPickedLength] = useState<string | null>(null);
  const [orient, setOrient] = useState<"tall" | "wide">("tall");
  const [quality, setQuality] = useState<"1080" | "720">(lock?.size?.startsWith("720") ? "720" : "1080");
  const [hooks, setHooks] = useState<HookChoice[]>([]);
  const [hookText, setHookText] = useState(prefill?.hook ?? "");
  const [hookEn, setHookEn] = useState(prefill?.hook ?? "");
  const [hookFormula, setHookFormula] = useState<string>(prefill?.hook ? IDEA_HOOK : "");
  /** The pictures that came with the picked line; they go when its words change. */
  const [hookSeen, setHookSeen] = useState<string[]>([]);
  const [hookNote, setHookNote] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [lang, setLang] = useState<string>(lock?.lang ?? prefill?.lang ?? "en");
  // The same film in the other language, made when this film is approved (3D looks only, see versionOk). null: the first channel of that language.
  const [alsoOn, setAlsoOn] = useState(false);
  const [alsoChannel, setAlsoChannel] = useState<string | null>(null);
  const otherLang = lang === "en" ? "ta" : "en";
  const otherLabel = FILM_LANGUAGES.find((l) => l.id === otherLang)!.label;
  const alsoChannels = channels.filter((c) => c.language === otherLang);
  const alsoChannelNow = alsoChannel !== null && (alsoChannel === "" || alsoChannels.some((c) => c.channelId === alsoChannel)) ? alsoChannel : (alsoChannels[0]?.channelId ?? "");
  const alsoNow = alsoOn && versionOk(style);
  // null: not picked, so the voice follows the language.
  const [voicePick, setVoice] = useState<string | null>(lock ? (lock.voice ?? "") : null);
  const [alsoVoicePick, setAlsoVoice] = useState<string | null>(null);
  const voice = voicePick ?? autoVoice(voices, lang === "ta" ? "ta" : "en");
  const alsoVoice = alsoVoicePick ?? autoVoice(voices, otherLang);
  const [topic, setTopic] = useState(prefill?.topic ?? "");
  const [notes, setNotes] = useState(prefill?.notes ?? "");
  const [theme, setTheme] = useState<string>(prefill?.theme ?? STORY_THEMES[0].id);
  const [genre, setGenre] = useState<string>(series?.genre ?? GENRES[0].id);
  const [ideas, setIdeas] = useState<StoryIdea[]>([]);
  const [ideaTitle, setIdeaTitle] = useState("");
  const [ideaNote, setIdeaNote] = useState<string | null>(null);
  const [askingIdeas, setAskingIdeas] = useState(false);
  const [ideaAttempt, setIdeaAttempt] = useState(0);
  // Hooks are written for one topic and language: a change of either makes them stale.
  const clearHooks = () => { setHooks([]); setHookText(""); setHookEn(""); setHookFormula(""); setHookSeen([]); setHookNote(null); };
  const suggest = async () => {
    if (!formRef.current) return;
    if (attempt >= MAX_ATTEMPTS) { setHookNote("That is enough tries for this form. Reload the page to ask again."); return; }
    const data = new FormData(formRef.current);
    data.set("hookAttempt", String(attempt));
    setAsking(true);
    setHookNote(null);
    const r = await suggestHooksAction(data).catch(() => ({ ok: false as const, message: "Writing hooks failed. Try again." }));
    setAsking(false);
    setAttempt((n) => n + 1);
    if (r.ok) setHooks(r.hooks);
    else setHookNote(r.message);
  };
  // Story ideas are written for one theme and language: a change of either makes them stale.
  const clearIdeas = () => { setIdeas([]); setIdeaTitle(""); setIdeaNote(null); };
  const suggestIdeas = async () => {
    if (!formRef.current) return;
    if (ideaAttempt >= MAX_ATTEMPTS) { setIdeaNote("That is enough tries for this form. Reload the page to ask again."); return; }
    const data = new FormData(formRef.current);
    data.set("storyAttempt", String(ideaAttempt));
    setAskingIdeas(true);
    setIdeaNote(null);
    const r = await suggestStoryIdeasAction(data).catch(() => ({ ok: false as const, message: "Writing story ideas failed. Try again." }));
    setAskingIdeas(false);
    setIdeaAttempt((n) => n + 1);
    if (r.ok) { setIdeas(r.ideas); setIdeaTitle(""); } else setIdeaNote(r.message);
  };
  // Picking an idea fills the topic and the notes (the owner can still edit both).
  const pickIdea = (i: StoryIdea) => {
    setIdeaTitle(i.title);
    setTopic(i.title.slice(0, TOPIC_MAX));
    setNotes((i.source === "fable" ? `Retell this public-domain fable in our own words; do not copy a published translation: ${i.line}` : `An original story: ${i.line}`).slice(0, NOTES_MAX));
  };
  const pick = (h: HookChoice) => { setHookText(h.text); setHookEn(h.textEn); setHookFormula(h.formula); setHookSeen(h.seen); };
  // Submitted by hand: a form `action` is cleared when it returns, and a refusal must not wipe the topic and notes.
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };

  // What is on offer now: a story alone gets the shortest length, 3D is tall only, and the looks are ordered by script type, then searched.
  const lengths = lengthsFor(style, shape);
  const orientNow = three ? "tall" : orient; // 3D is tall only
  const sizeNow = (orientNow === "tall" ? (quality === "720" ? "720x1280" : "1080x1920") : quality === "720" ? "1280x720" : "1920x1080") as FilmSize;
  const lengthNow = pickedLength && lengths.some((l) => l.id === pickedLength) ? pickedLength : defaultLength(lang === "ta" ? "ta" : "en", shape, style, sizeNow);
  // The app draws an algorithm film itself, so there is no drawing to pay for.
  const overCost = shape === "algorithm" ? null : costWarning({ style, seconds: lengths.find((l) => l.id === lengthNow)!.seconds, model, rate, limitInr });
  // A story and a series need a 2D look; a later part keeps Part 1's.
  const offered = FILM_STYLES.filter((s) => !isHiddenLook(s.id)).length;
  const ordered = stylesFor(shape).filter((s) => !isHiddenLook(s.id) && (lock ? s.id === lock.style : shape === "algorithm" ? s.suits : (shape !== "tale" && !series) || longLook(s.id)))
    .sort((a, b) => Number(b.id === homeLook?.id) - Number(a.id === homeLook?.id)); // the channel's own look first, so the chosen card is in view
  const shown = ordered.filter((s) => matchesLook(s, search)).length;
  const current = FILM_STYLES.find((s) => s.id === style)!;
  const shapeNow = SHAPES.find((s) => s.id === shape)!;
  // The voice that will read the film: the pick, else the default route's profile. A profile in the other language reads badly.
  const voiceName = voice || voices.defaultName;
  const voiceProfile = voices.profiles.find((p) => p.name === voiceName);
  const voiceMisfit = voiceProfile && !voiceFits(voiceProfile.language, lang === "ta" ? "ta" : "en") ? voiceProfile : null;
  const showVoice = voices.defaultName !== null;
  const alsoProfile = voices.profiles.find((p) => p.name === (alsoVoice || voices.defaultName));
  const alsoMisfit = alsoProfile && !voiceFits(alsoProfile.language, otherLang) ? alsoProfile : null;

  return (
    <form ref={formRef} onSubmit={submit} className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start">
      <input type="hidden" name="requestId" value={requestId} />
      {Object.entries(from).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}

      <div className="flex min-w-0 flex-col gap-3">
        <Section title="1 · Topic & script shape">
          <div className="flex flex-col gap-2">
            <div role="radiogroup" aria-label="Script type" className="flex flex-wrap gap-2">
              {SHAPES.filter((s) => !series || (lock ? s.id === (lock.shape ?? "explain") : series.genre ? s.id === "tale" : s.id !== "tale" && s.id !== "algorithm")).map((s) => (
                <Choice key={s.id} name="shape" value={s.id} checked={shape === s.id} onChange={() => { setShape(s.id); if (s.id === "tale" && !longLook(style)) setStyle(null); }} className="items-center px-3.5 py-1.5 font-medium peer-checked:bg-text peer-checked:text-page">
                  {s.title}
                </Choice>
              ))}
            </div>
            <p className="m-0 text-small text-muted">{shapeNow.line} <span className="text-faint">· {shapeNow.best}</span></p>
            {shape === "explain" || shape === "ladder" ? (
              <label className="flex min-h-11 items-center gap-2 text-body sm:min-h-8">
                <input type="checkbox" name="tease" value="1" data-testid="film-tease" checked={tease} onChange={(e) => setTease(e.target.checked)} className={cn("size-5 shrink-0 accent-[var(--text)]", focusRing)} />
                Series: end by teasing the next part
              </label>
            ) : null}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="film-topic">Topic</Label>
            <Input id="film-topic" name="topic" value={topic} onChange={(e) => { setTopic(e.target.value); clearHooks(); }} required maxLength={TOPIC_MAX} autoComplete="off" placeholder="What is this video about? Any topic, story, tutorial, or note..." />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="film-notes">Notes for the director (optional)</Label>
            <textarea id="film-notes" name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={1} maxLength={NOTES_MAX} placeholder="Tone, pacing, key points, or target audience..." className={cn(areaClass, "min-h-10 resize-y")} />
          </div>
          {shape === "tale" ? (
            <div className="flex flex-col gap-2">
              <span id="film-genre-label" className="text-small font-medium">Genre</span>
              <div role="radiogroup" aria-labelledby="film-genre-label" className="flex flex-wrap gap-2">
                {GENRES.filter((g) => !series?.genre || g.id === series.genre).map((g) => <Choice key={g.id} name="genre" value={g.id} checked={genre === g.id} onChange={() => setGenre(g.id)} className="items-center rounded-full px-4">{g.label}</Choice>)}
              </div>
            </div>
          ) : null}
          {shape === "story" ? (
            <div className="flex flex-col gap-4 border-t border-rule pt-4">
              <div className="flex flex-col gap-2">
                <span id="film-theme-label" className="text-small font-medium">Story theme <span className="font-normal text-muted">(the moral the story is built around)</span></span>
                <div role="radiogroup" aria-labelledby="film-theme-label" className="flex flex-wrap gap-2">
                  {STORY_THEMES.map((t) => <Choice key={t.id} name="theme" value={t.id} checked={theme === t.id} onChange={() => { setTheme(t.id); clearIdeas(); }} className="items-center rounded-full px-4">{t.label}</Choice>)}
                </div>
              </div>
              <div data-testid="film-story-ideas" className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-small font-medium">Story ideas</span>
                  <Button type="button" variant="secondary" loading={askingIdeas} onClick={() => void suggestIdeas()}>Suggest story ideas</Button>
                  <span className="text-small text-muted">One short model call, a few cents at most. Optional.</span>
                </div>
                <StatusLine tone="error">{ideaNote}</StatusLine>
                {ideas.length > 0 ? (
                  <div role="radiogroup" aria-label="Story ideas" className="flex min-w-0 flex-col gap-2">
                    {ideas.map((i) => (
                      <Choice key={i.title} name="storyIdea" value={i.title} checked={ideaTitle === i.title} onChange={() => pickIdea(i)} className="items-start justify-between gap-3 p-3 text-left">
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          <span className="block text-body font-medium">{i.title}</span>
                          <span className="block text-small text-muted">{i.line}</span>
                        </span>
                        <span className="shrink-0 rounded-full bg-pill-neutral-bg px-2 text-small font-medium text-pill-neutral-ink">{i.source === "fable" ? "Public-domain fable" : "Original"}</span>
                      </Choice>
                    ))}
                  </div>
                ) : null}
                <p className="m-0 text-small text-muted">Picking one fills the topic and the notes. Fables are retold in our own words. Stories get no spoken-hook score: they open with the character and the problem.</p>
              </div>
              <p data-testid="film-story-note" className="m-0 max-w-prose rounded-control bg-raised p-3 text-small text-muted">
                A short story with one character and a moral. The app leaves the made-for-kids setting at &quot;not for kids&quot;. YouTube asks you to answer it honestly for children&apos;s content (it turns off comments and personalised ads), so check it before you publish.
              </p>
            </div>
          ) : null}
          {shape === "ladder" ? (
            <div className="flex flex-col gap-4 border-t border-rule pt-4">
              <div className="flex flex-col gap-2">
                <span id="film-niche-label" className="text-small font-medium">Topic area</span>
                <div role="radiogroup" aria-labelledby="film-niche-label" className="flex flex-wrap gap-2">
                  {NICHES.map((n) => <Choice key={n.id} name="niche" value={n.id} checked={niche === n.id} onChange={() => setNiche(n.id)} className="items-center rounded-full px-4">{n.label}</Choice>)}
                </div>
              </div>
              <div data-testid="film-hooks" className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-small font-medium">Opening hook</span>
                  <Button type="button" variant="secondary" loading={asking} onClick={() => void suggest()}>Suggest hooks</Button>
                  <span className="text-small text-muted">One short model call, a few cents at most. Optional: you can start without a hook.</span>
                </div>
                <StatusLine tone="error">{hookNote}</StatusLine>
                {hooks.length > 0 ? (
                  <div role="radiogroup" aria-label="Suggested hooks" className="flex min-w-0 flex-col gap-2">
                    {hooks.map((h) => (
                      <Choice key={h.text} name="hookChoice" value={h.text} checked={hookText === h.text} onChange={() => pick(h)} className="flex-col items-start justify-between gap-2 p-3 text-left sm:flex-row sm:gap-3">
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          <span className="block text-body">{h.text}</span>
                          {h.seen[0] ? <span className="block text-small text-muted">First picture: {h.seen[0]}</span> : null}
                        </span>
                        <span className={cn("shrink-0 rounded-full px-2 text-small font-medium", h.kind === "calm" ? "bg-pill-warning-bg text-pill-warning-ink" : "bg-pill-info-bg text-pill-info-ink")}>{HOOK_KINDS[h.kind]}</span>
                      </Choice>
                    ))}
                  </div>
                ) : null}
                {hooks.length > 0 || hookText ? (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="film-hook">Opening line (you can edit it)</Label>
                    <Input id="film-hook" name="hookText" value={hookText} onChange={(e) => { setHookText(e.target.value); setHookEn(lang === "en" ? e.target.value : ""); setHookSeen([]); if (hookFormula === IDEA_HOOK) setHookFormula("other"); }} maxLength={200} autoComplete="off" />
                    {hookFormula === IDEA_HOOK ? <p data-testid="film-hook-idea" className="m-0 text-small text-muted">This line came with the idea. The writer may reword it so the first thing going wrong comes first. Edit it to keep your own words.</p> : null}
                    {hookSeen.length ? (
                      <div data-testid="film-hook-seen" className="flex flex-col gap-1 rounded-control bg-raised p-3">
                        <p className="m-0 text-small font-medium">Pictures for the first {SEEN_AT.at(-1)} seconds</p>
                        <ol className="m-0 flex list-none flex-col gap-1 p-0 text-small">
                          {hookSeen.map((s, i) => <li key={i} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-2"><span className="tabular-nums text-muted">{SEEN_AT[i]} s</span><span className="[overflow-wrap:anywhere]">{s}</span></li>)}
                        </ol>
                        <p className="m-0 text-small text-muted">If you change the line, these pictures are dropped and the app plans new ones.</p>
                        {hookSeen.map((s, i) => <input key={i} type="hidden" name="hookSeen" value={s} />)}
                      </div>
                    ) : null}
                    <input type="hidden" name="hookTextEn" value={hookEn} />
                    <input type="hidden" name="hookFormula" value={hookFormula || "other"} />
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </Section>

        {shape === "algorithm" ? (
          // The app draws an algorithm film itself: there is no look to choose.
          <Section title="2 · Look">
            <p data-testid="film-app-drawn" className="m-0 text-body text-muted">Simple 2D, drawn by the app from the real steps of the code. Stops for you at the script and at test pictures.</p>
            <input type="hidden" name="style" value={style} />
          </Section>
        ) : (
          <Section title="2 · Look" hint={shape === "explain" ? undefined : "Matching looks appear first."}>
            <div className="flex flex-wrap items-center gap-3">
              <Label htmlFor="film-look-search" className="shrink-0">Search looks</Label>
              <div className="min-w-[12rem] flex-1">
                <Input id="film-look-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Try cartoon, sketch, picture book or 3D" autoComplete="off" />
              </div>
              <span className="shrink-0 text-small tabular-nums text-muted" aria-live="polite">{search.trim() ? `${shown} of ${offered} looks` : `${offered} looks`}</span>
            </div>
            {shown === 0 ? <p data-testid="film-look-empty" className="m-0 rounded-control border border-dashed border-control p-4 text-body text-muted">No look matches that search. Try a shorter word, such as &quot;sketch&quot; or &quot;cartoon&quot;.</p> : null}
            <div role="radiogroup" aria-label="Look" aria-describedby={styleNote ? "film-style-note" : undefined} tabIndex={0} className={cn("grid max-h-32 grid-cols-[repeat(auto-fill,minmax(7.2rem,1fr))] content-start gap-2 overflow-y-auto rounded-control border border-border bg-page p-2", focusRing)}>
              {ordered.map((s) => (
                <Choice key={s.id} name="style" value={s.id} checked={style === s.id} onChange={() => { setStyle(s.id); if (isOpen3d(s.id)) setCheckPictures(true); if (isAnimiStyle(s.id)) { setLang("en"); setVoice(null); setAlsoVoice(null); } }} disabled={isBlender(s.id) && threeDProblem !== null} hidden={!matchesLook(s, search)} className="flex-col overflow-hidden">
                  <Image unoptimized src={stylePoster(s.id)} alt="" width={480} height={270} sizes="10rem" className="block aspect-video w-full bg-raised object-cover" />
                  <span className="flex flex-col gap-0.5 p-1.5">
                    <span className="truncate text-small font-semibold">{s.label}{isBlender(s.id) && threeDProblem !== null ? " (off)" : ""}</span>
                    {shape !== "explain" && s.suits ? <span className="self-start rounded-full bg-pill-info-bg px-1.5 text-[11px] font-medium text-pill-info-ink">Suits type</span> : <span className="truncate text-[11px] text-muted">{s.note}</span>}
                  </span>
                </Choice>
              ))}
            </div>
            {homeLook && !lock && style !== homeLook.id ? (
              <p role="status" data-testid="film-look-differs" className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control bg-pill-warning-bg px-3 py-2 text-small text-pill-warning-ink">
                <span className="min-w-0 flex-1">This channel&apos;s films use {homeLook.label}. Another look makes the channel harder to recognise.</span>
                <Button type="button" variant="secondary" onClick={() => setStyle(null)}>Use {homeLook.label}</Button>
              </p>
            ) : null}
            {shape !== "explain" && !suitsShape(style, shape) ? <p data-testid="film-style-fit" className="m-0 text-small text-muted">This look is not built for this script type. It still works, but may look odd; the ones marked &quot;suits this script type&quot; are safer.</p> : null}
            {threeDProblem !== null && isBlender(style) ? <p id="film-style-note" data-testid="film-3d-problem" className="m-0 text-small text-muted [overflow-wrap:anywhere]">{threeDProblem}</p> : null}
            {isBlender(style) && threeDProblem === null ? <p id="film-style-note" data-testid="film-3d-note" className="m-0 text-small text-muted">Stops for you at the plan and at test pictures. Rendering takes about 45 to 80 minutes on this Mac.</p> : null}
            {flat ? <p id="film-style-note" data-testid="film-2d-note" className="m-0 text-small text-muted">Stops for you twice before the film is made: at the script with its storyboard, then at one picture per shot.</p> : null}
            {isOpen3d(style) ? (
              <div className="flex flex-col gap-2">
                <label className="flex min-h-11 items-center gap-2 text-body sm:min-h-8">
                  <input type="checkbox" name="checkPictures" checked={checkPictures} onChange={(e) => setCheckPictures(e.target.checked)} className={cn("size-5 shrink-0 accent-[var(--text)]", focusRing)} />
                  Show me test pictures first
                </label>
                <p id="film-style-note" data-testid="film-3d-note" className="m-0 text-small text-muted">The AI builds the scene itself. It can use the internet from a sealed box on this computer, which needs Docker. Slower, and results differ from film to film.</p>
              </div>
            ) : null}
            {isCartoonWorld(style) ? (
              <div className="flex flex-col gap-2">
                <label className="flex min-h-11 items-center gap-2 text-body sm:min-h-8">
                  <input type="checkbox" name="checkPictures" checked={checkPictures} onChange={(e) => setCheckPictures(e.target.checked)} className={cn("size-5 shrink-0 accent-[var(--text)]", focusRing)} />
                  Show me test pictures first
                </label>
                <p id="film-style-note" data-testid="film-3d-note" className="m-0 text-small text-muted">Drawn in the browser on this computer, which needs a graphics chip. {checkPictures ? "Stops for you at the plan and at test pictures." : "Stops for you at the plan."}</p>
              </div>
            ) : null}
            {stopMotion ? (
              <div className="flex flex-col gap-2" data-testid="film-picture-budget">
                <label htmlFor="film-picture-budget" className="text-small font-medium">Most to spend on pictures (₹)</label>
                <input id="film-picture-budget" name="pictureBudgetInr" type="number" inputMode="numeric" required min={PICTURE_BUDGET_INR.min} max={PICTURE_BUDGET_INR.max} step={50} value={pictureBudget} onChange={(e) => setPictureBudget(Number(e.target.value))} className={cn("min-h-11 w-40 rounded-control border border-control bg-surface px-3 text-body sm:min-h-8", focusRing)} aria-describedby="film-picture-note" />
                <p id="film-picture-note" className="m-0 max-w-prose text-small text-muted">This look draws every puppet and set as a picture with OpenAI&apos;s image model, paid from your OpenAI key (not your Claude subscription). A film needs about 20 to 26 pictures; each is counted at up to $0.25. The film stops making pictures when the next one would pass this amount, so it never spends more. English narration only.</p>
              </div>
            ) : null}
          </Section>
        )}

        <Section title="3 · Format, length & voice">
          <div className="flex flex-col gap-2">
            <span id="film-length-label" className="text-small font-medium">Length</span>
            <div role="radiogroup" aria-labelledby="film-length-label" className="flex flex-wrap gap-2">
              {lengths.map((l) => <Choice key={l.id} name="length" value={l.id} checked={lengthNow === l.id} onChange={() => setPickedLength(l.id)} className="items-center px-3">{l.label}</Choice>)}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span id="film-lang-label" className="text-small font-medium">Narration language</span>
            <div role="radiogroup" aria-labelledby="film-lang-label" className="flex flex-wrap gap-2">
              {FILM_LANGUAGES.filter((l) => !lock || l.id === lock.lang).map((l) => <Choice key={l.id} name="lang" value={l.id} checked={lang === l.id} disabled={stopMotion && l.id !== "en"} onChange={() => { setLang(l.id); setAlsoChannel(null); setVoice(null); setAlsoVoice(null); clearHooks(); clearIdeas(); }} className="items-center px-3">{l.label}</Choice>)}
            </div>
            {versionOk(style) ? (
              <div className="flex flex-col gap-2">
                <label className="flex min-h-11 items-center gap-2 text-body sm:min-h-8">
                  <input type="checkbox" data-testid="film-also" checked={alsoOn} onChange={(e) => setAlsoOn(e.target.checked)} className={cn("size-5 shrink-0 accent-[var(--text)]", focusRing)} />
                  Also make it in {otherLabel}
                </label>
                {alsoOn ? (
                  <>
                    <Label htmlFor="film-also-channel">{otherLabel} channel</Label>
                    <select id="film-also-channel" value={alsoChannelNow} onChange={(e) => setAlsoChannel(e.target.value)} className={selectClass}>
                      {alsoChannels.map((c) => <option key={c.channelId} value={c.channelId}>{c.title || c.channelId}</option>)}
                      <option value="">No channel yet (make the film, upload later)</option>
                    </select>
                    {alsoChannels.length === 0 ? <p data-testid="film-also-nochannel" className="m-0 text-small text-muted">No {otherLabel} channel is connected. Set a channel&apos;s language in Settings, Channels.</p> : null}
                    {showVoice ? (
                      <>
                        <Label htmlFor="film-also-voice">{otherLabel} voice</Label>
                        <select id="film-also-voice" value={alsoVoice} onChange={(e) => setAlsoVoice(e.target.value)} disabled={voices.profiles.length === 0} className={selectClass}>
                          <option value="">{voices.defaultName ? `Default voice (${voices.defaultName})` : "Default voice"}</option>
                          {voices.profiles.map((p) => <option key={p.name} value={p.name}>{p.name} · {p.language}</option>)}
                        </select>
                        {alsoMisfit ? <p data-testid="film-also-voice-fit" className="m-0 text-small text-pill-warning-ink">{alsoMisfit.name} is a {alsoMisfit.language} voice. {otherLabel} narration may come out wrong.</p> : null}
                      </>
                    ) : null}
                    <p data-testid="film-also-note" className="m-0 text-small text-muted">Made from this film&apos;s pictures and plan when you approve this film. You approve its {otherLabel} script before anything is voiced. Up to ₹{limitInr}.</p>
                  </>
                ) : null}
              </div>
            ) : <p data-testid="film-also-unavailable" className="m-0 text-small text-muted">Another-language version is only for Cutaway 3D films for now.</p>}
            <input type="hidden" name="also" value={alsoNow ? JSON.stringify([{ lang: otherLang, channelId: alsoChannelNow || null, ...(alsoVoice && { voice: alsoVoice }) }]) : ""} />
          </div>

          <div className="flex flex-wrap gap-3">
            {showVoice ? (
              <div className="flex min-w-[12.5rem] flex-1 flex-col gap-2">
                <Label htmlFor="film-voice">Narration voice</Label>
                <select id="film-voice" name="voice" value={voice} onChange={(e) => setVoice(e.target.value)} disabled={voices.profiles.length === 0} className={selectClass}>
                  <option value="">{voices.defaultName ? `Default voice (${voices.defaultName})` : "Default voice"}</option>
                  {voices.profiles.map((p) => <option key={p.name} value={p.name}>{p.name} · {p.language}</option>)}
                </select>
                {voices.note ? <p data-testid="film-voice-note" className="m-0 text-small text-muted">{voices.note}</p> : null}
                {voiceMisfit ? <p data-testid="film-voice-fit" className="m-0 text-small text-pill-warning-ink">{voiceMisfit.name} is a {voiceMisfit.language} voice. {lang === "ta" ? "Tamil" : "English"} narration may come out wrong; a profile marked Auto is safer.</p> : null}
              </div>
            ) : null}
            <div className="flex min-w-[12.5rem] flex-1 flex-col gap-2">
              <Label htmlFor="film-orient">Video type</Label>
              <select id="film-orient" value={orientNow} onChange={(e) => setOrient(e.target.value as "tall" | "wide")} className={selectClass}>
                <option value="tall">Short (tall)</option>
                <option value="wide" disabled={three || !!series}>Long video (wide)</option>
              </select>
            </div>
            <div className="flex min-w-[7rem] flex-col gap-2">
              <Label htmlFor="film-quality">Quality</Label>
              <select id="film-quality" value={quality} onChange={(e) => setQuality(e.target.value as "1080" | "720")} className={selectClass}>
                <option value="1080" disabled={!!lock && quality !== "1080"}>1080p</option>
                <option value="720" disabled={!!lock && quality !== "720"}>720p</option>
              </select>
            </div>
            <input type="hidden" name="size" value={sizeNow} />
          </div>
        </Section>
      </div>

      <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-16">
        <section className="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface p-pad">
          <h2 className="m-0 text-section font-semibold">Run summary</h2>
          <figure hidden={shape === "algorithm"} className={cn("m-0 flex-col gap-1", shape === "algorithm" ? "hidden" : "flex")}>
            <Image unoptimized src={stylePoster(current.id)} alt="Sample frame of the chosen look" width={480} height={270} sizes="(min-width: 1024px) 24rem, 100vw" className="block aspect-video w-full rounded-control border border-border bg-surface object-cover" />
            <figcaption className="text-small text-muted">{current.label}</figcaption>
          </figure>
          <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-body">
            <dt className="text-muted">Script</dt><dd className="m-0 text-right">{shapeNow.title}{shape === "ladder" ? `, ${NICHES.find((n) => n.id === niche)!.label.toLowerCase()}` : ""}</dd>
            <dt className="text-muted">Look</dt><dd className="m-0 text-right">{shape === "algorithm" ? "Simple 2D" : current.label}</dd>
            <dt className="text-muted">Length</dt><dd className="m-0 text-right">{lengths.find((l) => l.id === lengthNow)!.label}</dd>
            <dt className="text-muted">Narration</dt><dd className="m-0 text-right">{FILM_LANGUAGES.find((l) => l.id === lang)?.label}</dd>
            {alsoNow ? <><dt className="text-muted">Also in</dt><dd className="m-0 text-right">{otherLabel}, after approval</dd></> : null}
            {showVoice ? <><dt className="text-muted">Voice</dt><dd className="m-0 text-right">{voiceName ?? "Default"}</dd></> : null}
            <dt className="text-muted">Shape</dt><dd className="m-0 text-right">{FILM_SIZES.find((s) => s.id === sizeNow)!.label}</dd>
          </dl>

          <details className="border-t border-rule pt-3">
            <summary className="cursor-pointer text-small font-medium">More settings</summary>
            <div className="flex flex-col gap-3 pt-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="film-pace">Voice pace</Label>
                <select id="film-pace" name="pace" defaultValue={lock?.slowerPct ?? ""} className={selectClass}>
                  {!lock?.slowerPct ? <option value="">Normal</option> : null}
                  {FILM_PACES.filter((p) => !lock || p === lock.slowerPct).map((p) => <option key={p} value={p}>{p}% slower</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="film-channel">Channel (optional)</Label>
                <select id="film-channel" name="channel" value={channelId} onChange={(e) => setChannelId(e.target.value)} className={selectClass}>
                  <option value="">Choose later</option>
                  {channels.map((c) => <option key={c.channelId} value={c.channelId}>{c.title || c.channelId}</option>)}
                </select>
              </div>
              {style === "cutaway-3d" ? (
                <label className="flex cursor-pointer items-center gap-2 text-small">
                  <input type="checkbox" name="hideCaptions" value="1" className="h-4 w-4 accent-accent" />
                  <span>Hide spoken captions (labels &amp; gauges only)</span>
                </label>
              ) : null}
            </div>
          </details>

          <div className="flex flex-col gap-3 border-t border-rule pt-4">
            {lock ? <p data-testid="film-series-lock" className="m-0 text-small text-muted">Series keeps Part 1&apos;s look, language, voice and shape.</p> : null}
            <p className="m-0 rounded-control border border-border bg-ground px-3 py-1.5 text-small text-muted">
              Draft &amp; script → {(checkPictures && three) || flat || isBlender(style) ? "Frame check → " : ""}Render &amp; publish
            </p>
            {overCost ? <p role="status" data-testid="film-cost-warning" className="m-0 rounded-control bg-pill-warning-bg px-3 py-2 text-small text-pill-warning-ink">{overCost}</p> : null}
            <Button type="submit" loading={pending} className="w-full">Start film</Button>
            <StatusLine tone="error">{state.error}</StatusLine>
            <p data-testid="film-cost" className="m-0 text-small text-muted">
              Stops for plan approval before rendering · cap ~₹{limitInr}
            </p>
          </div>
        </section>
      </aside>
    </form>
  );
}
