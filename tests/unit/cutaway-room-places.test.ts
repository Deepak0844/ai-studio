import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { measure } from "../../engine-kit/anything-3d/starter-cutaway/framing.js";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const NM = path.resolve("engine-kit/mango/node_modules/three");
const THREE = existsSync(`${NM}/build/three.module.js`) ? await import(/* @vite-ignore */ `${NM}/build/three.module.js`) : null;
const PLACES = path.resolve("engine-kit/anything-3d/starter-cutaway/places");

/** A code-built place with "three" pointed at the real copy, and a stand-in canvas for its painted textures. */
async function place(name: string) {
  const pen = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) });
  const dir = mkdtempSync(path.join(tmpdir(), "room-place-"));
  const three = pathToFileURL(`${NM}/build/three.module.js`).href, addons = pathToFileURL(`${NM}/examples/jsm/`).href;
  for (const file of ["ready-kit.js", `ready-${name}.js`]) writeFileSync(path.join(dir, file), readFileSync(path.join(PLACES, file), "utf8").replaceAll('from "three"', `from "${three}"`).replaceAll('"three/addons/', `"${addons}`));
  const built = (await import(/* @vite-ignore */ pathToFileURL(path.join(dir, `ready-${name}.js`)).href)).default();
  built.near.updateMatrixWorld(true); built.far.updateMatrixWorld(true);
  return built;
}
afterEach(() => { vi.unstubAllGlobals(); });

describe.skipIf(!THREE)("a room is closed at its sides, so no shot looks out of it into nothing", () => {
  const index = JSON.parse(readFileSync(path.join(PLACES, "index.json"), "utf8"));
  /** The share of empty sky from a camera at `from` (from the subject), and what it sees of the subject. */
  const look = (built: { near: object; far: object }, at: number[], from: number[]) => {
    const subject = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3)); subject.position.set(...(at as [number, number, number])); subject.updateMatrixWorld(true);
    const cam = new THREE.PerspectiveCamera(32, 9 / 16, 0.01, 200);
    cam.position.set(at[0]! + from[0]!, at[1]! + from[1]!, at[2]! + from[2]!); cam.lookAt(...(at as [number, number, number])); cam.updateMatrixWorld(true);
    return measure(THREE, cam, [built.near, subject] as never, [subject], [], [], built.far as never, [])!;
  };
  it.each([["kitchen", [0, 1.05, 0]], ["bathroom", [0, 1.2, 0]], ["locker-room", [0, 1.5, 0]]] as const)("%s, seen from the side", async (name, at) => {
    const built = await place(name);
    for (const deg of [-75, -55, 55, 75]) {
      const a = (deg * Math.PI) / 180;
      expect(look(built, [...at], [1.3 * Math.sin(a), 0.2, 1.3 * Math.cos(a)]).sky, `${deg}`).toBeLessThan(0.05);
    }
  });
  it.each(["kitchen", "bathroom", "locker-room"])("%s keeps its own camera's view: the near wall is not seen from outside", async (name) => {
    const built = await place(name), { pos, look: to } = index[name].camera as { pos: number[]; look: number[] };
    const at = [to[0]!, to[1]! + 0.1, 0];
    expect(look(built, at, pos.map((v, i) => v - at[i]!)).seen).toBeGreaterThan(0.95);
  });
});
