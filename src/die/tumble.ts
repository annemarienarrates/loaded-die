import { Quaternion, Vector3 } from 'three';
import { D20_FACES, D20_VERTICES, FACE_COUNT, INRADIUS_RATIO, TUMBLE_ANGLE, bottomFace, worldNormal } from './d20';

/**
 * Tumble physics. A D20 at rest sits on one face. To move, it rolls onto another
 * face while one point stays planted on the floor:
 *   - EDGE roll: pivots on a shared edge onto one of 3 neighbouring faces.
 *   - CORNER roll: pivots on a single corner onto one of 6 faces around that corner.
 * Nine choices per step means the die can hold a straight line, and every rest
 * pose is still an exactly known face.
 */

export interface Pose {
  q: Quaternion;
  pos: Vector3;
}

export interface Tumble {
  startQ: Quaternion;
  startPos: Vector3;
  /** World point that stays planted on the floor during the roll. */
  pivot: Vector3;
  axis: Vector3;
  angle: number;
  /** Duration multiplier relative to an edge roll (corner rolls travel further). */
  timeScale: number;
  corner: boolean;
  /** Face that will be on the ground when the tumble completes. */
  toBottom: number;
  fromBottom: number;
  /** Where the die's centre ends up. */
  endPos: Vector3;
  /**
   * Small sideways slide blended in over the roll to pull the die back onto its
   * line. Discrete faces alone wander up to ~0.4 units; this keeps paths straight.
   */
  drift: Vector3;
}

/** A straight line the die is trying to follow (set when the move direction changes). */
export interface PathLine {
  origin: Vector3;
  dir: Vector3;
}

export function restHeight(radius: number): number {
  return radius * INRADIUS_RATIO;
}

/** Faces reachable in one roll from `bottom`: 3 over edges, 6 over corners. */
export function rollTargets(bottom: number): { face: number; pivotVerts: number[]; corner: boolean }[] {
  const b = D20_FACES[bottom];
  const out: { face: number; pivotVerts: number[]; corner: boolean }[] = [];
  for (let i = 0; i < FACE_COUNT; i++) {
    if (i === bottom || i === b.opposite) continue;
    const shared = D20_FACES[i].vertexIds.filter((v) => b.vertexIds.includes(v));
    if (shared.length === 2) out.push({ face: i, pivotVerts: shared, corner: false });
    else if (shared.length === 1) out.push({ face: i, pivotVerts: shared, corner: true });
  }
  return out;
}

const _rq = new Quaternion();
const _v = new Vector3();
const _n = new Vector3();
const DOWN = new Vector3(0, -1, 0);

function makeTumble(pose: Pose, target: { face: number; pivotVerts: number[]; corner: boolean }, radius: number): Tumble {
  const pivot = new Vector3();
  for (const id of target.pivotVerts) {
    pivot.add(_v.copy(D20_VERTICES[id]).multiplyScalar(radius).applyQuaternion(pose.q).add(pose.pos));
  }
  pivot.divideScalar(target.pivotVerts.length);
  pivot.y = 0;

  // The rotation that lays the target face flat; its axis is horizontal and passes through the pivot.
  const nWorld = worldNormal(target.face, pose.q, _n);
  const rot = new Quaternion().setFromUnitVectors(nWorld, DOWN);
  const angle = 2 * Math.acos(Math.min(1, Math.abs(rot.w)));
  const axis = new Vector3(rot.x, rot.y, rot.z);
  if (axis.lengthSq() < 1e-12) axis.set(1, 0, 0);
  axis.normalize();
  if (rot.w < 0) axis.negate();

  const endPos = pose.pos.clone().sub(pivot).applyQuaternion(rot).add(pivot);
  endPos.y = restHeight(radius);
  return {
    startQ: pose.q.clone(),
    startPos: pose.pos.clone(),
    pivot,
    axis,
    angle,
    timeScale: angle / TUMBLE_ANGLE,
    corner: target.corner,
    toBottom: target.face,
    fromBottom: bottomFace(pose.q),
    endPos,
    drift: new Vector3(),
  };
}

