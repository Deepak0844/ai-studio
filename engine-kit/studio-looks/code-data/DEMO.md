# Code & Data — our demo

One example among many. Don't reuse its story, arc, shots, props or timings.

Demo: *Binary search* (32.8 s, tall and wide). Source in [`demo/`](demo/): `main.js` is the film, and `code.js`, `draw.js` and `cue.js` are the toolkit. `words.json` holds the demo voice's word times, as a film writes its own.

Finding one name in a sorted list of a million takes at most twenty tries, because each try throws away half of what is left.

## Shots

| # | Time | Shot | Move on its word |
|---|---|---|---|
| 1 | 0.3–6.4 | A phone book scrolls; 1,000,000 counts up; "How many tries?" | count on "million", question on "names" |
| 2 | 6.4–10.4 | The list, checked one by one, rows crossed out; the tries counter runs to a million | checks on "one", counter on "million" |
| 3 | 10.4–15.0 | The code types in beside the list; the first middle is picked; the left half leaves | pick on "middle", halving on "throws" |
| 4 | 15.0–22.2 | Three more steps from the trace: too high, too low, found (mint) | picks on "high", "low", verdicts on "left", "right" |
| 5 | 22.2–27.7 | A big number halves 20 times with 20 step dots; "20 steps" lands | halving from "halves", landing on "twenty" |
| 6 | 27.7–32.8 | A bar chart: 10, 20, 20 + 1, 30 steps for a thousand to a billion names; the one expert badge | bars from the line start, +1 on "one" |

The steps in shots 3 and 4 come from `trace(find, NAMES, "Kavin")`, the same search as the Python on screen. The code panel's notes are fixed, one per line; only the glow moves.
