import * as THREE from 'three';
import { CONFIG } from '../config';
import { BOSS_ADDS } from '../game/encounters';
import { DROID, Enemy, EnemyContext } from './Enemy';

/**
 * BOSS — THE ARBITER. A hovering orb of black metal with a single eye and a
 * spinning halo of gun-pods. It judged every die in the land. Attacks, each with
 * a tell:
 *   NOVA   halo spins up and burns red → a ring of bolts with a gap to slip through
 *          (two staggered rings below half health).
 *   SLAM   a red circle locks onto you and fills → it drops out of the sky there.
 *   VOLLEY eye charges, a line locks on → three quick aimed bolts.
 * At 60% and 30% health it summons hunters.
 */
type AState = 'intro' | 'drift' | 'nova' | 'slam' | 'volley' | 'recover';
const ATTACKS: AState[] = ['nova', 'volley', 'slam'];

export class Arbiter extends Enemy {
  readonly type = 'arbiter';
  readonly isBoss = true;
  readonly name: string;
  private state: AState = 'intro';
  private timer = 1.2;
  private attackIndex = 0;
  private t = 0;
  private shotsLeft = 0;
  private novaSecond = false;
  private summoned = new Set<number>();
  private readonly orb = new THREE.Group();
  private readonly halo = new THREE.Group();
  private readonly haloMat: THREE.MeshStandardMaterial;
  private readonly irisMat: THREE.MeshBasicMaterial;
  private readonly eye: THREE.Mesh;
  private readonly zone: THREE.Mesh;
  private readonly zoneMat: THREE.MeshBasicMaterial;
  private readonly fill: THREE.Mesh;
  private readonly fillMat: THREE.MeshBasicMaterial;
  private readonly line: THREE.Line;
  private readonly lineMat: THREE.LineBasicMaterial;
  private readonly slamTarget = new THREE.Vector3();
  private readonly slamFrom = new THREE.Vector3();
  private haloSpin = 0.6;
  private height: number = CONFIG.boss.hoverHeight;
  private readonly cfg = CONFIG.boss;

