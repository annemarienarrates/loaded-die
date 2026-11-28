/**
 * Pure hit-test helpers on the ground plane (x/z). No rendering, unit tested.
 */
export interface Flat {
  x: number;
  z: number;
}

export function flatDistance(a: Flat, b: Flat): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function circlesOverlap(a: Flat, ra: number, b: Flat, rb: number): boolean {
  return flatDistance(a, b) <= ra + rb;
}

/**
 * Is a round target inside a swing arc?
 * @param facing  unit-ish direction the swing is centred on
 * @param arcRad  total arc width in radians
 */
export function inArc(
  origin: Flat,
  facing: Flat,
  target: Flat,
  targetRadius: number,
  range: number,
  arcRad: number,
): boolean {
  const dx = target.x - origin.x;
  const dz = target.z - origin.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= targetRadius) return true;
  if (dist - targetRadius > range) return false;
  const fl = Math.hypot(facing.x, facing.z) || 1;
  const cos = (dx * facing.x + dz * facing.z) / (dist * fl);
  const angle = Math.acos(Math.max(-1, Math.min(1, cos)));
  const slack = Math.asin(Math.min(1, targetRadius / dist));
  return angle <= arcRad / 2 + slack;
}

/** Damage dealt by the sword: the active face number, scaled. Always at least 1. */
export function swordDamage(attackNumber: number, multiplier: number): number {
  return Math.max(1, Math.round(attackNumber * multiplier));
}