/** Cost weights for choosing a roll: stay on the line, make progress, mild preference for edge rolls. */
const LATERAL_WEIGHT = 4;
const CORNER_PENALTY = 0.12;
/** Fraction of the remaining sideways error corrected per roll. */
const LINE_CORRECTION = 0.65;

/**
 * Plan the roll that best follows `dir` (and, if given, stays close to `line`).
 */
export function planTumble(pose: Pose, dir: Vector3, radius: number, line?: PathLine): Tumble {
  const d = new Vector3(dir.x, 0, dir.z);
  if (d.lengthSq() < 1e-8) d.set(0, 0, -1);
  d.normalize();
  const origin = line?.origin ?? pose.pos;
  const lineDir = line?.dir ?? d;

  const bottom = bottomFace(pose.q);
  let best: Tumble | null = null;
  let bestCost = Infinity;
  let fallback: Tumble | null = null;
  let fallbackDot = -Infinity;
  for (const t of rollTargets(bottom)) {
    const tumble = makeTumble(pose, t, radius);
    const dx = tumble.endPos.x - pose.pos.x;
    const dz = tumble.endPos.z - pose.pos.z;
    const forward = dx * d.x + dz * d.z;
    const len = Math.hypot(dx, dz) || 1;
    if (forward / len > fallbackDot) {
      fallbackDot = forward / len;
      fallback = tumble;
    }
    if (forward <= 0.05) continue;
    // Perpendicular distance of the landing point from the intended line.
    const ox = tumble.endPos.x - origin.x;
    const oz = tumble.endPos.z - origin.z;
    const lateral = Math.abs(ox * lineDir.z - oz * lineDir.x);
    const cost = lateral * LATERAL_WEIGHT - forward + (t.corner ? CORNER_PENALTY : 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = tumble;
    }
  }
  const chosen = best ?? fallback!;
  if (line && best) {
    const ox = chosen.endPos.x - origin.x;
    const oz = chosen.endPos.z - origin.z;
    const along = ox * lineDir.x + oz * lineDir.z;
    const ex = ox - lineDir.x * along;
    const ez = oz - lineDir.z * along;
    chosen.drift.set(-ex * LINE_CORRECTION, 0, -ez * LINE_CORRECTION);
    chosen.endPos.add(chosen.drift);
  }
  return chosen;
}

const _verts = D20_VERTICES;

/** Pose part-way through a tumble, t in [0, 1]. */
export function evaluateTumble(t: Tumble, progress: number, out: Pose, radius?: number): Pose {
  _rq.setFromAxisAngle(t.axis, t.angle * progress);
  out.q.copy(_rq).multiply(t.startQ);
  out.pos.copy(t.startPos).sub(t.pivot).applyQuaternion(_rq).add(t.pivot).addScaledVector(t.drift, progress);
  if (radius !== undefined && progress > 0 && progress < 1) {
    // Corner rolls can swing another corner through the floor: lift so nothing clips.
    let minY = Infinity;
    for (const v of _verts) minY = Math.min(minY, _v.copy(v).multiplyScalar(radius).applyQuaternion(out.q).y);
    const lowest = out.pos.y + minY;
    if (lowest < 0) out.pos.y -= lowest;
  }
  return out;
}

/**
 * Remove floating-point drift: makes the bottom face exactly flat and the die
 * exactly at rest height. Call after every completed tumble/flick.
 */
export function snapToRest(pose: Pose, radius: number): number {
  const bottom = bottomFace(pose.q);
  const n = worldNormal(bottom, pose.q, new Vector3());
  const fix = new Quaternion().setFromUnitVectors(n, DOWN);
  pose.q.premultiply(fix).normalize();
  pose.pos.y = restHeight(radius);
  return bottom;
}

/** Easing for tumbles: quick tip-over, settles at the end like weight landing. */
export function tumbleEase(x: number): number {
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}
