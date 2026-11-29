import * as THREE from 'three';
import { CONFIG } from '../config';

/**
 * PIPS — the currency. Wrecked droids spill them; they drift to the die when it's
 * close, or on their own after a moment, so nobody has to hoover the floor.
 */
interface Pip {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  value: number;
}

export class Pickups {
  private pips: Pip[] = [];
  private readonly geo = new THREE.SphereGeometry(0.11, 12, 8);
  private readonly mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dc, emissiveIntensity: 1.4 });

  constructor(
    private readonly scene: THREE.Scene,
    private readonly onCollect: (value: number) => void,
  ) {}

  get count() {
    return this.pips.length;
  }

  /** Spill `total` pips' worth at a point (split into a handful of visible dots). */
  spill(at: THREE.Vector3, total: number) {
    if (total <= 0) return;
    const n = Math.min(8, Math.max(1, Math.round(total / 3)));
    let left = total;
    for (let i = 0; i < n; i++) {
      const value = i === n - 1 ? left : Math.floor(total / n);
      left -= value;
      const mesh = new THREE.Mesh(this.geo, this.mat);
      mesh.position.copy(at).setY(0.6);
      this.scene.add(mesh);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 6, 3 + Math.random() * 3, (Math.random() - 0.5) * 6);
      this.pips.push({ mesh, vel, age: 0, value });
    }
  }

  /** Pull everything to the die right now (room cleared). */
  collectAll() {
    for (const p of this.pips) p.age = Math.max(p.age, CONFIG.economy.pipAutoCollect);
  }

  update(dt: number, target: THREE.Vector3) {
    const cfg = CONFIG.economy;
    for (const p of this.pips) {
      p.age += dt;
      const to = new THREE.Vector3().subVectors(target, p.mesh.position);
      const dist = to.length();
      if (p.age > 0.45 && (dist < cfg.pipMagnetRange || p.age > cfg.pipAutoCollect)) {
        const speed = 6 + p.age * 10;
        p.vel.lerp(to.normalize().multiplyScalar(speed), Math.min(1, dt * 8));
      } else {
        p.vel.y -= 14 * dt;
        p.vel.x *= 1 - dt * 1.5;
        p.vel.z *= 1 - dt * 1.5;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.12) {
        p.mesh.position.y = 0.12;
        p.vel.y = Math.abs(p.vel.y) * 0.4;
      }
      if (dist < 0.7) {
        p.age = -1; // mark collected
        this.onCollect(p.value);
      }
    }
    this.pips = this.pips.filter((p) => {
      if (p.age >= 0) return true;
      this.scene.remove(p.mesh);
      return false;
    });
  }

  /** Bank everything still on the floor immediately (leaving a room). */
  flush() {
    for (const p of this.pips) this.onCollect(p.value);
    this.clear();
  }

  clear() {
    for (const p of this.pips) this.scene.remove(p.mesh);
    this.pips = [];
  }
}
