import * as THREE from 'three';

/** Floating damage numbers projected from world space onto the HUD layer. */
interface Pop {
  el: HTMLElement;
  pos: THREE.Vector3;
  age: number;
}

export class DamageNumbers {
  private readonly layer: HTMLElement;
  private pops: Pop[] = [];
  private readonly v = new THREE.Vector3();

  constructor(root: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'dmg-layer';
    root.appendChild(this.layer);
  }

  show(at: THREE.Vector3, value: number, big = false) {
    const el = document.createElement('div');
    el.className = `dmg${big ? ' big' : ''}`;
    el.textContent = String(value);
    this.layer.appendChild(el);
    this.pops.push({ el, pos: at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 1.2, 0)), age: 0 });
  }

  update(dt: number, camera: THREE.Camera, w: number, h: number) {
    for (const p of this.pops) {
      p.age += dt;
      p.pos.y += dt * 1.4;
      this.v.copy(p.pos).project(camera);
      const visible = this.v.z < 1;
      p.el.style.display = visible ? '' : 'none';
      p.el.style.transform = `translate(${((this.v.x + 1) / 2) * w}px, ${((1 - this.v.y) / 2) * h}px) translate(-50%, -50%)`;
      p.el.style.opacity = String(Math.min(1, (0.9 - p.age) / 0.3));
    }
    this.pops = this.pops.filter((p) => {
      if (p.age < 0.9) return true;
      p.el.remove();
      return false;
    });
  }

  clear() {
    for (const p of this.pops) p.el.remove();
    this.pops = [];
  }
}
