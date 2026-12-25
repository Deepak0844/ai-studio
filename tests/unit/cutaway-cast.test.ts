import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!THREE)("cast: what a ray meets, found quickly on very detailed skins", async () => {
  const { cast } = await import("../../engine-kit/anything-3d/starter-cutaway/place-view.js");
  const ball = (index = true) => {
    const g = new THREE.SphereGeometry(1, 96, 64), m = new THREE.Mesh(index ? g : g.toNonIndexed(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.position.set(0.3, 0, 0); m.scale.set(1, 1.4, 0.7); m.rotation.y = 0.5; m.updateMatrixWorld(true);
    return m;
  };
  const rays = Array.from({ length: THREE ? 60 : 0 }, (_, i) => {
    const a = i * 2.4, r = new THREE.Raycaster(new THREE.Vector3(4 * Math.cos(a), Math.sin(i), 4 * Math.sin(a)));
    r.ray.direction.set(0.5 * Math.sin(i * 7), 0.5 * Math.cos(i * 3), 0).sub(r.ray.origin).normalize();
    return r;
  });
  const said = (hits: any[]) => hits.map((h) => [h.object.uuid, h.distance, h.faceIndex, ...h.point.toArray()]);
  const same = (list: any[]) => { for (const r of rays) expect(said(cast(r, list))).toEqual(said(r.intersectObjects(list, false))); };

  it("says exactly what three.js says, for detailed and simple shapes together", () => {
    const small = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial());
    const many = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 64, 40), new THREE.MeshBasicMaterial(), 2);
    many.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1, 0, 0)); many.setMatrixAt(1, new THREE.Matrix4().makeTranslation(-1, 0, 0));
    same([ball(), ball(false), small, many]);
    expect(rays.filter((r) => cast(r, [ball()]).length).length).toBeGreaterThan(20);
  });
  it("tests only the triangles near the ray, and leaves the shape as it was", () => {
    const m = ball(), all = m.geometry.index.count;
    let tested = 0;
    const was = m._computeIntersections;
    m._computeIntersections = function (...a: any[]) { tested += Math.min(this.geometry.drawRange.count, all); return was.apply(this, a); };
    expect(cast(rays[0], [m]).length).toBeGreaterThan(0);
    expect(tested).toBeLessThan(all / 5);
    expect(m.geometry.drawRange).toEqual({ start: 0, count: Infinity });
  });
  it("asks three.js about the few triangles the ray passes, and about none behind the point it looks at", () => {
    const m = ball(), all = m.geometry.index.count / 3;
    let tested = 0;
    const was = m._computeIntersections;
    m._computeIntersections = function (...a: any[]) { tested += Math.min(this.geometry.drawRange.count, all * 3) / 3; return was.apply(this, a); };
    for (const r of rays) cast(r, [m]);
    expect(tested / rays.length).toBeLessThan(40); // of 12,000: near the ball's poles a ray passes many thin ones
    const short = rays[0].clone?.() ?? new THREE.Raycaster(rays[0].ray.origin.clone(), rays[0].ray.direction.clone());
    short.far = rays[0].intersectObject(m, false)[0].distance * 0.9; // ends before the ball
    tested = 0;
    expect(cast(short, [m])).toEqual([]);
    expect(tested).toBe(0);
  });
  it("says what three.js says when the ray ends inside the shape or starts there", () => {
    const m = ball();
    for (const r of rays) for (const [near, far] of [[0, 4], [3.6, 4.4], [0, 3.2]]) {
      const some = new THREE.Raycaster(r.ray.origin.clone(), r.ray.direction.clone(), near, far);
      expect(said(cast(some, [m]))).toEqual(said(some.intersectObjects([m], false)));
    }
  });
  it("follows a skin that has moved, and one drawn only in part", () => {
    const m = ball(), p = m.geometry.attributes.position;
    same([m]);
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 0.5, p.getY(i) + 0.4, p.getZ(i));
    p.needsUpdate = true; m.geometry.computeBoundingSphere(); m.geometry.computeBoundingBox();
    same([m]);
    m.geometry.setDrawRange(300, 9000);
    same([m]);
    expect(m.geometry.drawRange).toEqual({ start: 300, count: 9000 });
  });
});

describe.skipIf(!THREE)("gap: how close two very detailed skins come", async () => {
  const { gap } = await import("../../engine-kit/anything-3d/starter-cutaway/object-check.js");
  it("gives the closest distance without measuring to every triangle for every point", () => {
    const skin = (r: number, x: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 96, 64)); m.position.x = x; m.rotation.set(0.3, 0.7, 0.2); m.updateMatrixWorld(true); return m; };
    const part = skin(0.5, 0), holder = skin(1, 1.6);
    const at = part.geometry.attributes.position, step = Math.floor(at.count / 160), tris: any[] = [], h = holder.geometry, v = (i: number) => new THREE.Vector3().fromBufferAttribute(h.attributes.position, h.index.getX(i)).applyMatrix4(holder.matrixWorld);
    for (let t = 0; t < h.index.count; t += 3) tris.push(new THREE.Triangle(v(t), v(t + 1), v(t + 2)));
    let best = Infinity;
    for (let i = 0; i < at.count; i += step) {
      const p = new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(part.matrixWorld);
      for (const t of tris) best = Math.min(best, t.closestPointToPoint(p, new THREE.Vector3()).distanceTo(p));
    }
    const was = THREE.Triangle.prototype.closestPointToPoint;
    let asked = 0;
    THREE.Triangle.prototype.closestPointToPoint = function (...a: any[]) { asked++; return was.apply(this, a); };
    try {
      expect(gap(THREE, [part], [holder], 3).d).toBeCloseTo(best, 12);
    } finally { THREE.Triangle.prototype.closestPointToPoint = was; }
    expect(asked).toBeLessThan((160 * tris.length) / 5);
  });
});
