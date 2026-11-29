import * as THREE from 'three';
import { Offer, OfferView } from '../game/shop';
import { WorldLabel, WorldLabels } from '../ui/WorldLabels';

/**
 * A stone pedestal holding one offer, with a slowly turning token above it.
 * Roll up to it and press Interact (E / Y) to take it.
 */
const ICON_COLOR: Record<Offer['kind'], number> = {
  repair: 0xf4ecd8,
  upgrade: 0xffb347,
  'gift-pips': 0xffffff,
  'gift-face': 0xf4ecd8,
};

function iconFor(o: Offer): THREE.Object3D {
  const glow = new THREE.MeshStandardMaterial({ color: 0x15151a, emissive: ICON_COLOR[o.kind], emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.3 });
  const g = new THREE.Group();
  if (o.kind === 'repair' || o.kind === 'gift-face') {
    // A single D20 face.
    const tri = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 3), glow);
    tri.rotation.x = Math.PI / 2;
    g.add(tri);
  } else if (o.kind === 'gift-pips') {
    for (let i = 0; i < 7; i++) {
      const pip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), glow);
      const a = (i / 7) * Math.PI * 2;
      pip.position.set(Math.cos(a) * 0.28, Math.sin(i * 1.7) * 0.12, Math.sin(a) * 0.28);
      g.add(pip);
    }
  } else if (o.id === 'sword_edge') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.8, 0.03), glow);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.05), glow);
    guard.position.y = -0.3;
    g.add(blade, guard);
  } else if (o.id === 'shockwave') {
    for (const r of [0.18, 0.32, 0.46]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 6, 32), glow);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
    }
  } else {
    // Dodge upgrades: a small tumbling D20.
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), glow));
  }
  return g;
}

export class Pedestal {
  readonly group = new THREE.Group();
  private readonly icon: THREE.Object3D;
  private readonly label: WorldLabel;
  private readonly ring: THREE.Mesh;
  private readonly ringMat: THREE.MeshBasicMaterial;
  taken = false;
  private t = Math.random() * 6;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly labels: WorldLabels,
    readonly offer: Offer,
    pos: { x: number; z: number },
  ) {
    const stone = new THREE.MeshStandardMaterial({ color: 0x1d1c21, roughness: 0.7, metalness: 0.2 });
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 1.0, 6), stone);
    column.position.y = 0.5;
    column.castShadow = column.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 6), stone);
    cap.position.y = 1.05;
    this.icon = iconFor(offer);
    this.icon.position.y = 1.75;
    this.ringMat = new THREE.MeshBasicMaterial({ color: ICON_COLOR[offer.kind], transparent: true, opacity: 0.25, depthWrite: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.18, 48).rotateX(-Math.PI / 2), this.ringMat);
    this.ring.position.y = 0.02;
    this.group.add(column, cap, this.icon, this.ring);
    this.group.position.set(pos.x, 0, pos.z);
    scene.add(this.group);
    this.label = labels.add(new THREE.Vector3(pos.x, 2.35, pos.z), '', 'offer');
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  near(p: THREE.Vector3, range = 1.8): boolean {
    return !this.taken && Math.hypot(p.x - this.position.x, p.z - this.position.z) < range;
  }

  render(view: OfferView, highlighted: boolean) {
    if (this.taken) return;
    const price = view.price > 0 ? `<span class="price">◆ ${view.price}</span>` : '<span class="price free">FREE</span>';
    // Full details only on the pedestal you're standing at; the rest stay compact.
    this.label.el.innerHTML = highlighted ? `<b>${view.title}</b><small>${view.detail}</small>${price}` : `<b>${view.title}</b>${price}`;
    this.label.el.classList.toggle('blocked', !!view.blocked);
    this.label.el.classList.toggle('hot', highlighted);
    this.ringMat.opacity = highlighted ? 0.7 : 0.22;
  }

  take() {
    this.taken = true;
    this.icon.visible = false;
    this.ring.visible = false;
    this.label.el.innerHTML = '<small>taken</small>';
    this.label.el.classList.add('sold');
  }

  update(dt: number) {
    this.t += dt;
    this.icon.rotation.y += dt * 1.2;
    this.icon.position.y = 1.75 + Math.sin(this.t * 2) * 0.08;
  }

  dispose() {
    this.scene.remove(this.group);
    this.labels.remove(this.label);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
