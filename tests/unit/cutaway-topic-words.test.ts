import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { animateDrafts, animateTask, draftedTask, objectFix, objectTask, stillsNote, stillsTask, storyboardFix, storyboardTask } from "@/server/mango/prompts";
import { placeChoices, SHOT_RULES, type PlaceChoice } from "@/server/mango/storyboard";
import { keptLookPrompt, LADDER_CHECK, LOOK_FAULTS, motionRedraw, reviewPrompt, SEEN_FAULTS, stillsRedraw, stillsReviewPrompt, storyboardReviewPrompt } from "@/server/mango/review";
import { cutawayHere, type CutawayStep } from "@/server/mango/cutaway-prompts";

// The universal Cutaway work: a film on any how-it-works topic comes out right without the topic written into the AI's
// texts. These guards keep one-topic sentences out of the prompts, checks, guide and kit.

// The test topics of the universal Cutaway work: films about them must come out right without being written in.
const TEST_TOPIC = ["elevator", "lift shaft", "lift car", "counterweight", "tooth", "enamel", "dentin", "dentine", "wall switch", "wall-switch", "light switch", "switch on the wall", "switchboard", "light bulb", "bulb", "filament", "heart", "ventricle", "atrium", "artery", "arteries", "blood", "UPI", "vaccine", "vaccination", "antibody", "antibodies", "antigen", "immune", "raindrop", "rainfall", "rain cloud", "water vapour", "water vapor", "monsoon", "pressure cooker", "pressure-cooker", "cooker", "whistle", "payment", "pumps", "germ", "virus", "pathogen", "syringe", "lymph node", "B cell", "T cell", "white blood cell"]; // not "heartbeat": the sound library's heartbeat(v) is a real call the prompts list
// Words only one-topic sentences of past films used; a general rule never needs them.
const PAST_TOPIC = ["car", "firewall", "footwell", "caliper", "condenser", "evaporator", "fridge", "steering"];

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (list: readonly string[]) => new RegExp(`\\b(${list.map(escapeRegExp).join("|")})\\b`, "i");
const TEST = words(TEST_TOPIC);
const PAST = words(PAST_TOPIC);

const KIT = "engine-kit/anything-3d";
const index = JSON.parse(readFileSync(`${KIT}/starter-cutaway/places/index.json`, "utf8"));
const spec = { name: "thing", what: "a thing", size: [0.2, 0.2, 0.2] as [number, number, number], parts: [{ name: "body", on: "ground", shape: "rounded box" }], moves: [] };

/** Each text the Cutaway AI reads, by name. */
function aiTexts(places: PlaceChoice[]): Record<string, string> {
  const steps: CutawayStep[] = ["board", "object", "look", "build", "fix", "change"];
  return {
    storyboardTask: storyboardTask([], places),
    ladderStoryboardTask: storyboardTask([], places, [], true),
    storyboardFix: storyboardFix([]),
    objectTask: objectTask(spec),
    objectFix: objectFix(spec, []),
    stillsTask: stillsTask([{ id: "s01", seconds: 3, maxChars: 20 }]),
    "stillsTask at scale": stillsTask([{ id: "s01", seconds: 3, maxChars: 20 }], [], { objects: { thing: 1e5 }, places: { home: 1 }, shots: { s01: 1e5 }, real: { thing: 1e-5 } }),
    stillsNote: stillsNote([{ id: "s01", maxChars: 20 }]),
    animateTask: animateTask(),
    animateDrafts: animateDrafts(),
    draftedTask: draftedTask([{ id: "s01", maxChars: 20 }], { faults: ["SHOT s01: x"], todo: ["s01: y"] }),
    SHOT_RULES,
    SEEN_FAULTS,
    LOOK_FAULTS,
    storyboardReviewPrompt,
    LADDER_CHECK,
    stillsReviewPrompt,
    stillsRedraw: stillsRedraw([]),
    motionRedraw: motionRedraw([]),
    keptLookPrompt: keptLookPrompt("a thing"),
    reviewPrompt: reviewPrompt("a thing", "cutaway-3d"),
    ...Object.fromEntries(steps.map((s) => [`cutawayHere(${s})`, cutawayHere(s)])),
    "GUIDE-cutaway.md": readFileSync(`${KIT}/GUIDE-cutaway.md`, "utf8"),
  };
}

/** The leading comment lines of the kit's files, which the AI reads first, and the whole places index. */
function kitTexts(): Record<string, string> {
  const head = (file: string) => {
    const lines = readFileSync(file, "utf8").split("\n");
    const end = lines.findIndex((l) => !l.startsWith("//"));
    return lines.slice(0, end < 0 ? lines.length : end).join("\n");
  };
  const files = [
    ...readdirSync(`${KIT}/starter-cutaway`).filter((f) => f.endsWith(".js")).map((f) => `${KIT}/starter-cutaway/${f}`),
    `${KIT}/starter-free/hero.js`,
    `${KIT}/starter-free/limb.js`,
  ];
  return {
    ...Object.fromEntries(files.map((f) => [path.relative(KIT, f), head(f)])),
    "starter-cutaway/places/index.json": readFileSync(`${KIT}/starter-cutaway/places/index.json`, "utf8"),
  };
}

describe("the text the Cutaway AI reads names no test topic", () => {
  it.each(Object.entries({ ...aiTexts(placeChoices(index)), ...kitTexts() }))("%s", (_, text) => {
    expect(text.match(TEST)?.[0]).toBeUndefined();
  });
});

// A place's own data, and the kit's API comments, may name their own parts.
describe("the Cutaway prompts and checks hold no one-topic sentence", () => {
  it.each(Object.entries(aiTexts([])))("%s", (_, text) => {
    expect(text.match(PAST)?.[0]).toBeUndefined();
  });
});
