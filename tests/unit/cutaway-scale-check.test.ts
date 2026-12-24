import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cueFaults, shownFaults, sizeStatus } from "../../engine-kit/anything-3d/starter-cutaway/scale-check.js";

const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe("an object shown at its real size", () => {
  it("passes within half to double its real size, at the shot's scale", () => {
    expect(shownFaults("s03", [{ name: "germ", shown: 1, real: 1e-5, scale: 1e5 }])).toEqual([]);
    expect(shownFaults("s03", [{ name: "germ", shown: 1.9, real: 1e-5, scale: 1e5 }])).toEqual([]);
  });
  it("names an object shown at the wrong scale", () => {
    expect(shownFaults("s03", [{ name: "germ", shown: 1e-5, real: 1e-5, scale: 1e5 }])).toEqual([
      "s03: germ is shown 0.1 nm across at this shot's scale (100000×), but it is 10 µm in life: show it with scale.toShot(group, its scale, the shot's scale)",
    ]);
    expect(shownFaults("s03", [{ name: "germ", shown: 2.1, real: 1e-5, scale: 1e5 }])).toHaveLength(1);
  });
});

describe("a size cue", () => {
  it("a cue is needed only past 1 mm and 100 m", () => {
    expect(cueFaults("s01", { real: 1e-3, cue: false, person: false })).toEqual([]);
    expect(cueFaults("s01", { real: 100, cue: false, person: false })).toEqual([]);
    expect(cueFaults("s01", { real: 9e-4, cue: false, person: false })).toEqual([
      "s01: the subject is 0.9 mm across in life, too small or too big to judge by eye: add a size cue (scale.sizeCue) beside it",
    ]);
    expect(cueFaults("s01", { real: 300, cue: false, person: false })).toHaveLength(1);
  });
  it("a cue or a person is enough", () => {
    expect(cueFaults("s01", { real: 1e-5, cue: true, person: false })).toEqual([]);
    expect(cueFaults("s01", { real: 300, cue: false, person: true })).toEqual([]);
  });
});

describe("the size check's status", () => {
  it("a shot with no named object is not size-checked", () => {
    expect(sizeStatus(0, 0)).toBe("skipped");
    expect(sizeStatus(0, 2)).toBe("clear");
    expect(sizeStatus(1, 2)).toBe("found");
  });
});

describe.skipIf(!THREE)("measuring a shot's sizes", async () => {
  const { measureScale } = await import("../../engine-kit/anything-3d/starter-cutaway/scale-check.js");
  const scales = { objects: { germ: 1e5, pump: 1 }, places: {}, shots: { s01: 1e5, s02: 1 }, real: { germ: 1e-5, pump: 0.5 } };
  const thing = (name: string, side: number) => {
    const g = new THREE.Group(); g.name = name;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(side, side, side)));
    return g;
  };
  it("finds each storyboard object, the cue and a person among the shot's things", () => {
    const root = new THREE.Group(), germ = thing("germ", 1), cue = new THREE.Group(), person = new THREE.Group();
    cue.userData.sizeCue = { real: 1e-5 }; person.userData.person = "hero";
    root.add(germ, cue, person);
    const m = measureScale(THREE, [root], scales, "s01");
    expect(m.objects).toEqual([{ name: "germ", shown: expect.closeTo(1, 5), real: 1e-5, scale: 1e5 }]);
    expect([m.cue, m.person, m.scaled]).toEqual([true, true, true]);
  });
  it("a hidden cue is no cue, and a life-size shot is not scaled", () => {
    const root = new THREE.Group(), cue = new THREE.Group();
    cue.userData.sizeCue = { real: 1 }; cue.visible = false;
    root.add(thing("pump", 0.5), cue);
    const m = measureScale(THREE, [root], scales, "s02");
    expect([m.cue, m.scaled, m.objects.length]).toEqual([false, false, 1]);
  });
});

describe.skipIf(!THREE)("the stage says what the size check found", async () => {
  const { stage } = await import("../../engine-kit/anything-3d/starter-cutaway/stage.js");
  const board = (await import("../../engine-kit/anything-3d/starter-cutaway/board.js")).default as { scales?: unknown };
  const { vi } = await import("vitest");
  const said = (scales: unknown, side: number, cue: boolean) => {
    const saved = board.scales;
    board.scales = scales;
    const scene = new THREE.Scene(), far = new THREE.Group();
    scene.add(far);
    const f = { THREE, scene, far, words: [] as unknown[], labels: [] as unknown[], camera: new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100), draw() {}, headline() {} };
    const shot = {
      id: "s01", line: "n01",
      place: ({ group }: { group: InstanceType<typeof THREE.Group> }) => {
        const germ = new THREE.Group(); germ.name = "germ";
        germ.add(new THREE.Mesh(new THREE.BoxGeometry(side, side, side), new THREE.MeshStandardMaterial()));
        group.add(germ);
        if (cue) { const c = new THREE.Group(); c.userData.sizeCue = { real: 1e-5 }; group.add(c); }
        return { camera: { pos: [0, 0, 3], look: [0, 0, 0] }, headline: "", focus: [germ], objects: [] };
      },
    };
    const out: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((m: string) => { out.push(String(m)); });
    stage(f, [shot], { n01: 0 }, 4)(3.6);
    spy.mockRestore();
    board.scales = saved;
    return out.join("\n");
  };
  const germ = { objects: { germ: 1e5 }, places: {}, shots: { s01: 1e5 }, real: { germ: 1e-5 } };
  it("a scaled shot with its object at size and a cue is clear", () => {
    expect(said(germ, 1, true)).toContain("CHECKED size: clear");
  });
  it("an object at the wrong scale and no cue are found", () => {
    const out = said(germ, 1e-5, false);
    expect(out).toContain("SHOT s01: germ is shown 0.1 nm across at this shot's scale (100000×)");
    expect(out).toContain("SHOT s01: the subject is 10 µm across in life, too small or too big to judge by eye");
    expect(out).toContain("CHECKED size: found");
  });
  it("a life-size film is skipped", () => {
    expect(said({ objects: { germ: 1 }, places: {}, shots: { s01: 1 }, real: { germ: 1 } }, 1, false)).toContain("CHECKED size: skipped (every shot is life size)");
    expect(said(undefined, 1, false)).toContain("CHECKED size: skipped (every shot is life size)");
  });
});
