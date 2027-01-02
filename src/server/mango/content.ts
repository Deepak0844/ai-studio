import { z } from "zod";
import type { Claim } from "@/server/core/script-contract";
import { type FlatBoard, parseFlatBoard } from "./flat-board";
import { parseStoryboard, type Storyboard } from "./storyboard";
import type { FilmLine } from "./voice";
import type { FactProof } from "./fact-proof";

// A film's plan in the studio's own shapes: the script the owner approves (with the treatment and facts beside it), its
// beats, and the claims of the facts screen. Pure: no IO.

const MAX_CLAIMS = 40;
const LABELS = ["sourced", "calculated", "typical"] as const;
const LINK = /https?:\/\/[^\s,;|<>"')\]]+/g;

export interface FactRow {
  claim: string;
  label: "sourced" | "calculated" | "typical";
  /** Only http and https addresses: these may be shown as links. */
  links: string[];
  /** The links column as written, when it holds no address: shown as plain text. */
  linkText: string;
  note: string;
}

/** The rows of FACTS.md, "- claim | label | links | note". A line that cannot be used is returned, never dropped. */
export function factRows(facts: string): { rows: FactRow[]; skipped: string[] } {
  const rows: FactRow[] = [];
  const skipped: string[] = [];
  for (const raw of facts.split("\n")) {
    const line = raw.trim();
    if (/^(\*\*|#+ *)?gaps\b/i.test(line)) break; // what could not be confirmed: not facts
    if (!line.startsWith("- ")) continue;
    const parts = line.slice(2).split("|").map((p) => p.trim());
    const [claim = "", label = "", links = "", ...rest] = parts;
    const kind = LABELS.find((l) => l === label.toLowerCase());
    if (parts.length < 3 || !claim || !kind || rows.length >= MAX_CLAIMS) {
      skipped.push(line);
      continue;
    }
    // A problem held back for a short script is not said in the film: no claim and no source.
    if (/^spare\s*:/i.test(rest[0] ?? "")) continue;
    const found: string[] = links.match(LINK) ?? [];
    rows.push({ claim, label: kind, links: found, linkText: found.length ? "" : links, note: rest.join(" | ") });
  }
  return { rows, skipped };
}

/**
 * The claims of the facts screen, from the same rows. The film's research has no exact words from a page, so a sourced
 * claim's "quote" says it is the film's own note.
 */
export function factClaims(facts: string): { claims: Claim[]; skipped: string[] } {
  const { rows, skipped } = factRows(facts);
  const claims = rows.map(({ claim: text, label, links, note }): Claim => {
    if (label === "sourced") return links[0] ? { text, kind: "sourced", source_url: links[0], quote: `Film's note (not copied from the page): ${note || "no note"}` } : { text, kind: "computed", method: "No link given." };
    if (label === "calculated") return { text, kind: "computed", method: note || "No sum given." };
    return { text, kind: "computed", method: `Typical figure; sources may differ.${links.length ? ` Links: ${links.join(", ")}.` : ""}${note ? ` ${note}` : ""}` };
  });
  return { claims, skipped };
}

/** The database takes no NUL character. */
const plain = (s: string) => s.replaceAll("\u0000", "");

/** The fact-check fixes of a stored plan; anything not whole is left out. */
export const factFixRows = (v: unknown): Array<{ wrong: string; show: string }> =>
  (Array.isArray(v) ? v : []).flatMap((f: unknown) => {
    const { wrong, show } = (typeof f === "object" && f !== null ? f : {}) as Record<string, unknown>;
    return typeof wrong === "string" && typeof show === "string" ? [{ wrong, show }] : [];
  });

/** What the check of a stored plan's fixed storyboard still found; anything not whole is left out. */
export const boardOpenRows = (v: unknown): Array<{ line: string; wrong: string; show: string }> =>
  (Array.isArray(v) ? v : []).flatMap((f: unknown) => {
    const { line, wrong, show } = (typeof f === "object" && f !== null ? f : {}) as Record<string, unknown>;
    return typeof line === "string" && typeof wrong === "string" && typeof show === "string" ? [{ line, wrong, show }] : [];
  });

/** The storyboard of a stored plan, Cutaway's or a 2D film's; null when there is none or it cannot be read. */
export const storedBoard = (v: unknown): Storyboard | FlatBoard | null => {
  const text = v ? JSON.stringify(v) : null;
  return parseStoryboard(text) ?? parseFlatBoard(text);
};

const countsSchema = z.object({ unit: z.string().min(1), race: z.boolean(), fast: z.number(), plain: z.number(), fastAvg: z.number(), plainAvg: z.number(), n: z.number() });
/** An algorithm film's real counts beside the average of its other tries: whether its data flatters the trick is the owner's to see. */
export type AlgoCounts = z.infer<typeof countsSchema>;
export const algoCounts = (v: unknown): AlgoCounts | null => countsSchema.safeParse(v).data ?? null;

/** The script content of a film. `revision` is the send-back it answers, so a new plan never has an old plan's hash. */
export function filmScript(topic: string, lines: FilmLine[], treatment: string, facts: string, revision: string | null, storyboard?: Storyboard | FlatBoard | null, factFixes?: Array<{ wrong: string; show: string }>, boardOpen?: Array<{ line: string; wrong: string; show: string }>, algo?: AlgoCounts | null, factProof?: FactProof[], lengthNote?: string) {
  const clean = lines.map((l) => ({ ...l, text: plain(l.text), ...(l.say !== undefined && { say: plain(l.say) }), ...(l.asr !== undefined && { asr: plain(l.asr) }), ...(l.headline !== undefined && { headline: plain(l.headline) }) }));
  const { claims, skipped } = factClaims(plain(facts));
  return {
    title: [...plain(topic)].slice(0, 100).join(""),
    narration: clean.map((l) => l.text).join(" "),
    beats: clean.map((l) => ({ id: l.id, text: l.text })),
    evidence: claims,
    lines: clean,
    treatment: plain(treatment),
    facts: plain(facts),
    ...(storyboard && { storyboard }),
    ...(factFixes?.length && { factFixes: factFixes.map((f) => ({ wrong: plain(f.wrong), show: plain(f.show) })) }),
    ...(boardOpen?.length && { boardOpen: boardOpen.map((f) => ({ line: plain(f.line), wrong: plain(f.wrong), show: plain(f.show) })) }),
    ...(algo && { algo: { ...algo, unit: plain(algo.unit) } }),
    ...(factProof?.length && { factProof: factProof.map((f) => ({ ...f, claim: plain(f.claim), ...(f.quote !== undefined && { quote: plain(f.quote) }) })) }),
    ...(lengthNote && { lengthNote: plain(lengthNote) }),
    skippedFacts: skipped,
    revision,
  };
}
