import * as THREE from 'three';
import { CONFIG } from '../config';
import { DROID, Enemy, EnemyContext } from './Enemy';

/**
 * HUNTER — fast hovering droid. Chases, stops, pulls back with its visor
 * flaring while a red lane marks the lunge path, then lunges along that lane.
 * Dodge out of the lane, or dodge through it as it hits.
 */
type HState = 'chase' | 'windup' | 'lunge' | 'recover';

export class Hunter extends Enemy {
  readonly type = 'hunter';
  private state: HState = 'chase';
  private timer = 0;
  private readonly lungeDir = new THREE.Vector3();
  private struck = false;
  private readonly rig = new THREE.Group();
  private readonly visor: THREE.MeshBasicMaterial;
  private readonly lane: THREE.Mesh;
  private readonly laneMat: THREE.MeshBasicMaterial;
  private readonly blades: THREE.Mesh[] = [];
  private t = Math.random() * 10;
  private readonly cfg = CONFIG.enemies.hunter;

  constructor(ctx: EnemyContext, x: number, z: number) {
    super(ctx, x, z, CONFIG.enemies.hunter.health, CONFIG.enemies.hunter.radius, 1.75);
    const metal = this.mat(DROID.metal());
    const dark = this.mat(DROID.dark());
    this.visor = DROID.eye();

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16), metal);
    body.scale.set(1, 0.8, 1.15);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 8, 24, Math.PI * 0.9), this.visor);
    band.rotation.set(Math.PI / 2, 0, Math.PI * 0.05 + Math.PI * 0.5);
    band.position.y = 0.05;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.25, 0.6), dark);
    fin.position.set(0, 0.36, 0.1);
    const thruster = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.35, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x7a5cff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending }),
    );
    thruster.rotation.x = Math.PI;
    thruster.position.y = -0.45;
    for (const side of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.75), dark);
      blade.position.set(side * 0.42, -0.08, 0.35);
      blade.rotation.y = -side * 0.25;
      blade.castShadow = true;
      this.blades.push(blade);
      this.rig.add(blade);
    }
    for (const m of [body, fin]) m.castShadow = true;
    this.rig.add(body, band, fin, thruster);
    this.rig.position.y = 0.8;
    this.group.add(this.rig);

    this.laneMat = DROID.telegraph();
    const laneGeo = new THREE.PlaneGeometry(1.0, 1);
    laneGeo.rotateX(-Math.PI / 2);
    laneGeo.translate(0, 0.03, 0.5);
    this.lane = new THREE.Mesh(laneGeo, this.laneMat);
    ctx.scene.add(this.lane);
  }

  protected think(dt: number) {
    this.t += dt;
    const to = this.toPlayer();
    const dist = to.length();
    this.timer -= dt;
    this.rig.position.y = 0.8 + Math.sin(this.t * 4) * 0.06;
    this.rig.position.z = 0;
    this.laneMat.opacity = 0;

    switch (this.state) {
      case 'chase':
        this.faceToward(to, dt, 10);
        if (dist > this.cfg.attackRange * 0.85) {
          this.pos.addScaledVector(to.normalize(), this.cfg.speed * dt);
        } else {
          this.state = 'windup';
          this.timer = this.cfg.windup;
          this.lungeDir.copy(to).normalize();
        }
        this.visor.color.setRGB(0.35, 0, 0);
        break;

      case 'windup': {
        // Track the player for the first half, then commit.
        const p = 1 - this.timer / this.cfg.windup;
        if (p < 0.5) this.lungeDir.copy(to).normalize();
        this.faceToward(this.lungeDir, dt, 20);
        this.rig.position.z = -0.25 * p;
        this.visor.color.setRGB(0.4 + 0.6 * p, 0.1 * p, 0);
        this.showLane(p);
        if (this.timer <= 0) {
          this.state = 'lunge';
          this.timer = this.cfg.lungeTime;
          this.struck = false;
        }
        break;
      }

      case 'lunge':
        this.pos.addScaledVector(this.lungeDir, this.cfg.lungeSpeed * dt);
        this.visor.color.setRGB(1, 0.3, 0.1);
        this.rig.position.z = 0.2;
        if (!this.struck && dist < this.radius + this.ctx.playerRadius) {
          this.struck = true; // dodged or not, one lunge = one attempt
          if (this.ctx.hitPlayer()) this.ctx.shake(0.3);
        }
        if (this.timer <= 0) {
          this.state = 'recover';
          this.timer = this.cfg.recover;
        }
        break;

      case 'recover':
        this.visor.color.setRGB(0.15, 0, 0);
        if (this.timer <= 0) this.state = 'chase';
        break;
    }
  }

  private showLane(p: number) {
    const len = this.cfg.lungeSpeed * this.cfg.lungeTime + this.radius;
    this.lane.position.copy(this.pos);
    this.lane.rotation.y = Math.atan2(this.lungeDir.x, this.lungeDir.z);
    this.lane.scale.set(1, 1, len * Math.min(1, p * 1.6));
    this.laneMat.opacity = 0.15 + 0.35 * p;
  }

  dispose() {
    this.ctx.scene.remove(this.lane);
    this.lane.geometry.dispose();
    super.dispose();
  }
}
