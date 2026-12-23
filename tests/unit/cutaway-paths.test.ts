import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { objectTask, placeTask } from "@/server/mango/prompts";
import { processesThrough } from "@/server/mango/storyboard";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe.skipIf(!THREE)("paths through an object", async () => {
  const { sampled, pathFaults, worldPath } = await import("../../engine-kit/anything-3d/starter-cutaway/paths.js");
  type Obj = InstanceType<typeof THREE.Object3D>;
  const mat = () => new THREE.MeshStandardMaterial();
  /** An open tube along x from x0 to x1, radius r, at height y. */
  const tube = (x0: number, x1: number, r = 0.05, y = 0.5) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, x1 - x0, 24, 1, true), mat());
    m.rotation.z = Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, 0);
    g.add(m);
    return g;
  };
  const object = (parts: Record<string, Obj>, paths?: Record<string, number[][]>) => {
    const group = new THREE.Group();
    for (const p of Object.values(parts)) group.add(p);
    group.updateMatrixWorld(true);
    return { group, parts, ...(paths && { paths }) };
  };
  const spec = (through: string[]) => ({ name: "thing", size: [1.1, 0.6, 0.1], parts: [{ name: "pipe-a", on: "ground" }, { name: "pipe-b", on: "ground" }], processes: [{ name: "supply", through }] });

  it("a path inside a pipe passes; one that cuts across the air between two pipes is named", () => {
    const along = [[0.02, 0.5, 0], [0.38, 0.5, 0]];
    expect(pathFaults(THREE, object({ "pipe-a": tube(0, 0.4), "pipe-b": tube(0.7, 1.1) }, { supply: along }), spec(["thing/pipe-a"]))).toEqual([]);
    const hop = [[0.02, 0.5, 0], [0.38, 0.5, 0], [0.72, 0.5, 0], [1.08, 0.5, 0]];
    expect(pathFaults(THREE, object({ "pipe-a": tube(0, 0.4), "pipe-b": tube(0.7, 1.1) }, { supply: hop }), spec(["thing/pipe-a", "thing/pipe-b"]))).toEqual([
      "thing: the path supply leaves its parts between points 1 and 2: keep it inside the parts it runs through",
    ]);
  });
  it("a path through the middle of a closed solid part passes", () => {
    const tank = new THREE.Group();
    tank.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat()));
    tank.children[0]!.position.y = 0.5;
    const s = { name: "thing", size: [1, 1, 1], parts: [{ name: "tank", on: "ground" }], processes: [{ name: "fill", through: ["thing"] }] };
    expect(pathFaults(THREE, object({ tank }, { fill: [[0, 0.9, 0], [0, 0.1, 0]] }), s)).toEqual([]);
  });
  it("a process with no path is named", () => {
    expect(pathFaults(THREE, object({ "pipe-a": tube(0, 0.4), "pipe-b": tube(0.7, 1.1) }), spec(["thing/pipe-a"]))).toEqual([
      'thing: supply passes through this object but make() returns no paths["supply"]: give its points in the object\'s own frame, through the parts it passes',
    ]);
  });
  it("a two-point path and a path with a repeated point are sampled without fault", () => {
    expect(sampled([[0, 0, 0], [1, 0, 0]], 0.25)).toHaveLength(5);
    expect(sampled([[0, 0, 0], [0, 0, 0], [1, 0, 0]], 0.5)).toHaveLength(3);
    expect(sampled([[0.1, 0.5, 0], [0.1, 0.5, 0]], 0.1)).toHaveLength(1);
    expect(pathFaults(THREE, object({ "pipe-a": tube(0, 0.4), "pipe-b": tube(0.7, 1.1) }, { supply: [[0.1, 0.5, 0], [0.1, 0.5, 0], [0.3, 0.5, 0]] }), spec(["thing/pipe-a"]))).toEqual([]);
  });
  it("worldPath follows the object's own move", () => {
    const g = new THREE.Group();
    g.position.set(1, 0, 0);
    g.rotation.y = Math.PI / 2;
    g.updateMatrixWorld(true);
    const [p] = worldPath(THREE, g, [[1, 0, 0]]);
    expect(p![0]).toBeCloseTo(1, 6);
    expect(p![1]).toBeCloseTo(0, 6);
    expect(p![2]).toBeCloseTo(-1, 6);
  });
});

describe("processes through an object", () => {
  const board = { processes: [{ name: "supply", what: "w", through: ["thing/pipe", "home"] }, { name: "power", what: "c", through: ["other"] }, { name: "heat", what: "h", through: ["thing"] }] };
  it("processesThrough keeps those that name the object or one of its parts", () => {
    expect(processesThrough(board, "thing")).toEqual([{ name: "supply", through: ["thing/pipe", "home"] }, { name: "heat", through: ["thing"] }]);
    expect(processesThrough({}, "thing")).toEqual([]);
  });
  it("the object task asks for the paths of the processes through it, and no longer for wire points", () => {
    const t = objectTask({ name: "thing", what: "a thing", size: [0.2, 0.2, 0.2], parts: [{ name: "pipe", on: "ground", shape: "a pipe" }], moves: [], processes: [{ name: "supply", through: ["thing/pipe"] }] });
    expect(t).toContain('return paths: { "supply": [[x, y, z], ...] } in the object\'s own frame');
    expect(t).not.toContain("wire/pipe control points");
    expect(objectTask({ name: "thing", what: "a thing", size: [0.2, 0.2, 0.2], parts: [{ name: "pipe", on: "ground", shape: "a pipe" }], moves: [] })).not.toContain("return paths:");
  });
});

describe.skipIf(!THREE)("paths through a place", async () => {
  const { placePathFaults } = await import("../../engine-kit/anything-3d/starter-cutaway/paths.js");
  it("a place's path along its wall passes, one through the open room is named, and a missing one is named", () => {
    const front = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.1), new THREE.MeshStandardMaterial());
    wall.name = "back-wall";
    wall.position.set(0, 1, -1);
    front.add(wall);
    const spec = { name: "room", mounts: ["back-wall"], covers: [], context: [] };
    const processes = [{ name: "power", through: ["room/back-wall"] }];
    expect(placePathFaults(THREE, front, { power: [[-0.9, 0.2, -1], [0.9, 0.2, -1]] }, spec, processes)).toEqual([]);
    expect(placePathFaults(THREE, front, { power: [[-0.9, 0.2, -1], [0, 1, 0.5]] }, spec, processes)).toEqual(["room: the path power leaves its parts between points 0 and 1: keep it inside the parts it runs through"]);
    expect(placePathFaults(THREE, front, {}, spec, processes)).toEqual(['room: power passes through this place but places/room.json gives no paths["power"]: give its points in the place\'s own frame, like its anchors, through the parts it passes']);
  });
});

describe("the place task", () => {
  const spec = { name: "room", about: "a room", mounts: ["back-wall"], covers: [], context: [], anchors: [], size: [1, 1, 1] as [number, number, number] };
  it("asks for the paths of the processes through the place, and none when there are none", () => {
    expect(placeTask(spec, [], [{ name: "power", through: ["room/back-wall", "lamp"] }])).toContain('"paths":{"power":[[x,y,z],...]}');
    expect(placeTask(spec)).not.toContain('"paths"');
  });
});
