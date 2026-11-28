import { Quaternion, Vector3 } from 'three';
import { D20_FACES, INRADIUS_RATIO, TUMBLE_ANGLE, UP, bottomFace, worldNormal } from './d20';

/**
 * Edge-tumble physics. A D20 at rest sits on one face; to move it tips over one
 * of that face's three edges onto the neighbouring face. That is how a real die
 * rolls, and it keeps face tracking exact: every rest pose is a known face.
 */

export interface Pose {
  q: Quaternion;
  pos: Vector3;
}

export interface Tumble {
  startQ: Quaternion;
  startPos: Vector3;
  pivot: Vector3;
  axis: Vector3;
  angle: number;
  /** Face that will be on the ground when the tumble completes. */
  toBottom: number;
  fromBottom: number;
}

export function restHeight(radius: number): number {
  return radius * INRADIUS_RATIO;
}

const _a = new Vector3();
const _b = new Vector3();
const _m = new Vector3();
const _c = new Vector3();

/**
 * Plan a tumble from a resting pose towards a horizontal direction.
 * Picks whichever edge of the bottom face points most along `dir`.
 */
export function planTumble(pose: Pose, dir: Vector3, radius: number): Tumble {
  const bottom = bottomFace(pose.q);
  const face = D20_FACES[bottom];
  const world = face.vertices.map((v) => v.clone().multiplyScalar(radius).applyQuaternion(pose.q).add(pose.pos));

  const flatDir = _c.set(dir.x, 0, dir.z);
  if (flatDir.lengthSq() < 1e-8) flatDir.set(0, 0, -1);
  flatDir.normalize();

  let bestScore = -Infinity;
  let pivot = new Vector3();
  let outward = new Vector3();
  let edgeKey: [number, number] = [0, 1];
  for (let e = 0; e < 3; e++) {
    const p0 = world[e];
    const p1 = world[(e + 1) % 3];
    _m.addVectors(p0, p1).multiplyScalar(0.5);
    _a.set(_m.x - pose.pos.x, 0, _m.z - pose.pos.z).normalize();
    const score = _a.dot(flatDir);
    if (score > bestScore) {
      bestScore = score;
      pivot = _m.clone();
      pivot.y = Math.min(p0.y, p1.y);
      outward = _a.clone();
      edgeKey = [face.vertexIds[e], face.vertexIds[(e + 1) % 3]];
    }
  }

  // Neighbour sharing that edge becomes the new bottom.
  const toBottom = face.neighbors.find((n) => {
    const ids = D20_FACES[n].vertexIds;
    return ids.includes(edgeKey[0]) && ids.includes(edgeKey[1]);
  })!;

  // Rotating about up × outward by +θ tips the top of the die toward `outward`.
  const axis = new Vector3().crossVectors(UP, outward).normalize();
  return {
    startQ: pose.q.clone(),
    startPos: pose.pos.clone(),
    pivot,
    axis,
    angle: TUMBLE_ANGLE,
    toBottom,
    fromBottom: bottom,
  };
}

const _rq = new Quaternion();

/** Pose part-way through a tumble, t in [0, 1]. */
export function evaluateTumble(t: Tumble, progress: number, out: Pose): Pose {
  _rq.setFromAxisAngle(t.axis, t.angle * progress);
  out.q.copy(_rq).multiply(t.startQ);
  out.pos.copy(t.startPos).sub(t.pivot).applyQuaternion(_rq).add(t.pivot);
  return out;
}

/**
 * Remove floating-point drift: makes the bottom face exactly flat and the die
 * exactly at rest height. Call after every completed tumble/flick.
 */
export function snapToRest(pose: Pose, radius: number): number {
  const bottom = bottomFace(pose.q);
  const n = worldNormal(bottom, pose.q, _b);
  const fix = new Quaternion().setFromUnitVectors(n, _a.set(0, -1, 0));
  pose.q.premultiply(fix).normalize();
  pose.pos.y = restHeight(radius);
  return bottom;
}

/** Easing for tumbles: quick tip-over, settles at the end like weight landing. */
export function tumbleEase(x: number): number {
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}
