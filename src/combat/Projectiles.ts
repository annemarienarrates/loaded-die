import * as THREE from 'three';

/**
 * One projectile system for everything that flies: the sword's crescents and
 * droid bolts. Collision is decided by callbacks so this stays generic.
 */
export type Team = 'player' | 'enemy';

export interface Projectile {
  team: Team;
  mesh: THREE.Object3D;
  vel: THREE.Vector3;
  radius: number;
  damage: number;
  age: number;
  lifetime: number;
  dead: boolean;
  /** Objects this projectile already passed through (e.g. a dodging die). */
  ignored: Set<unknown>;
}

export class Projectiles {
  private list: Projectile[] = [];

  constructor(private readonly scene: THREE.Scene) {}

  add(p: Omit<Projectile, 'age' | 'dead' | 'ignored'>): Projectile {
    const full: Projectile = { ...p, age: 0, dead: false, ignored: new Set() };
    this.scene.add(p.mesh);
    this.list.push(full);
    return full;
  }

  /**
   * @param collide called for each live projectile after moving; return true to consume it.
   */
  update(dt: number, collide: (p: Projectile) => boolean) {
    for (const p of this.list) {
      p.age += dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.vel.lengthSq() > 0) {
        p.mesh.lookAt(p.mesh.position.clone().add(p.vel));
      }
      const fade = Math.min(1, (p.lifetime - p.age) / 0.15);
      p.mesh.scale.setScalar(Math.max(0.01, fade));
      if (p.age >= p.lifetime) p.dead = true;
      else if (collide(p)) p.dead = true;
    }
    this.list = this.list.filter((p) => {
      if (!p.dead) return true;
      this.scene.remove(p.mesh);
      p.mesh.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      return false;
    });
  }

  clear() {
    for (const p of this.list) p.dead = true;
    this.update(0, () => false);
  }
}
