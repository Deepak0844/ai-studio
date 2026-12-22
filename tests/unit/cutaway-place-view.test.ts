import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openCovers, placePoint, ROLES } from "../../engine-kit/anything-3d/starter-cutaway/place-view.js";

// Stage 1 of the camera-aware cutaways: a place's parts each have a role. A cover between the camera and what the shot is about
// is opened (hidden) for that view; what holds the subject (a mount) or sets the scene (context) is never hidden: in the way,
// it is reported, so the camera is turned instead. Nothing is made see-through.
const NM = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(NM) ? await import(/* @vite-ignore */ NM) : null;

describe("a place's points in the shot", () => {
  it("moves, scales and turns a place point the way backdrop() puts the place", () => {
    expect(placePoint({ at: [1, 2, 3], size: 1, turn: 0 }, [0, 0.33, 0], [0, 0.33, 0])).toEqual([1, 2, 3]);
    expect(placePoint({ at: [0, 0, 0], size: 2, turn: 0 }, [0, 0, 0], [0.5, 1, 0])).toEqual([1, 2, 0]);
    const [x, y, z] = placePoint({ at: [0, 0, 0], size: 1, turn: Math.PI / 2 }, [0, 0, 0], [1, 0, 0]);
    expect([x, y, z].map((v) => Math.round(v! * 1e6) / 1e6)).toEqual([0, 0, -1]); // a turn of +90° about up takes +x to -z
  });
  it("knows the three roles", () => {
    expect(ROLES).toEqual(["mount", "cover", "context"]);
  });
});

describe.skipIf(!THREE)("opening a place's covers for one camera", () => {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, name = "") => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial());
    m.position.set(x, y, z); m.name = name; return m;
  };
  const scene = (roles: Record<string, string>) => {
    const near = new THREE.Group();
    near.userData = { place: "test", near: true, roles };
    const subject = box(0.2, 0.2, 0.2, 0, 0, 0, "subject");
    return { near, subject };
  };
  const camera = (z: number) => { const c = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100); c.position.set(0, 0, z); c.lookAt(0, 0, 0); c.updateMatrixWorld(true); return c; };

  it("hides a cover between the camera and the subject, and only that one", () => {
    const { near, subject } = scene({ tyre: "cover", fender: "cover" });
    const tyre = new THREE.Group(); tyre.name = "tyre"; tyre.add(box(1, 1, 0.05, 0, 0, 1)); near.add(tyre);
    const fender = new THREE.Group(); fender.name = "fender"; fender.add(box(1, 1, 0.05, 3, 0, 1)); near.add(fender);
    const out = openCovers(THREE, camera(5), [near], [subject]);
    expect(out.opened).toEqual(["tyre"]);
    expect(out.blocked).toEqual([]);
    expect(tyre.visible).toBe(false);
    expect(fender.visible).toBe(true);
  });
  it("never hides a mount or context part in the way: it says which, so the camera is turned", () => {
    const { near, subject } = scene({ knuckle: "mount", road: "context" });
    const knuckle = box(1, 1, 0.05, 0, 0, 1, "knuckle"); near.add(knuckle);
    const out = openCovers(THREE, camera(5), [near], [subject]);
    expect(knuckle.visible).toBe(true);
    expect(out.blocked).toEqual(["knuckle"]);
    expect(out.opened).toEqual([]);
  });
  it("opens covers in front of a mount, but still reports the mount", () => {
    const { near, subject } = scene({ panel: "cover", wall: "mount" });
    const panel = box(1, 1, 0.05, 0, 0, 2, "panel"), wall = box(1, 1, 0.05, 0, 0, 1, "wall");
    near.add(panel, wall);
    const out = openCovers(THREE, camera(5), [near], [subject]);
    expect(panel.visible).toBe(false);
    expect(wall.visible).toBe(true);
    expect(out.blocked).toEqual(["wall"]);
  });
  it("shows a cover again when the camera moves where it is not in the way", () => {
    const { near, subject } = scene({ tyre: "cover" });
    const tyre = box(1, 1, 0.05, 0, 0, 1, "tyre"); near.add(tyre);
    openCovers(THREE, camera(5), [near], [subject]);
    expect(tyre.visible).toBe(false);
    expect(openCovers(THREE, camera(-5), [near], [subject]).opened).toEqual([]);
    expect(tyre.visible).toBe(true);
  });
  it("leaves parts with no role, and places without roles, alone", () => {
    const { near, subject } = scene({});
    const thing = box(1, 1, 0.05, 0, 0, 1, "thing"); near.add(thing);
    const out = openCovers(THREE, camera(5), [near], [subject]);
    expect(thing.visible).toBe(true);
    expect(out).toEqual({ opened: [], blocked: [] });
    const withRoles = scene({ tyre: "cover" });
    const loose = box(1, 1, 0.05, 0, 0, 1.5, "loose"), tyre = box(1, 1, 0.05, 0, 0, 1, "tyre");
    withRoles.near.add(loose, tyre);
    expect(openCovers(THREE, camera(5), [withRoles.near], [withRoles.subject])).toEqual({ opened: [], blocked: [] });
    expect(loose.visible).toBe(true);
    expect(tyre.visible).toBe(true); // a part with no role stops the look: nothing behind it opens
  });
});

