import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { pressOn, solveLimb } from "../../engine-kit/anything-3d/starter-free/limb.js";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe.skipIf(!THREE)("a leg pressing a part (the kit people's reach and press)", () => {
  /** A leg like the kit people's: thigh and shin 0.4 m each, hanging down from a hip at y 1, each bone's length along its +y. */
  const leg = () => {
    const body = new THREE.Group(), thigh = new THREE.Bone(), shin = new THREE.Bone(), foot = new THREE.Bone();
    thigh.position.set(0, 1, 0); thigh.rotation.x = Math.PI; // pointing down
    shin.position.set(0, 0.4, 0); foot.position.set(0, 0.4, 0);
    foot.rotation.x = -Math.PI / 2; // the foot's length (+y) points forward
    body.add(thigh); thigh.add(shin); shin.add(foot);
    body.updateMatrixWorld(true);
    return { body, chain: [thigh, shin, foot] as const };
  };
  const at = (o: InstanceType<typeof THREE.Object3D>) => o.getWorldPosition(new THREE.Vector3());
  const pad = (x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.02), new THREE.MeshStandardMaterial());
    m.position.set(x, y, z); m.name = "pedal-pad"; m.updateMatrixWorld(true);
    return m;
  };

  it("puts the ankle on a point it can reach, and says it missed by nothing", () => {
    const { chain } = leg(), target = new THREE.Vector3(0.1, 0.45, 0.4);
    const miss = solveLimb(THREE, [...chain], target, new THREE.Vector3(0, 0, 1));
    expect(miss).toBeLessThan(0.002);
    expect(at(chain[2]).distanceTo(target)).toBeLessThan(0.002);
  });
  it("says how far short it stops when the point is out of reach, never stretching the leg", () => {
    const { chain } = leg(), target = new THREE.Vector3(0, 1, 1.2);
    const miss = solveLimb(THREE, [...chain], target, new THREE.Vector3(0, 1, 0));
    expect(miss).toBeCloseTo(0.4, 2);
    expect(at(chain[1]).distanceTo(at(chain[0]))).toBeCloseTo(0.4, 6);
    expect(at(chain[2]).distanceTo(at(chain[1]))).toBeCloseTo(0.4, 6);
  });
  it("presses the sole onto the part's face: the ankle a sole's depth off it, the foot lying flat along it", () => {
    const { chain } = leg(), part = pad(0, 0.4, 0.45);
    const { miss } = pressOn(THREE, [...chain], part, { sole: 0.07, pole: new THREE.Vector3(0, 1, 1) });
    expect(miss).toBeLessThan(0.002);
    const face = new THREE.Box3().setFromObject(part);
    expect(face.distanceToPoint(at(chain[2]))).toBeCloseTo(0.07, 2);
    // the part faces the hip (its face at z 0.44): the foot's length lies across that face, not into it
    const toe = new THREE.Vector3(0, 1, 0).applyQuaternion(chain[2].getWorldQuaternion(new THREE.Quaternion()));
    expect(Math.abs(toe.z)).toBeLessThan(0.05);
  });
  it("reports the miss when the part is beyond the leg", () => {
    const { chain } = leg();
    expect(pressOn(THREE, [...chain], pad(0, 0.4, 1.4), { sole: 0.07 }).miss).toBeGreaterThan(0.3);
  });

  it("is said by the stage when a person's press misses its part", async () => {
    const { stage } = await import("../../engine-kit/anything-3d/starter-cutaway/stage.js");
    const scene = new THREE.Scene(), far = new THREE.Group();
    scene.add(far);
    const f = { THREE, scene, far, words: [] as unknown[], labels: [] as unknown[], camera: new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 100), draw() {}, headline() {} };
    const shot = (miss: number) => ({
      id: "s01", line: "n01",
      place: ({ group }: { group: InstanceType<typeof THREE.Group> }) => {
        const person = new THREE.Group();
        person.userData.press = { limb: "legR", part: "pedal-pad", miss };
        const subject = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial());
        group.add(person, subject);
        return { camera: { pos: [0, 0, 3], look: [0, 0, 0] }, headline: "", focus: [subject], objects: [] };
      },
    });
    const said = (miss: number) => {
      const out: string[] = [];
      const spy = vi.spyOn(console, "error").mockImplementation((m: string) => { out.push(String(m)); });
      stage(f, [shot(miss)], { n01: 0 }, 4)(3.6);
      spy.mockRestore();
      return out.join("\n");
    };
    expect(said(0.06)).toContain("SHOT s01: the person's legR misses pedal-pad by 6 cm: sit them at the place's seat point (place.anchor) or bring the part to them; never stretch a limb or leave it in the air");
    expect(said(0.01)).not.toContain("misses");
  });
});
