// Where something passes through an object or a place, as points. An object's make() returns
// paths: { "<process>": [[x, y, z], ...] } in its own frame, through the parts the process passes (inside a pipe, along a
// wire, through a chamber); a place's paths are in places/index.json and come from place.path("<process>") (app/places.js).
//   import { worldPath } from "../app/paths.js";
//   worldPath(THREE, object.group, made.paths.supply)   // an object's path, in the world, where the shot stands the object
// fx.along draws what passes along the joined points (app/effects.js); the object page checks each path stays on its parts.

/** Points every `step` along the polyline, both ends kept; a repeated point is skipped. */
export function sampled(points, step) {
  return withSegments(points, step).map((s) => s.p);
}

function withSegments(points, step) {
  const out = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (len === 0) continue;
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) out.push({ p: a.map((v, j) => v + ((b[j] - v) * k) / n), seg: i });
  }
  if (points.length) out.push({ p: [...points[points.length - 1]], seg: Math.max(0, points.length - 2) });
  return out;
}

/** An owner's own points, in the world, as it stands now. */
export function worldPath(THREE, owner, points) {
  owner.updateWorldMatrix(true, false);
  return points.map((p) => new THREE.Vector3(...p).applyMatrix4(owner.matrixWorld).toArray());
}

/** Each visible mesh's triangles in the world, with its box, and how far a point may be from them and still be "on" the part:
 *  half its thinnest side (the hollow of a pipe), and never less than `least`. */
function partTriangles(THREE, root, least) {
  const out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  root.traverse((mesh) => {
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.name === "cut-face" || !mesh.geometry?.attributes?.position) return;
    const box = new THREE.Box3().setFromObject(mesh), size = box.getSize(new THREE.Vector3());
    const reach = Math.max(least, Math.min(size.x, size.y, size.z) / 2) * 1.05;
    const at = mesh.geometry.attributes.position, index = mesh.geometry.index, count = index ? index.count : at.count;
    for (let t = 0; t + 2 < count; t += 3) {
      const [i, j, k] = index ? [index.getX(t), index.getX(t + 1), index.getX(t + 2)] : [t, t + 1, t + 2];
      mesh.getVertexPosition(i, a).applyMatrix4(mesh.matrixWorld);
      mesh.getVertexPosition(j, b).applyMatrix4(mesh.matrixWorld);
      mesh.getVertexPosition(k, c).applyMatrix4(mesh.matrixWorld);
      const tri = new THREE.Triangle(a.clone(), b.clone(), c.clone());
      out.push({ tri, box: new THREE.Box3().setFromPoints([tri.a, tri.b, tri.c]), reach, owner: mesh });
    }
  });
  return out;
}

/** Inside a closed mesh: a ray from the point crosses its surface an odd number of times. */
function inside(THREE, tris, p) {
  const ray = new THREE.Ray(p, new THREE.Vector3(0.577, 0.577, 0.578).normalize()), hit = new THREE.Vector3();
  const by = new Map();
  for (const t of tris) if (ray.intersectTriangle(t.tri.a, t.tri.b, t.tri.c, false, hit)) by.set(t.owner, (by.get(t.owner) ?? 0) + 1);
  return [...by.values()].some((n) => n % 2 === 1);
}

/** What is wrong with the paths an object returns for the processes that pass through it (spec.processes). */
export function pathFaults(THREE, made, spec) {
  const world = Object.fromEntries(Object.entries(made.paths ?? {}).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, worldPath(THREE, made.group, v)]));
  return checkPaths(THREE, made.group, made.parts ?? {}, world, spec.name, spec.parts.map((p) => p.name), spec.processes ?? [], "make() returns", "in the object's own frame");
}

/** The same for a place: its paths (place.path, in the world), its front part and the parts its layers name. */
export function placePathFaults(THREE, front, paths, spec, processes) {
  const names = [...(spec.mounts ?? []), ...(spec.covers ?? []), ...(spec.context ?? [])];
  const parts = Object.fromEntries(names.map((n) => [n, front.getObjectByName(n)]).filter(([, o]) => o));
  return checkPaths(THREE, front, parts, paths, spec.name, names, processes, "places/" + spec.name + ".json gives", "in the place's own frame, like its anchors");
}

function checkPaths(THREE, root, parts, paths, owner, all, processes, gives, frame) {
  const out = [];
  root.updateWorldMatrix(true, true);
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  const big = Math.max(size.x, size.y, size.z, 1e-6), least = big * 0.03;
  for (const process of processes) {
    const name = process.name, points = paths[name];
    if (!Array.isArray(points) || points.length < 2) {
      out.push(`${owner}: ${name} passes through this ${gives.startsWith("make") ? "object" : "place"} but ${gives} no paths["${name}"]: give its points ${frame}, through the parts it passes`);
      continue;
    }
    // The parts it names (owner/part); all of them when it names only the owner.
    const named = process.through.filter((t) => t.startsWith(`${owner}/`)).map((t) => t.slice(owner.length + 1));
    const roots = (named.length ? named : all).map((n) => parts[n]).filter(Boolean);
    const tris = roots.flatMap((r) => partTriangles(THREE, r, least));
    const q = new THREE.Vector3(), p = new THREE.Vector3();
    const on = (pt) => {
      p.set(...pt);
      for (const t of tris) {
        if (t.box.distanceToPoint(p) > t.reach) continue;
        t.tri.closestPointToPoint(p, q);
        if (q.distanceTo(p) <= t.reach) return true;
      }
      return inside(THREE, tris, p);
    };
    const off = withSegments(points, big * 0.02).find((s) => !on(s.p));
    if (off) out.push(`${owner}: the path ${name} leaves its parts between points ${off.seg} and ${off.seg + 1}: keep it inside the parts it runs through`);
  }
  return out;
}
