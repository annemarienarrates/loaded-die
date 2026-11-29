import * as THREE from 'three';
import { flatDistance, inArc } from '../combat/hit';
import { Projectile } from '../combat/Projectiles';
import { Brute } from './Brute';
import { Enemy, EnemyContext } from './Enemy';
import { Hunter } from './Hunter';
import { Turret } from './Turret';

/**
 * Registry of droid types. Adding a new droid = write a class extending Enemy,
 * add one line here, then reference its key in an encounter's wave list.
 */
export const ENEMY_TYPES: Record<string, (ctx: EnemyContext, x: number, z: number) => Enemy> = {
  hunter: (c, x, z) => new Hunter(c, x, z),
  turret: (c, x, z) => new Turret(c, x, z),
  brute: (c, x, z) => new Brute(c, x, z),
};

export class EnemyManager {
  private list: Enemy[] = [];

  constructor(
    private readonly ctx: EnemyContext,
    private readonly onDamaged: (e: Enemy, amount: number, killed: boolean) => void,
  ) {}

  get context(): EnemyContext {
    return this.ctx;
  }

  get all(): readonly Enemy[] {
    return this.list;
  }

  spawn(type: string, x: number, z: number, difficulty = 1): Enemy {
    const make = ENEMY_TYPES[type];
    if (!make) throw new Error(`Unknown enemy type "${type}"`);
    const e = make(this.ctx, x, z);
    if (difficulty !== 1) e.applyDifficulty(difficulty);
    this.list.push(e);
    return e;
  }

  /** Add an already-built enemy (bosses take extra constructor arguments). */
  add<T extends Enemy>(e: T): T {
    this.list.push(e);
    return e;
  }

  get boss(): Enemy | undefined {
    return this.list.find((e) => e.isBoss && e.alive);
  }

  update(dt: number, camera: THREE.Camera) {
    for (const e of this.list) e.update(dt, camera);
    this.separate();
    this.list = this.list.filter((e) => e.alive);
  }

  /** Melee swing: damages every droid in the arc. */
  melee(origin: THREE.Vector3, dir: THREE.Vector3, range: number, arcRad: number, damage: number): number {
    let hits = 0;
    for (const e of this.list) {
      if (!e.alive) continue;
      if (inArc(origin, dir, e.pos, e.radius, range, arcRad)) {
        this.damage(e, damage);
        hits++;
      }
    }
    return hits;
  }

  /** Player projectile vs droids. Returns true if it hit something (and is consumed). */
  projectileHit(p: Projectile): boolean {
    for (const e of this.list) {
      if (!e.alive) continue;
      if (flatDistance(p.mesh.position, e.pos) <= e.radius + p.radius) {
        this.damage(e, p.damage);
        return true;
      }
    }
    return false;
  }

  /** Deal damage through the normal path (damage numbers, pips, kill tracking). */
  damage(e: Enemy, amount: number) {
    const killed = e.takeDamage(amount);
    this.onDamaged(e, amount, killed);
  }

  /** Keep droids from stacking on each other or on top of the die. */
  private separate() {
    const pp = this.ctx.playerPos;
    for (let i = 0; i < this.list.length; i++) {
      const a = this.list[i];
      if (!a.alive || a.spawning) continue;
      for (let j = i + 1; j < this.list.length; j++) {
        const b = this.list[j];
        if (!b.alive || b.spawning) continue;
        this.push(a, b.pos, b.radius, b.movable ? 0.5 : 1, b);
      }
      if (a.movable) {
        const dx = a.pos.x - pp.x;
        const dz = a.pos.z - pp.z;
        const d = Math.hypot(dx, dz);
        const min = a.radius + this.ctx.playerRadius * 0.9;
        if (d < min && d > 1e-4) {
          a.pos.x += (dx / d) * (min - d);
          a.pos.z += (dz / d) * (min - d);
        }
      }
    }
  }

  private push(a: Enemy, bp: THREE.Vector3, br: number, aShare: number, b: Enemy) {
    const dx = a.pos.x - bp.x;
    const dz = a.pos.z - bp.z;
    const d = Math.hypot(dx, dz);
    const min = a.radius + br;
    if (d >= min || d < 1e-4) return;
    const overlap = min - d;
    const nx = dx / d;
    const nz = dz / d;
    if (a.movable) {
      const s = b.movable ? aShare : 1;
      a.pos.x += nx * overlap * s;
      a.pos.z += nz * overlap * s;
    }
    if (b.movable) {
      const s = a.movable ? 1 - aShare : 1;
      b.pos.x -= nx * overlap * s;
      b.pos.z -= nz * overlap * s;
    }
  }

  clear() {
    for (const e of this.list) e.dispose();
    this.list = [];
  }
}