describe.skipIf(!THREE)("the stage opens a place's covers for each shot's camera", async () => {
  const { stage } = await import("../../engine-kit/anything-3d/starter-cutaway/stage.js");
  const { vi } = await import("vitest");
  const kit = () => {
    const scene = new THREE.Scene(), far = new THREE.Group();
    scene.add(far);
    return { THREE, scene, far, words: [] as unknown[], labels: [] as unknown[], camera: new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100), draw() {}, headline() {} };
  };
  const block = (w: number, z: number, name: string) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, w, 0.05), new THREE.MeshStandardMaterial());
    m.position.set(0, 0, z); m.name = name; return m;
  };
  /** One shot looking down -z at a subject, with a place in front of it as backdrop() leaves it: roles on its front part. */
  const shotIn = (roles: Record<string, string>, parts: unknown[], sides?: Record<string, unknown>) => ({
    id: "s01", line: "n01",
    place: ({ group }: { group: InstanceType<typeof THREE.Group> }) => {
      const near = new THREE.Group();
      near.userData = { place: "test", near: true, roles, ...(sides && { sides }) };
      for (const p of parts) near.add(p);
      group.add(near);
      const subject = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial());
      subject.name = "subject";
      group.add(subject);
      return { camera: { pos: [0, 0, 5], look: [0, 0, 0] }, headline: "", focus: [subject], objects: [] };
    },
  });

  it("hides a cover in the way before the shot is drawn and measured", () => {
    const tyre = block(1, 1.5, "tyre");
    const render = stage(kit(), [shotIn({ tyre: "cover" }, [tyre])], { n01: 0 }, 4);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    render(3.6);
    quiet.mockRestore();
    expect(tyre.visible).toBe(false);
  });
  it("says a mount in the way, and leaves it in place", () => {
    const knuckle = block(1, 1.5, "knuckle");
    const render = stage(kit(), [shotIn({ knuckle: "mount" }, [knuckle])], { n01: 0 }, 4);
    const said: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((m: string) => { said.push(String(m)); });
    render(3.6);
    spy.mockRestore();
    expect(knuckle.visible).toBe(true);
    expect(said.join("\n")).toContain("SHOT s01: knuckle of the place holds the subject and stands in front of it from this camera: turn the camera");
    expect(said.join("\n")).not.toContain("place.side");
  });
  it("says a context part in the way never opens, without calling it what holds the subject", () => {
    const lip = block(1, 1.5, "arch-lip");
    const render = stage(kit(), [shotIn({ "arch-lip": "context" }, [lip])], { n01: 0 }, 4);
    const said: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((m: string) => { said.push(String(m)); });
    render(3.6);
    spy.mockRestore();
    expect(lip.visible).toBe(true);
    const all = said.join("\n");
    expect(all).toContain("SHOT s01: arch-lip of the place stands in front of the subject from this camera and never opens: turn the camera, never hide or cut it");
    expect(all).not.toContain("arch-lip of the place holds");
  });
  it("names both kinds when a mount and a context part stand in the way", () => {
    const lip = block(0.6, 1.5, "arch-lip"), knuckle = block(0.6, 1.5, "knuckle");
    lip.position.x = -0.3; knuckle.position.x = 0.3; // side by side: each hides half the subject
    const render = stage(kit(), [shotIn({ "arch-lip": "context", knuckle: "mount" }, [lip, knuckle])], { n01: 0 }, 4);
    const said: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((m: string) => { said.push(String(m)); });
    render(3.6);
    spy.mockRestore();
    const all = said.join("\n");
    expect(all).toContain("arch-lip of the place stands in front of the subject from this camera and never opens");
    expect(all).toContain("knuckle of the place holds the subject and stands in front of it from this camera");
  });
  it("measures a moving shot at its start and in its middle too, so a subject outside the picture there is found", () => {
    const shotMoving = (enter: (u: number) => number) => ({
      id: "s04", line: "n01",
      place: ({ group }: { group: InstanceType<typeof THREE.Group> }) => {
        const weight = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 0.3), new THREE.MeshStandardMaterial());
        weight.name = "counterweight"; group.add(weight);
        return { camera: { pos: [0, 0, 5], look: [0, 0, 0] }, headline: "", focus: [weight], objects: [], animate(u: number) { weight.position.x = enter(u); } };
      },
    });
    const said = (enter: (u: number) => number, times: number[]) => {
      const render = stage(kit(), [shotMoving(enter)], { n01: 0 }, 4);
      const out: string[] = [];
      const spy = vi.spyOn(console, "error").mockImplementation((m: string) => { out.push(String(m)); });
      for (const t of times) render(t);
      spy.mockRestore();
      return out.join("\n");
    };
    // slides in from far right: outside at the start, at the edge in the middle, in place at the end
    const late = said((u) => (u < 0.85 ? 4 * (1 - u) : 0), [0.6, 2, 3.6]);
    expect(late).toContain("SHOT s04: at the start of the shot only 0% of the focus is in the picture");
    expect(late).not.toMatch(/SHOT s04: the focus is cut off/); // the end is fine
    // in view the whole time: nothing said about its start or middle
    const fine = said(() => 0, [0.6, 2, 3.6]);
    expect(fine).not.toContain("of the shot");
    // each moment is measured once, however many frames are drawn
    expect(said((u) => (u < 0.85 ? 4 : 0), [0.5, 0.6, 0.7, 2, 2.1]).match(/at the start of the shot/g)).toHaveLength(1);
  });
  it("names a place's sides when what holds the subject stands in the way, so the shot takes the side its subject is on", () => {
    const wall = block(1, 1.5, "firewall");
    const render = stage(kit(), [shotIn({ firewall: "mount" }, [wall], { cabin: {}, engine: {} })], { n01: 0 }, 4);
    const said: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((m: string) => { said.push(String(m)); });
    render(3.6);
    spy.mockRestore();
    expect(wall.visible).toBe(true);
    expect(said.join("\n")).toContain('the place has sides (cabin, engine): place.side(name) is the camera of the side your subject is on');
  });
});
