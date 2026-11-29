/**
 * Arena floor shapes as pure math (no rendering), so rooms can differ in layout
 * and every system (die, droids, pickups) agrees on where the edge is.
 */
export type ArenaShape =
  | { kind: 'circle'; radius: number }
  | { kind: 'rect'; width: number; depth: number };

export interface P {
  x: number;
  z: number;
}

/** Push a point back inside the floor, `margin` from the edge. */
export function clampToShape(s: ArenaShape, p: P, margin: number) {
  if (s.kind === 'circle') {
    const r = Math.hypot(p.x, p.z);
    const max = s.radius - margin;
    if (r > max) {
      p.x *= max / r;
      p.z *= max / r;
    }
  } else {
    const hx = s.width / 2 - margin;
    const hz = s.depth / 2 - margin;
    p.x = Math.max(-hx, Math.min(hx, p.x));
    p.z = Math.max(-hz, Math.min(hz, p.z));
  }
}

/** Remove the outward component of a move direction when near an edge. */
export function filterMoveForShape(s: ArenaShape, pos: P, dir: P, margin: number) {
  if (s.kind === 'circle') {
    const r = Math.hypot(pos.x, pos.z);
    if (r < s.radius - margin || r < 1e-6) return;
    const ox = pos.x / r;
    const oz = pos.z / r;
    const d = dir.x * ox + dir.z * oz;
    if (d > 0) {
      dir.x -= ox * d;
      dir.z -= oz * d;
    }
  } else {
    const hx = s.width / 2 - margin;
    const hz = s.depth / 2 - margin;
    if ((pos.x >= hx && dir.x > 0) || (pos.x <= -hx && dir.x < 0)) dir.x = 0;
    if ((pos.z >= hz && dir.z > 0) || (pos.z <= -hz && dir.z < 0)) dir.z = 0;
  }
}

/**
 * Map normalised coordinates (u, v in −1…1) into the floor, staying `inset`
 * (0…1) away from the edge. Lets one wave layout fit any room shape.
 */
export function mapNormalized(s: ArenaShape, u: number, v: number, inset = 0.78): P {
  if (s.kind === 'circle') {
    const len = Math.hypot(u, v);
    const k = len > 1 ? 1 / len : 1;
    return { x: u * k * s.radius * inset, z: v * k * s.radius * inset };
  }
  return { x: u * (s.width / 2) * inset, z: v * (s.depth / 2) * inset };
}

/** Where the die enters a room (the "south" side, nearest the camera). */
export function entryPoint(s: ArenaShape): P {
  return s.kind === 'circle' ? { x: 0, z: s.radius - 3 } : { x: 0, z: s.depth / 2 - 3 };
}

/** Positions for `n` exit gates on the far ("north") edge. */
export function exitPoints(s: ArenaShape, n: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1; // −1 … 1
    if (s.kind === 'circle') {
      const a = -Math.PI / 2 + t * 0.42;
      out.push({ x: Math.cos(a) * (s.radius - 1.4), z: Math.sin(a) * (s.radius - 1.4) });
    } else {
      out.push({ x: t * Math.min(5, s.width / 2 - 3), z: -s.depth / 2 + 1.4 });
    }
  }
  return out;
}
