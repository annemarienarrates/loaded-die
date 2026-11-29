import * as THREE from 'three';

/** DOM text pinned to points in the 3D world (gate names, shop prices). */
export interface WorldLabel {
  el: HTMLElement;
  pos: THREE.Vector3;
  visible: boolean;
}

export class WorldLabels {
  private readonly layer: HTMLElement;
  private labels: WorldLabel[] = [];
  private readonly v = new THREE.Vector3();

  constructor(root: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'label-layer';
    root.appendChild(this.layer);
  }

  add(pos: THREE.Vector3, html: string, className = ''): WorldLabel {
    const el = document.createElement('div');
    el.className = `wlabel ${className}`;
    el.innerHTML = html;
    this.layer.appendChild(el);
    const l = { el, pos: pos.clone(), visible: true };
    this.labels.push(l);
    return l;
  }

  remove(l: WorldLabel) {
    l.el.remove();
    this.labels = this.labels.filter((x) => x !== l);
  }

  clear() {
    for (const l of this.labels) l.el.remove();
    this.labels = [];
  }

  set hidden(h: boolean) {
    this.layer.style.display = h ? 'none' : '';
  }

  update(camera: THREE.Camera, w: number, h: number) {
    for (const l of this.labels) {
      this.v.copy(l.pos).project(camera);
      const on = l.visible && this.v.z < 1 && Math.abs(this.v.x) < 1.2 && Math.abs(this.v.y) < 1.2;
      l.el.style.display = on ? '' : 'none';
      if (on) {
        l.el.style.transform = `translate(${((this.v.x + 1) / 2) * w}px, ${((1 - this.v.y) / 2) * h}px) translate(-50%, -100%)`;
      }
    }
  }
}
