// Bending a kit person's limb onto a point or a part (app/hero.js uses these). Plain maths on three bones, each bone's
// length along its own +y, so it is the same for every kit person and is tested without a model.

const at = (THREE, o) => o.getWorldPosition(new THREE.Vector3());

/** Turn bone b so that its child points at the world point to. */
function aim(THREE, b, child, to) {
  const from = at(THREE, child).sub(at(THREE, b)).normalize(), want = to.clone().sub(at(THREE, b)).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(from, want).multiply(b.getWorldQuaternion(new THREE.Quaternion()));
  b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
  b.updateMatrixWorld(true);
}

/** Bend [upper, lower, end] so the end bone sits on target, the middle joint bending toward pole. The bones keep their length:
 *  a point out of reach is reached for, and the return value says how far short the end stops (metres; 0 when it is there). */
export function solveLimb(THREE, [u, l, e], target, pole) {
  u.updateWorldMatrix(true, true);
  const a = at(THREE, u), l1 = at(THREE, l).distanceTo(a), l2 = at(THREE, e).distanceTo(at(THREE, l));
  const dir = target.clone().sub(a), d = Math.max(0.05, Math.min(dir.length(), l1 + l2 - 1e-3));
  dir.normalize();
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
  const side = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (side.lengthSq() < 1e-10) side.set(1, 0, 0).addScaledVector(dir, -dir.x);
  side.normalize();
  aim(THREE, u, l, a.clone().addScaledVector(dir, k).addScaledVector(side, h));
  aim(THREE, l, e, a.clone().addScaledVector(dir, d));
  return at(THREE, e).distanceTo(target);
}

/** Press the end of a leg (or arm) onto a part: the ankle goes a sole's depth off the middle of the part's face that looks
 *  toward it, and the foot is turned to lie along that face. Call it every frame after the person's pose, as the part moves.
 *  Returns { miss, contact }. */
export function pressOn(THREE, chain, part, { sole = 0.07, pole = new THREE.Vector3(0, 1, 0) } = {}) {
  const end = chain[2], ankle = at(THREE, end);
  part.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(part), mid = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  // the face toward the ankle: the side it is furthest out of, for the part's size
  const out = ankle.clone().sub(mid).toArray().map((v, i) => v / Math.max(half.getComponent(i), 1e-6));
  const axis = out.reduce((best, v, i) => (Math.abs(v) > Math.abs(out[best]) ? i : best), 0);
  const n = new THREE.Vector3().setComponent(axis, Math.sign(out[axis]) || 1);
  const contact = mid.clone().addScaledVector(n, half.getComponent(axis));
  const miss = solveLimb(THREE, chain, contact.clone().addScaledVector(n, sole), pole);
  // the sole flat on the face: the foot's length turned into the face's plane
  const q = end.getWorldQuaternion(new THREE.Quaternion()), toe = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  const flat = toe.clone().addScaledVector(n, -toe.dot(n));
  if (flat.lengthSq() > 1e-8) {
    const turn = new THREE.Quaternion().setFromUnitVectors(toe, flat.normalize()).multiply(q);
    end.quaternion.copy(end.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn));
    end.updateMatrixWorld(true);
  }
  return { miss, contact };
}
