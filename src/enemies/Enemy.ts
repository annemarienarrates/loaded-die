import * as THREE from 'three';
import { CONFIG } from '../config';
import { Projectiles } from '../combat/Projectiles';
import { Debris } from '../fx/Debris';
import { Arena } from '../world/Arena';
import { EnemyHandle } from '../game/Encounter';

/** Everything a droid is allowed to touch. Keeps enemies decoupled from Game. */
export interface EnemyContext {
  scene: THREE.Scene;
  projectiles: Projectiles;
  debris: Debris;
  arena: Arena;
  playerPos: THREE.Vector3;
  playerRadius: number;
  /** Attempt to hit the die. Returns false if it was dodged / invulnerable. */
  hitPlayer(): boolean;
  shake(amount: number): void;
  /** Bring in reinforcements (normalised room coordinates). Bosses use this. */
  summon(type: string, u: number, v: number): void;
}

export const DROID = {
  metal: () => new THREE.MeshStandardMaterial({ color: 0x3b3e46, metalness: 0.85, roughness: 0.32 }),
  dark: () => new THREE.MeshStandardMaterial({ color: 0x16171b, metalness: 0.7, roughness: 0.5 }),
  eye: () => new THREE.MeshBasicMaterial({ color: 0x500000 }),
  telegraph: () =>
    new THREE.MeshBasicMaterial({
      color: 0xff2a1a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
};

class HealthBar {
  readonly group = new THREE.Group();
  private readonly fill: THREE.Mesh;
  private readonly lag: THREE.Mesh;
  private lagValue = 1;

  constructor(width: number) {
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 0.06, 0.16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.7, depthTest: false }),
    );
    const mk = (color: number) => {
      const g = new THREE.PlaneGeometry(width, 0.1);
      g.translate(width / 2, 0, 0); // scale from the left edge
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, depthTest: false }));
      m.position.x = -width / 2;
      return m;
    };
    this.lag = mk(0xffe0b0);
    this.fill = mk(0xd8322a);
    bg.renderOrder = 10;
    this.lag.renderOrder = 11;
    this.fill.renderOrder = 12;
    this.lag.position.z = this.fill.position.z = 0.001;
    this.group.add(bg, this.lag, this.fill);
  }

  set(frac: number, dt: number, camera: THREE.Camera) {
    this.fill.scale.x = Math.max(0.0001, frac);
    this.lagValue = Math.max(frac, this.lagValue - dt * 0.8);
    this.lag.scale.x = Math.max(0.0001, this.lagValue);
    this.group.quaternion.copy(camera.quaternion);
  }
}

export abstract class Enemy implements EnemyHandle {
  abstract readonly type: string;
  /** Turrets set this false: they don't get pushed around. */
  readonly movable: boolean = true;
  /** Bosses set this true: they show a screen-wide bar instead of a floating one. */
  readonly isBoss: boolean = false;
  readonly group = new THREE.Group();
  /** Parts that flash white on hit and go into the debris pile on death. */
  protected readonly body: THREE.MeshStandardMaterial[] = [];
  hp: number;
  alive = true;
  protected spawnLeft = CONFIG.enemies.spawnTime;
  private flash = 0;
  private readonly bar: HealthBar;

  constructor(
    protected readonly ctx: EnemyContext,
    x: number,
    z: number,
    public maxHp: number,
    readonly radius: number,
    barHeight: number,
  ) {
    this.hp = maxHp;
    this.group.position.set(x, 0, z);
    this.bar = new HealthBar(Math.max(0.9, radius * 1.6));
    this.bar.group.position.y = barHeight;
    this.group.add(this.bar.group);
    ctx.scene.add(this.group);
    ctx.debris.flash(new THREE.Vector3(x, 0.5, z), 0x8a40ff, 10, 0.6);
  }

  get pos(): THREE.Vector3 {
    return this.group.position;
  }

  get spawning(): boolean {
    return this.spawnLeft > 0;
  }

  protected mat<T extends THREE.MeshStandardMaterial>(m: T): T {
    this.body.push(m);
    return m;
  }

  protected toPlayer(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.ctx.playerPos.x - this.pos.x, 0, this.ctx.playerPos.z - this.pos.z);
  }

  protected faceToward(dir: THREE.Vector3, dt: number, rate = 8, node: THREE.Object3D = this.group) {
    if (dir.lengthSq() < 1e-6) return;
    const target = Math.atan2(dir.x, dir.z);
    let d = target - node.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    node.rotation.y += d * Math.min(1, dt * rate);
  }

  /** Returns true if this hit destroyed the droid. */
  takeDamage(amount: number): boolean {
    if (!this.alive) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.flash = 1;
    if (this.hp <= 0) {
      this.destroy();
      return true;
    }
    return false;
  }

  /** Scale health for harder levels. Call right after spawning. */
  applyDifficulty(k: number) {
    this.maxHp = Math.max(1, Math.round(this.maxHp * k));
    this.hp = this.maxHp;
  }

  /** Bosses hide the floating bar (they get a big one on the HUD). */
  protected hideBar() {
    this.bar.group.visible = false;
  }

  update(dt: number, camera: THREE.Camera) {
    if (!this.alive) return;
    if (this.spawnLeft > 0) {
      this.spawnLeft -= dt;
      const t = 1 - Math.max(0, this.spawnLeft) / CONFIG.enemies.spawnTime;
      const e = 1 - Math.pow(1 - t, 3);
      this.group.scale.setScalar(0.2 + 0.8 * e);
      this.group.position.y = -1.2 * (1 - e);
    } else {
      this.group.scale.setScalar(1);
      this.group.position.y = 0;
      this.think(dt);
      this.ctx.arena.clamp(this.pos, this.radius + 0.2);
    }
    this.flash = Math.max(0, this.flash - dt * 7);
    for (const m of this.body) {
      m.emissive.setRGB(this.flash, this.flash, this.flash);
    }
    this.bar.set(this.hp / this.maxHp, dt, camera);
    // Keep the bar upright even though the body rotates.
    this.bar.group.quaternion.premultiply(this.group.quaternion.clone().invert());
  }

  protected abstract think(dt: number): void;

  protected destroy() {
    this.alive = false;
    for (const m of this.body) m.emissive.setRGB(0, 0, 0);
    const centre = this.pos.clone().setY(this.radius);
    this.ctx.debris.burst(centre, this.body[0] ?? DROID.metal(), 10 + Math.round(this.radius * 8), this.radius * 0.45, 6);
    this.ctx.debris.flash(centre, 0xffa040, 12, 0.35);
    this.ctx.shake(0.25);
    this.dispose();
  }

  dispose() {
    this.alive = false;
    this.ctx.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