  constructor(ctx: EnemyContext, x: number, z: number, health: number, name: string) {
    super(ctx, x, z, health, CONFIG.boss.radius, 5);
    this.name = name;
    this.hideBar();
    const metal = this.mat(new THREE.MeshPhysicalMaterial({ color: 0x1c1d22, metalness: 0.9, roughness: 0.25, clearcoat: 0.8 }));
    const dark = this.mat(DROID.dark());
    this.haloMat = this.mat(new THREE.MeshStandardMaterial({ color: 0x2a2630, metalness: 0.8, roughness: 0.3, emissive: 0x000000 }));
    this.irisMat = new THREE.MeshBasicMaterial({ color: 0x600000 });

    const core = new THREE.Mesh(new THREE.SphereGeometry(1.3, 48, 32), metal);
    // Seams: thin dark bands around the orb.
    for (const tilt of [0, Math.PI / 2]) {
      const seam = new THREE.Mesh(new THREE.TorusGeometry(1.31, 0.035, 8, 64), dark);
      seam.rotation.set(Math.PI / 2, tilt, 0);
      this.orb.add(seam);
    }
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.62, 32, 24), dark);
    socket.position.set(0, 0.1, 0.95);
    this.eye = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), this.irisMat);
    this.eye.position.set(0, 0.1, 1.2);
    const lid = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 10, 32), metal);
    lid.position.set(0, 0.1, 1.27);
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(0.6, 1.6, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x8a50ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    tail.rotation.x = Math.PI;
    tail.position.y = -1.6;
    core.castShadow = true;
    this.orb.add(core, socket, this.eye, lid, tail);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.09, 12, 96), this.haloMat);
    ring.rotation.x = Math.PI / 2;
    this.halo.add(ring);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 16), metal);
      pod.position.set(Math.cos(a) * 2.1, 0, Math.sin(a) * 2.1);
      const podEye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), this.irisMat);
      podEye.position.set(Math.cos(a) * 2.38, 0, Math.sin(a) * 2.38);
      pod.castShadow = true;
      this.halo.add(pod, podEye);
    }
    this.halo.rotation.z = 0.18;
    this.orb.add(this.halo);
    this.orb.position.y = this.height;
    this.group.add(this.orb);

    this.zoneMat = DROID.telegraph();
    this.zone = new THREE.Mesh(new THREE.CircleGeometry(this.cfg.slamRadius, 64).rotateX(-Math.PI / 2), this.zoneMat);
    this.fillMat = DROID.telegraph();
    this.fill = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2), this.fillMat);
    this.lineMat = new THREE.LineBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0 });
    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), this.lineMat);
    ctx.scene.add(this.zone, this.fill, this.line);
  }

  get phase2(): boolean {
    return this.hp / this.maxHp <= 0.5;
  }

  private windup(base: number): number {
    return base * (this.phase2 ? this.cfg.windupScalePhase2 : 1);
  }

  protected think(dt: number) {
    this.t += dt;
    this.timer -= dt;
    const to = this.toPlayer();
    const dist = to.length();
    this.zoneMat.opacity = 0;
    this.fillMat.opacity = 0;
    this.lineMat.opacity = 0;
    this.haloMat.emissive.setRGB(0, 0, 0);

    // Reinforcements.
    for (const [i, frac] of [0.6, 0.3].entries()) {
      if (this.hp / this.maxHp <= frac && !this.summoned.has(i)) {
        this.summoned.add(i);
        for (const a of BOSS_ADDS) this.ctx.summon(a.type, a.x, a.z);
      }
    }

    if (this.state !== 'slam') {
      this.faceToward(to, dt, 3);
      this.height += (this.cfg.hoverHeight - this.height) * Math.min(1, dt * 3);
    }
    this.orb.position.y = this.height + Math.sin(this.t * 1.6) * 0.15;
    this.halo.rotation.y += this.haloSpin * dt;
    this.haloSpin += (0.6 - this.haloSpin) * Math.min(1, dt * 2);
    this.irisMat.color.setRGB(0.4, 0, 0);

    switch (this.state) {
      case 'intro':
        if (this.timer <= 0) this.toDrift();
        break;

      case 'drift': {
        // Keep a fighting distance; strafe slowly.
        const want = this.cfg.keepDistance;
        const dir = to.clone().normalize();
        const side = new THREE.Vector3(-dir.z, 0, dir.x);
        const move = dir.multiplyScalar(dist > want + 1 ? 1 : dist < want - 1 ? -1 : 0).addScaledVector(side, 0.5);
        this.pos.addScaledVector(move, this.cfg.speed * dt);
        if (this.timer <= 0) this.startAttack();
        break;
      }

      case 'nova': {
        const p = 1 - this.timer / this.windup(1.0);
        this.haloSpin = 0.6 + p * 9;
        this.haloMat.emissive.setRGB(p * 1.2, p * 0.15, 0);
        if (this.timer <= 0) {
          this.fireNova(this.novaSecond ? 0.5 : 0);
          if (this.phase2 && !this.novaSecond) {
            this.novaSecond = true;
            this.timer = 0.45;
          } else {
            this.novaSecond = false;
            this.toRecover(0.8);
          }
        }
        break;
      }

      case 'volley': {
        const eyeW = this.eye.getWorldPosition(new THREE.Vector3());
        if (this.shotsLeft === this.cfg.volleyShots) {
          const p = 1 - this.timer / this.windup(0.9);
          this.irisMat.color.setRGB(0.4 + 0.6 * p, 0.2 * p, 0);
          this.lineMat.opacity = 0.2 + 0.6 * p;
          this.line.geometry.setFromPoints([eyeW, this.ctx.playerPos]);
        }
        if (this.timer <= 0) {
          this.fireBolt(eyeW, this.ctx.playerPos, 12, 0.24);
          this.shotsLeft--;
          this.timer = 0.28;
          if (this.shotsLeft <= 0) this.toRecover(0.9);
        }
        break;
      }

      case 'slam': {
        const total = this.windup(this.cfg.slamWindup);
        const p = Math.min(1, 1 - this.timer / total);
        this.zone.position.set(this.slamTarget.x, 0.025, this.slamTarget.z);
        this.fill.position.set(this.slamTarget.x, 0.03, this.slamTarget.z);
        this.zoneMat.opacity = 0.12 + 0.15 * p;
        this.fillMat.opacity = 0.75;
        this.fill.scale.setScalar(Math.max(0.05, p * this.cfg.slamRadius));
        // Rise, glide over the target, then drop.
        const e = p < 0.8 ? p / 0.8 : 1;
        this.pos.lerpVectors(this.slamFrom, this.slamTarget, e);
        this.height = p < 0.8 ? this.cfg.hoverHeight + Math.sin(e * Math.PI * 0.5) * 3 : this.cfg.hoverHeight + 3 - ((p - 0.8) / 0.2) * (3 + this.cfg.hoverHeight - 1.6);
        if (this.timer <= 0) this.landSlam();
        break;
      }

      case 'recover':
        if (this.timer <= 0) this.toDrift();
        break;
    }
  }

  private toDrift() {
    this.state = 'drift';
    this.timer = this.phase2 ? 1.0 : 1.6;
  }

  private toRecover(t: number) {
    this.state = 'recover';
    this.timer = t;
  }

  private startAttack() {
    const next = ATTACKS[this.attackIndex++ % ATTACKS.length];
    this.state = next;
    if (next === 'nova') this.timer = this.windup(1.0);
    if (next === 'volley') {
      this.timer = this.windup(0.9);
      this.shotsLeft = this.cfg.volleyShots;
    }
    if (next === 'slam') {
      this.timer = this.windup(this.cfg.slamWindup);
      this.slamTarget.set(this.ctx.playerPos.x, 0, this.ctx.playerPos.z);
      this.ctx.arena.clamp(this.slamTarget, this.radius + 0.5);
      this.slamFrom.copy(this.pos);
    }
  }

  private fireNova(offset: number) {
    const n = this.cfg.novaBolts;
    const gapAt = Math.floor(Math.random() * n);
    const from = this.pos.clone().setY(1.0);
    for (let i = 0; i < n; i++) {
      // Leave a 3-bolt gap to slip through.
      const d = (i - gapAt + n) % n;
      if (d === 0 || d === 1 || d === n - 1) continue;
      const a = ((i + offset) / n) * Math.PI * 2;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const start = from.clone().addScaledVector(dir, 2);
      this.fireBolt(start, start.clone().add(dir), this.cfg.novaSpeed, 0.24);
    }
    this.ctx.shake(0.2);
    this.ctx.debris.flash(from, 0xff4a2a, 12, 0.3);
  }

  private fireBolt(from: THREE.Vector3, to: THREE.Vector3, speed: number, radius: number) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff5a2a }));
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.6, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2a10, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    mesh.add(glow);
    mesh.position.copy(from);
    const dir = to.clone().sub(from);
    this.ctx.projectiles.add({
      team: 'enemy',
      mesh,
      vel: dir.normalize().multiplyScalar(speed),
      radius,
      damage: 1,
      lifetime: 5,
    });
  }

  private landSlam() {
    this.height = 1.6;
    this.ctx.shake(0.8);
    this.ctx.debris.flash(this.pos.clone().setY(0.5), 0xff6a3a, 18, 0.35);
    this.ctx.debris.burst(this.pos.clone().setY(0.3), DROID.dark(), 10, 0.35, 5);
    const d = Math.hypot(this.ctx.playerPos.x - this.pos.x, this.ctx.playerPos.z - this.pos.z);
    if (d < this.cfg.slamRadius + this.ctx.playerRadius * 0.4) this.ctx.hitPlayer();
    this.toRecover(this.phase2 ? 1.0 : 1.5); // grounded and open: punish it
  }

  protected destroy() {
    const at = this.pos.clone().setY(this.height);
    for (let i = 0; i < 4; i++) this.ctx.debris.burst(at, DROID.metal(), 10, 0.5, 9);
    this.ctx.debris.flash(at, 0xb05cff, 30, 0.8);
    this.ctx.shake(1);
    super.destroy();
  }

  dispose() {
    this.ctx.scene.remove(this.zone, this.fill, this.line);
    this.zone.geometry.dispose();
    this.fill.geometry.dispose();
    this.line.geometry.dispose();
    super.dispose();
  }
}
