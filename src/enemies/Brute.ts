import * as THREE from 'three';
import { CONFIG } from '../config';
import { DROID, Enemy, EnemyContext } from './Enemy';

/**
 * BRUTE — slow, heavy, tanky. Raises both fists while a red circle on the floor
 * fills from the centre; when the inner ring reaches the edge, it slams.
 * Get out of the circle, or dodge as the ring closes.
 */
type BState = 'chase' | 'windup' | 'recover';

export class Brute extends Enemy {
  readonly type = 'brute';
  private state: BState = 'chase';
  private timer = 0;
  private t = 0;
  private readonly torso = new THREE.Group();
  private readonly arms: THREE.Group[] = [];
  private readonly eyeMat: THREE.MeshBasicMaterial;
  private readonly zone: THREE.Mesh;
  private readonly zoneMat: THREE.MeshBasicMaterial;
  private readonly fillRing: THREE.Mesh;
  private readonly fillMat: THREE.MeshBasicMaterial;
  private wave: { mesh: THREE.Mesh; age: number } | null = null;
  private readonly cfg = CONFIG.enemies.brute;

  constructor(ctx: EnemyContext, x: number, z: number) {
    super(ctx, x, z, CONFIG.enemies.brute.health, CONFIG.enemies.brute.radius, 3.3);
    const metal = this.mat(DROID.metal());
    const dark = this.mat(DROID.dark());
    this.eyeMat = DROID.eye();

    // Rounded, heavy silhouette: an egg-shaped hull, dome head, capsule limbs, ball fists.
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.85, 32, 24), metal);
    hull.scale.set(1.05, 0.95, 0.85);
    const plate = new THREE.Mesh(new THREE.SphereGeometry(0.86, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.32), dark);
    plate.scale.set(1.06, 0.96, 0.86);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.08, 12, 40), dark);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1.05, 0.85, 1);
    belt.position.y = -0.35;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), dark);
    head.position.set(0, 0.72, 0.18);
    const visor = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 8, 24, Math.PI * 0.8), this.eyeMat);
    visor.rotation.set(0, 0, Math.PI * 0.1);
    visor.position.set(0, 0.8, 0.22);
    visor.rotation.x = -0.2;
    this.torso.add(hull, plate, belt, head, visor);
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.98, 0.3, 0);
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.38, 20, 16), dark);
      const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.75, 6, 14), metal);
      fore.position.y = -0.65;
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 18), dark);
      fist.scale.set(1, 0.9, 1.05);
      fist.position.y = -1.35;
      for (const m of [shoulder, fore, fist]) m.castShadow = true;
      arm.add(shoulder, fore, fist);
      this.arms.push(arm);
      this.torso.add(arm);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.5, 6, 14), dark);
      leg.position.set(side * 0.42, 0.5, 0);
      leg.castShadow = true;
      this.group.add(leg);
    }
    for (const m of [hull, plate, head]) m.castShadow = true;
    this.torso.position.y = 1.75;
    this.group.add(this.torso);

    this.zoneMat = DROID.telegraph();
    this.zone = new THREE.Mesh(new THREE.CircleGeometry(this.cfg.slamRadius, 48).rotateX(-Math.PI / 2), this.zoneMat);
    this.fillMat = DROID.telegraph();
    this.fillRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), this.fillMat);
    this.zone.position.y = 0.025;
    this.fillRing.position.y = 0.03;
    ctx.scene.add(this.zone, this.fillRing);
  }

  protected think(dt: number) {
    this.t += dt;
    const to = this.toPlayer();
    const dist = to.length();
    this.timer -= dt;
    this.zoneMat.opacity = 0;
    this.fillMat.opacity = 0;

    switch (this.state) {
      case 'chase': {
        this.faceToward(to, dt, 3);
        this.eyeMat.color.setRGB(0.35, 0, 0);
        const stride = Math.sin(this.t * 6);
        this.torso.position.y = 1.75 + Math.abs(stride) * 0.06;
        this.arms[0].rotation.x = stride * 0.3;
        this.arms[1].rotation.x = -stride * 0.3;
        if (dist > this.cfg.attackRange) {
          this.pos.addScaledVector(to.normalize(), this.cfg.speed * dt);
        } else {
          this.state = 'windup';
          this.timer = this.cfg.windup;
        }
        break;
      }
      case 'windup': {
        const p = 1 - Math.max(0, this.timer) / this.cfg.windup;
        for (const a of this.arms) a.rotation.x = -Math.PI * 0.85 * Math.min(1, p * 1.4);
        this.torso.position.y = 1.75 + p * 0.15;
        this.eyeMat.color.setRGB(0.4 + 0.6 * p, 0.15 * p, 0);
        this.zone.position.set(this.pos.x, 0.025, this.pos.z);
        this.fillRing.position.set(this.pos.x, 0.03, this.pos.z);
        this.zoneMat.opacity = 0.12 + 0.12 * p;
        this.fillMat.opacity = 0.7;
        this.fillRing.scale.setScalar(Math.max(0.05, p * this.cfg.slamRadius));
        if (this.timer <= 0) this.slam(dist);
        break;
      }
      case 'recover': {
        const p = Math.max(0, this.timer) / this.cfg.recover;
        for (const a of this.arms) a.rotation.x = -0.3 * p;
        this.torso.position.y = 1.75 - 0.25 * p;
        this.eyeMat.color.setRGB(0.15, 0, 0);
        if (this.timer <= 0) this.state = 'chase';
        break;
      }
    }

    if (this.wave) {
      this.wave.age += dt;
      const k = this.wave.age / 0.35;
      this.wave.mesh.scale.setScalar(0.3 + k * this.cfg.slamRadius);
      (this.wave.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 * (1 - k));
      if (k >= 1) this.clearWave();
    }
  }

  private slam(dist: number) {
    this.state = 'recover';
    this.timer = this.cfg.recover;
    for (const a of this.arms) a.rotation.x = 0;
    this.ctx.shake(0.55);
    this.ctx.debris.flash(this.pos.clone().setY(0.4), 0xff6a3a, 14, 0.3);
    this.clearWave();
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffa070, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    mesh.position.set(this.pos.x, 0.05, this.pos.z);
    this.ctx.scene.add(mesh);
    this.wave = { mesh, age: 0 };
    if (dist < this.cfg.slamRadius + this.ctx.playerRadius * 0.4) this.ctx.hitPlayer();
  }

  private clearWave() {
    if (!this.wave) return;
    this.ctx.scene.remove(this.wave.mesh);
    this.wave.mesh.geometry.dispose();
    this.wave = null;
  }

  dispose() {
    this.clearWave();
    this.ctx.scene.remove(this.zone, this.fillRing);
    this.zone.geometry.dispose();
    this.fillRing.geometry.dispose();
    super.dispose();
  }
}
