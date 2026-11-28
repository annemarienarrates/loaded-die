import * as THREE from 'three';

/** Short-lived physical chunks for destroyed droids, sparks for hits. */
interface Chunk {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
  life: number;
}

export class Debris {
  private chunks: Chunk[] = [];
  private flashes: { light: THREE.PointLight; age: number; life: number; peak: number }[] = [];

  constructor(private readonly scene: THREE.Scene) {}

  burst(at: THREE.Vector3, material: THREE.Material, count: number, size: number, power = 5) {
    for (let i = 0; i < count; i++) {
      const s = size * (0.4 + Math.random() * 0.8);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(s, s * (0.4 + Math.random()), s * 0.6), material);
      mesh.position.copy(at).add(new THREE.Vector3().randomDirection().multiplyScalar(size));
      mesh.castShadow = true;
      this.scene.add(mesh);
      const vel = new THREE.Vector3().randomDirection().multiplyScalar(power * (0.4 + Math.random()));
      vel.y = Math.abs(vel.y) + power * 0.5;
      this.chunks.push({
        mesh,
        vel,
        spin: new THREE.Vector3().randomDirection().multiplyScalar(10),
        age: 0,
        life: 1.6 + Math.random() * 0.8,
      });
    }
  }

  flash(at: THREE.Vector3, color: number, intensity = 8, life = 0.25) {
    const light = new THREE.PointLight(color, intensity, 6, 2);
    light.position.copy(at);
    this.scene.add(light);
    this.flashes.push({ light, age: 0, life, peak: intensity });
  }

  update(dt: number) {
    for (const c of this.chunks) {
      c.age += dt;
      c.vel.y -= 16 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.spin.x * dt;
      c.mesh.rotation.y += c.spin.y * dt;
      if (c.mesh.position.y < 0.05) {
        c.mesh.position.y = 0.05;
        c.vel.multiplyScalar(0.45);
        c.vel.y = Math.abs(c.vel.y);
        c.spin.multiplyScalar(0.5);
      }
      c.mesh.scale.setScalar(Math.min(1, (c.life - c.age) / 0.4));
    }
    this.chunks = this.chunks.filter((c) => {
      if (c.age < c.life) return true;
      this.scene.remove(c.mesh);
      c.mesh.geometry.dispose();
      return false;
    });
    for (const f of this.flashes) {
      f.age += dt;
      f.light.intensity = f.peak * Math.max(0, 1 - f.age / f.life);
    }
    this.flashes = this.flashes.filter((f) => {
      if (f.age < f.life) return true;
      this.scene.remove(f.light);
      f.light.dispose();
      return false;
    });
  }
}
