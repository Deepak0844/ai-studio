// The captions of the Realistic 3D and Cartoon Explainer looks, made by the app and written over before every drawing job:
// the spoken line, low in the frame, so the headline has the top and the subject has the middle.
// In your page: import { drawCaption } from "./app/captions.js"; and call drawCaption(t) in window.render(t).
const clean = new URLSearchParams(location.search).has("clean");
const config = await fetch("./app/captions-config.json").then((r) => (r.ok ? r.json() : null), () => null);
const hidden = clean || Boolean(config?.hidden);
const cues = hidden ? [] : await fetch("./cues.json").then((r) => (r.ok ? r.json() : []), () => []);
await document.fonts.ready;

const box = document.createElement("div");
box.style.cssText = "position:fixed;left:5%;right:5%;bottom:13%;text-align:center;pointer-events:none;z-index:10;";
const chip = document.createElement("span");
chip.style.cssText = "display:inline-block;background:rgba(10,8,6,.72);color:#fff;border-radius:1.7vmin;padding:.35em .7em;font:700 4.1vmin/1.3 system-ui,'Noto Sans Tamil',sans-serif;";
box.append(chip);
document.body.append(box);
if (typeof window.TEXTS !== "function") window.TEXTS = () => [];
window.APP_CAPTIONS = true; // tells readcheck the captions are the app's, so a page with no labels of its own passes
const FADE_IN = 0.35; // frame 0 carries no text box, so a loop joins cleanly

export function drawCaption(page) {
  // A film made again in another language: the app runs the page in its old time and gives the new voice's time here.
  const t = typeof window.APP_VOICE_T === "number" ? window.APP_VOICE_T : page;
  const hit = clean ? null : cues.find((c) => t >= c.t0 && t < c.t1);
  chip.textContent = hit ? hit.text : "";
  box.style.display = hit ? "block" : "none";
  box.style.opacity = hit ? String(Math.min(1, Math.max(0, t / FADE_IN))) : "0";
}
