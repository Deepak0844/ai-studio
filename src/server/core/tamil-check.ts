// Did the voice say the whole Tamil line? Pure: no IO. Speech-to-text writes the same spoken word many ways (கட்டுனது, கட்டினது;
// server, சர்வர்), so spellings are never compared: both sides are cut down to their rough consonants, which stay the same.
// It finds words that were skipped, added or swapped. It cannot hear a wrong accent (பாட்டில் for bottle).

const TAMIL: Record<string, string> = Object.fromEntries(
  Object.entries({ k: "க", n: "ஙஞணநன", s: "சஜஸஷஶ", t: "டத", p: "ப", m: "ம", l: "ரறலளழ", v: "வ" }).flatMap(([key, letters]) => [...letters].map((c) => [c, key])),
);
const LATIN: Record<string, string> = { b: "p", c: "k", d: "t", f: "p", g: "k", j: "s", k: "k", l: "l", m: "m", n: "n", p: "p", q: "k", r: "l", s: "s", t: "t", v: "v", w: "v", x: "ks", z: "s" };

/** The rough consonants of a word in Tamil or English letters: "server" and "சர்வர்" are both "slvl". */
export function soundKey(text: string): string {
  const plain = text.normalize("NFC").toLowerCase().replace(/ch|sh/g, "s").replace(/ph/g, "p").replace(/th/g, "t").replace(/c(?=[eiy])/g, "s");
  return [...plain].map((c) => TAMIL[c] ?? LATIN[c] ?? "").join("").replace(/(.)\1+/g, "$1");
}

/** This many rough consonants in a row (about two words) missing or added is a skipped or extra piece, not a mishearing. */
const RUN = 3;
/** Above this share of the line being different, it is not the line. Real good takes stay under 0.3. */
const MOST_DIFFERENT = 0.3;

/** Why the heard words are not this Tamil line, or null. `expected`: any of the forms may match. */
export function tamilWordProblem(expected: readonly string[], heard: string): string | null {
  if (!/[\p{L}\p{N}]/u.test(heard)) return "no words were heard";
  if (expected.some((text) => fits(text, heard))) return null;
  return `wrong words, heard: "${heard.length > 120 ? `${heard.slice(0, 120)}…` : heard}"`;
}

function fits(text: string, heard: string): boolean {
  const { share, run } = difference(text, heard);
  // A number is heard as digits (ஆயிரம் as 1000), so its word looks skipped: only the whole line is judged then.
  return share <= MOST_DIFFERENT && (run < RUN || /\d/.test(heard + text));
}

/** The share of the line that differs, and the longest piece in a row that is only on one side. */
export function difference(text: string, heard: string): { share: number; run: number } {
  const a = soundKey(text), b = soundKey(heard);
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i]![j] = Math.min(d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1), d[i - 1]![j]! + 1, d[i]![j - 1]! + 1);
  let i = a.length, j = b.length, run = 0, longest = 0, side = "";
  while (i > 0 || j > 0) {
    // One side only comes first where the costs tie, so a skipped piece stays in one run.
    const step = i > 0 && d[i]![j] === d[i - 1]![j]! + 1 ? "text" : j > 0 && d[i]![j] === d[i]![j - 1]! + 1 ? "heard" : "";
    run = step && step === side ? run + 1 : step ? 1 : 0;
    side = step;
    longest = Math.max(longest, run);
    if (step !== "heard") i--;
    if (step !== "text") j--;
  }
  return { share: d[a.length]![b.length]! / Math.max(a.length, b.length, 1), run: longest };
}
