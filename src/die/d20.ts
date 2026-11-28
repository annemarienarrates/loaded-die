import { Quaternion, Vector3 } from 'three';

/**
 * Canonical D20 (regular icosahedron) data in die-local space, unit circumradius.
 * Pure data + math. No rendering. This is the single source of truth for faces,
 * numbers, adjacency and orientation queries.
 */

export interface D20Face {
  index: number;
  /** Fixed original number printed on this face. Never changes. */
  number: number;
  /** Corner positions (unit circumradius), counter-clockwise seen from outside. */
  vertices: [Vector3, Vector3, Vector3];
  /** Vertex indices into D20_VERTICES. */
  vertexIds: [number, number, number];
  /** Outward unit normal. */
  normal: Vector3;
  /** Face centroid (unit circumradius). */
  centroid: Vector3;
  /** Indices of the three faces sharing an edge with this one. */
  neighbors: number[];
  /** Index of the parallel face on the far side of the die. */
  opposite: number;
}

const PHI = (1 + Math.sqrt(5)) / 2;
export const UP = new Vector3(0, 1, 0);

function buildVertices(): Vector3[] {
  const raw: [number, number, number][] = [];
  for (const a of [-1, 1]) {
    for (const b of [-PHI, PHI]) {
      raw.push([0, a, b], [a, b, 0], [b, 0, a]);
    }
  }
  return raw.map(([x, y, z]) => new Vector3(x, y, z).normalize());
}

export const D20_VERTICES: Vector3[] = buildVertices();

/** Edge length for unit circumradius. */
export const EDGE_LENGTH = Math.min(
  ...D20_VERTICES.slice(1).map((v) => v.distanceTo(D20_VERTICES[0])),
);

/** Distance from centre to face centre for unit circumradius (~0.7947). */
export const INRADIUS_RATIO = 0.7946544722917661;

/** Interior dihedral angle of the icosahedron (~138.19°). */
export const DIHEDRAL = Math.acos(-Math.sqrt(5) / 3);
/** Rotation needed to tip from one face onto an edge-neighbour (~41.81°). */
export const TUMBLE_ANGLE = Math.PI - DIHEDRAL;

function buildRawFaces(): { ids: [number, number, number]; normal: Vector3; centroid: Vector3 }[] {
  const v = D20_VERTICES;
  const eps = 1e-4;
  const faces: { ids: [number, number, number]; normal: Vector3; centroid: Vector3 }[] = [];
  for (let i = 0; i < v.length; i++)
    for (let j = i + 1; j < v.length; j++)
      for (let k = j + 1; k < v.length; k++) {
        if (
          Math.abs(v[i].distanceTo(v[j]) - EDGE_LENGTH) < eps &&
          Math.abs(v[j].distanceTo(v[k]) - EDGE_LENGTH) < eps &&
          Math.abs(v[i].distanceTo(v[k]) - EDGE_LENGTH) < eps
        ) {
          const centroid = new Vector3().add(v[i]).add(v[j]).add(v[k]).divideScalar(3);
          const normal = centroid.clone().normalize();
          const cross = new Vector3()
            .subVectors(v[j], v[i])
            .cross(new Vector3().subVectors(v[k], v[i]));
          const ids: [number, number, number] = cross.dot(normal) > 0 ? [i, j, k] : [i, k, j];
          faces.push({ ids, normal, centroid });
        }
      }
  return faces;
}

/**
 * Fixed numbering. Faces are ordered deterministically (top to bottom, then by
 * azimuth); the first face of each opposite pair met in that order takes the next
 * value below and its opposite takes 21 − value, so opposite faces always sum to 21
 * like a real D20. Frozen by a unit test so it can never silently change.
 */
const FIRST_OF_PAIR_VALUES = [20, 8, 14, 2, 17, 11, 5, 15, 9, 3];

function buildFaces(): D20Face[] {
  const raw = buildRawFaces();
  const n = raw.length;

  const opposite = raw.map((f) => raw.findIndex((g) => g.normal.dot(f.normal) < -0.9999));
  const neighbors = raw.map((f, i) =>
    raw
      .map((g, j) => ({ j, shared: g.ids.filter((id) => f.ids.includes(id)).length }))
      .filter(({ j, shared }) => j !== i && shared === 2)
      .map(({ j }) => j),
  );

  const order = [...Array(n).keys()].sort((a, b) => {
    const ya = raw[a].centroid.y;
    const yb = raw[b].centroid.y;
    if (Math.abs(ya - yb) > 1e-4) return yb - ya;
    return (
      Math.atan2(raw[a].centroid.z, raw[a].centroid.x) - Math.atan2(raw[b].centroid.z, raw[b].centroid.x)
    );
  });

  const numbers = new Array<number>(n).fill(0);
  let next = 0;
  for (const i of order) {
    if (numbers[i] !== 0) continue;
    const value = FIRST_OF_PAIR_VALUES[next++];
    numbers[i] = value;
    numbers[opposite[i]] = 21 - value;
  }

  return raw.map((f, i) => ({
    index: i,
    number: numbers[i],
    vertexIds: f.ids,
    vertices: f.ids.map((id) => D20_VERTICES[id].clone()) as [Vector3, Vector3, Vector3],
    normal: f.normal,
    centroid: f.centroid,
    neighbors: neighbors[i],
    opposite: opposite[i],
  }));
}

export const D20_FACES: readonly D20Face[] = buildFaces();
export const FACE_COUNT = D20_FACES.length;

export function faceByNumber(num: number): D20Face {
  const f = D20_FACES.find((face) => face.number === num);
  if (!f) throw new Error(`No face numbered ${num}`);
  return f;
}

const _n = new Vector3();

/** World-space normal of a face for a given die orientation. */
export function worldNormal(face: number, q: Quaternion, out = new Vector3()): Vector3 {
  return out.copy(D20_FACES[face].normal).applyQuaternion(q);
}

/** Face pointing most directly upward — the face a player "reads". */
export function topFace(q: Quaternion): number {
  let best = 0;
  let bestDot = -Infinity;
  for (let i = 0; i < FACE_COUNT; i++) {
    const d = worldNormal(i, q, _n).y;
    if (d > bestDot) {
      bestDot = d;
      best = i;
    }
  }
  return best;
}

/** Face resting on (or nearest to) the ground. */
export function bottomFace(q: Quaternion): number {
  return D20_FACES[topFace(q)].opposite;
}

/** Orientation that puts `face` exactly on top, preserving as much of `from` as possible. */
export function orientationWithFaceUp(face: number, from: Quaternion, out = new Quaternion()): Quaternion {
  const current = worldNormal(face, from, new Vector3());
  const correction = new Quaternion().setFromUnitVectors(current, UP);
  return out.copy(correction).multiply(from).normalize();
}
