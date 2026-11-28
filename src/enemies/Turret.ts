import * as THREE from 'three';
import { CONFIG } from '../config';
import { DROID, Enemy, EnemyContext } from './Enemy';

/**
 * TURRET — stationary. Its eye charges and a targeting line locks onto the die,
 * then it fires a bolt at where the die was. Move sideways, or dodge through.
 */
export class Turret extends Enemy {
  readonly type = 'turret';
  readonly movable = false;
  private readonly head = new THREE.Group();
  private readonly eye: THREE.Mesh;
  private readonly eyeMat: THREE.MeshBasicMaterial;
  private readonly line: THREE.Line;
  private readonly lineMat: THREE.LineBasicMaterial;
  private timer = 1 + Math.random() * 1.2;
  private charging = 0;
  private readonly cfg = CONFIG.enemies.turret;

  constructor(ctx: EnemyContext, x: number, z: number) {
    super(ctx, x, z, CONFIG.enemies.turret.health, CONFIG.enemies.turret.radius, 2.3);
    const metal = this.mat(DROID.metal());
    const dark = this.mat(DROID.dark());
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 0.6, 8), dark);
    base.position.y = 0.3;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.5, 8), metal);
    neck.position.y = 0.8;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 16), metal);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.7, 10), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, -0.12, 0.5);
    this.eyeMat = DROID.eye();
    this.eye = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), this.eyeMat);
    this.eye.position.set(0, 0.12, 0.48);
    this.head.add(dome, barrel, this.eye);
    this.head.position.y = 1.4;
    for (const m of [base, neck, dome, barrel]) m.castShadow = true;
    this.group.add(base, neck, this.head);

    this.lineMat = new THREE.LineBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0 });
    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), this.lineMat);
    ctx.scene.add(this.line);
  }

  protected think(dt: number) {
    const to = this.toPlayer();
    this.faceToward(to, dt, 5, this.head);
    const eyeWorld = this.eye.getWorldPosition(new THREE.Vector3());

    if (this.charging > 0) {
      this.charging -= dt;
      const p = 1 - this.charging / this.cfg.telegraph;
      this.eyeMat.color.setRGB(0.3 + 0.7 * p, 0.25 * p, 0.1 * p);
      this.eye.scale.setScalar(1 + p * 0.9);
      this.lineMat.opacity = 0.15 + 0.65 * p;
      this.line.geometry.setFromPoints([eyeWorld, this.ctx.playerPos]);
      if (this.charging <= 0) this.fire(eyeWorld);
    } else {
      this.lineMat.opacity = 0;
      this.eyeMat.color.setRGB(0.3, 0, 0);
      this.eye.scale.setScalar(1);
      this.timer -= dt;
      if (this.timer <= 0) {
        this.charging = this.cfg.telegraph;
        this.timer = this.cfg.fireInterval;
      }
    }
  }

  private fire(from: THREE.Vector3) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(this.cfg.boltRadius, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xff4a2a }),
    );
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(this.cfg.boltRadius * 2, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2a10, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    mesh.add(glow);
    mesh.position.copy(from);
    const aim = this.ctx.playerPos.clone().sub(from).normalize();
    this.ctx.projectiles.add({
      team: 'enemy',
      mesh,
      vel: aim.multiplyScalar(this.cfg.boltSpeed),
      radius: this.cfg.boltRadius,
      damage: 1,
      lifetime: 4,
    });
    this.ctx.debris.flash(from, 0xff3a1a, 5, 0.15);
  }

  dispose() {
    this.ctx.scene.remove(this.line);
    this.line.geometry.dispose();
    super.dispose();
  }
}
