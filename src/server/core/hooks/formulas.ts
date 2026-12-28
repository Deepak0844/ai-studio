import { speakingRate, type Lang } from "@/server/core/lang";
import hooks from "./hooks.json";

// The hook formulas of github.com/Jakeschincariol/youtube-agent-skill (MIT, (c) 2026 Jake Schincariol). Its word score is gone:
// on 25 real openings the big hits and the flops scored the same (median 42 and 39), and a line of nonsense scored 63.

export interface HookFormula { id: string; name: string; shape: string; example: string; fails_when: string; match: string[] }
export const FORMULAS: readonly HookFormula[] = hooks.hooks;

/** The longest spoken hook, in words: about 8 seconds at the language's speaking rate. */
export const hookMaxWords = (lang: Lang, seconds = 8): number => Math.round(speakingRate(lang) * seconds);
