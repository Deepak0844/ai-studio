import type { FilmText } from "./blender-jobs";
import type { FilmLine } from "./voice";

// The reading-time rule of the web page films (engine-kit/mango/core/render/readcheck.mjs), for a 3D film's TEXTS:
// a text stays at least max(1.5, cjk/4.5 + other/15 + 1.5) seconds. Pure: no IO.

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

export function readProblems(texts: readonly FilmText[], dur: number): string[] {
  return texts.flatMap((x) => {
    let cjk = 0;
    let other = 0;
    for (const ch of x.text) {
      if (/\s/.test(ch)) continue;
      if (CJK.test(ch)) cjk++;
      else other++;
    }
    const need = Math.max(1.5, cjk / 4.5 + other / 15 + 1.5);
    const got = Math.min(x.t1, dur) - x.t0;
    return got >= need - 1e-6 ? [] : [`BAD ${x.id} at ${x.t0.toFixed(2)}s  need ${need.toFixed(2)}s  got ${got.toFixed(2)}s  ${JSON.stringify(x.text.slice(0, 24))}`];
  });
}

/**
 * A narration caption (its id is the line's id) is heard as it shows, so the voice sets its time, not the reading rule.
 * The rule would hold a Tamil line longer than it takes to say. Kept: a caption never fully in frame, or held under the
 * directing guide's 1.8 seconds.
 */
export function notSpoken(bad: readonly string[], lines: readonly FilmLine[] | undefined): string[] {
  const ids = new Set(lines?.map((l) => l.id));
  return bad.filter((b) => !(ids.has(b.split(/\s+/)[1] ?? "") && Number(/ got ([\d.]+)s/.exec(b)?.[1]) >= 1.8));
}

/** The reading check's BAD lines as measured faults of the shots they are in (`begins`: when each shot starts). */
export function textFaults(bad: readonly string[], shots: ReadonlyArray<{ id: string }>, begins: readonly number[]): string[] {
  return bad.flatMap((b) => {
    const m = /^BAD \S+\s+at ([\d.]+)s\s+(.*?)\s*(".*")$/.exec(b);
    if (!m) return [];
    const i = begins.findLastIndex((t) => t <= Number(m[1]) + 0.05);
    const time = /need ([\d.]+)s\s+got ([\d.]+)s/.exec(m[2]!);
    return shots[i] ? [`SHOT ${shots[i].id}: the text ${m[3]} ${time ? `shows for ${time[2]} s and needs ${time[1]} s to be read: shorten it or take it out` : "is never fully inside the frame: move it in or take it out"}`] : [];
  });
}
