// When a spoken word starts, in film seconds. words is input/words.json ({ lineId: [{ word, startS, endS }] },
// times counted from the line's start); lineStartS is when that line starts in the film. Case and punctuation are
// ignored; nth picks a word said more than once. A word the voice never says throws, so the fault shows at once.
const bare = (w) => String(w).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function cue(words, lineId, lineStartS, word, nth = 1) {
  const want = bare(word);
  let seen = 0;
  for (const w of words[lineId] ?? []) {
    if (bare(w.word) === want && ++seen === nth) return lineStartS + w.startS;
  }
  throw new Error(`cue: "${word}" not in ${lineId}`);
}
