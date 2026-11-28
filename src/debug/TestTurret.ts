import * as THREE from 'three';
import { CONFIG } from '../config';

/**
 * STAGE 1 TEST HAZARD — not a real enemy. A crude turret that telegraphs and fires
 * slow bolts so damage, face destruction and dodge invulnerability can be tested
 * in play. The real droid/enemy system replaces this in Stage 2.
 */
interface Bolt {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  passed: boolean;
}

export class TestTurret {
  readonly group = new THREE.Group();
  enabled = false;
  private head: THREE.Mesh;
  private eye: THREE.Mesh;
  private eyeMat: THREE.MeshBasicMaterial;
  private aimLine: THREE.Line;
  private timer = 1.5;
  private charging = 0;
  private bolts: Bolt[] = [];

  constructor(
    private readonly scene: THREE.Scene,
    position: THREE.Vector3,
  ) {
    const metal = new THREE.MeshStandardMaterial({ color: 0x3a3d44, metalness: 0.85, roughness: 0.35 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.95, 0.7, 8), metal);
    base.position.y = 0.35;
    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 16), metal);
    this.head.position.y = 1.15;
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0x400000 });
    this.eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), this.eyeMat);
    this.eye.position.set(0, 0, -0.5);
    this.head.add(this.eye);
    for (const m of [base, this.head]) m.castShadow = true;
    this.group.add(base, this.head);
    this.group.position.copy(position);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.aimLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0 }));
    scene.add(this.group, this.aimLine);
    this.setEnabled(false);
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    this.group.visible = on;
    this.aimLine.visible = on;
    this.timer = 1.2;
    this.charging = 0;
    if (!on) this.clearBolts();
  }

  clearBolts() {
    for (const b of this.bolts) this.scene.remove(b.mesh);
    this.bolts = [];
  }

  /**
   * @param tryHit called when a bolt overlaps the die; returns true if it landed
   *               (false = dodged through it, bolt continues).
   */
  update(dt: number, target: THREE.Vector3, hitRadius: number, tryHit: () => boolean) {
    if (!this.enabled) return;
    const eyeWorld = this.eye.getWorldPosition(new THREE.Vector3());
    this.head.lookAt(target.x, this.head.getWorldPosition(new THREE.Vector3()).y, target.z);
    this.head.rotateY(Math.PI); // eye is on -Z

    const cfg = CONFIG.debugHazard;
    if (this.charging > 0) {
      this.charging -= dt;
      const p = 1 - this.charging / cfg.telegraphTime;
      this.eyeMat.color.setRGB(0.3 + p * 0.7, p * 0.25, p * 0.1);
      this.eye.scale.setScalar(1 + p * 0.8);
      const lm = this.aimLine.material as THREE.LineBasicMaterial;
      lm.opacity = 0.15 + p * 0.6;
      this.aimLine.geometry.setFromPoints([eyeWorld, target]);
      if (this.charging <= 0) this.fire(eyeWorld, target);
    } else {
      this.timer -= dt;
      (this.aimLine.material as THREE.LineBasicMaterial).opacity = 0;
      this.eyeMat.color.setRGB(0.25, 0, 0);
      this.eye.scale.setScalar(1);
      if (this.timer <= 0) {
        this.charging = cfg.telegraphTime;
        this.timer = cfg.fireInterval;
      }
    }

    for (const b of this.bolts) {
      b.age += dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      if (!b.passed && b.mesh.position.distanceTo(target) < hitRadius + 0.25) {
        if (tryHit()) b.age = 99;
        else b.passed = true;
      }
    }
    this.bolts = this.bolts.filter((b) => {
      if (b.age < 4) return true;
      this.scene.remove(b.mesh);
      return false;
    });
  }

  private fire(from: THREE.Vector3, target: THREE.Vector3) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xff4a2a }),
    );
    mesh.add(new THREE.PointLight(0xff3a1a, 3, 4, 2));
    mesh.position.copy(from);
    const aim = target.clone().setY(target.y);
    const vel = aim.sub(from).normalize().multiplyScalar(CONFIG.debugHazard.projectileSpeed);
    this.scene.add(mesh);
    this.bolts.push({ mesh, vel, age: 0, passed: false });
  }
}
