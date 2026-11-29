import * as THREE from 'three';
import { WorldLabel, WorldLabels } from '../ui/WorldLabels';

/**
 * A way out of a cleared room: a standing triangular gate — a D20 face, hollow,
 * burning in the colour of the room it leads to. Hidden until it opens.
 */
export type GateKind = 'combat' | 'challenge' | 'reward' | 'shop' | 'boss' | 'exit';

export const GATE_STYLE: Record<GateKind, { color: number; label: string; hint: string }> = {
  combat: { color: 0xff7a3a, label: 'COMBAT', hint: 'droids · pips' },
  challenge: { color: 0xff2a4a, label: 'CHALLENGE', hint: 'harder droids · big payout' },
  reward: { color: 0xffd060, label: 'REWARD', hint: 'a gift from the void' },
  shop: { color: 0x4fd6c9, label: 'SHOP', hint: 'spend your pips' },
  boss: { color: 0xb05cff, label: 'BOSS', hint: 'face what shattered them' },
  exit: { color: 0xffb347, label: 'ONWARD', hint: '' },
};

export class ExitGate {
  readonly group = new THREE.Group();
  private readonly glowMat: THREE.MeshBasicMaterial;
  private readonly light: THREE.PointLight;
  private readonly label: WorldLabel;
  private open = 0;
  private t = Math.random() * 6;

  constructor(
    private readonly scene: THREE.Scene,
    position: { x: number; z: number },
    readonly kind: GateKind,
    private readonly labels: WorldLabels,
  ) {
    const style = GATE_STYLE[kind];
    const stone = new THREE.MeshStandardMaterial({ color: 0x141317, roughness: 0.6, metalness: 0.3 });
    this.glowMat = new THREE.MeshBasicMaterial({
      color: style.color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const h = 3.6;
    const w = 3.0;
    const outer = new THREE.Shape();
    outer.moveTo(-w / 2, 0);
    outer.lineTo(w / 2, 0);
    outer.lineTo(0, h);
    outer.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-w / 2 + 0.45, 0.25);
    hole.lineTo(0, h - 0.6);
    hole.lineTo(w / 2 - 0.45, 0.25);
    hole.closePath();
    outer.holes.push(hole);
    const frame = new THREE.Mesh(
      new THREE.ExtrudeGeometry(outer, { depth: 0.4, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 }),
      stone,
    );
    frame.position.z = -0.2;
    frame.castShadow = true;
    const veilShape = new THREE.Shape();
    veilShape.moveTo(-w / 2 + 0.45, 0.25);
    veilShape.lineTo(w / 2 - 0.45, 0.25);
    veilShape.lineTo(0, h - 0.6);
    veilShape.closePath();
    const veil = new THREE.Mesh(new THREE.ShapeGeometry(veilShape), this.glowMat);
    this.light = new THREE.PointLight(style.color, 0, 9, 2);
    this.light.position.set(0, 1.4, 1);
    this.group.add(frame, veil, this.light);
    this.group.position.set(position.x, 0, position.z);
    this.group.lookAt(0, 0, 0);
    this.group.visible = false;
    scene.add(this.group);

    this.label = labels.add(
      new THREE.Vector3(position.x, h + 0.5, position.z),
      `<b style="color:#${style.color.toString(16).padStart(6, '0')}">${style.label}</b>${style.hint ? `<small>${style.hint}</small>` : ''}`,
      'gate',
    );
    this.label.visible = false;
  }

  get isOpen() {
    return this.open > 0.5;
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  show() {
    this.group.visible = true;
    this.label.visible = true;
    this.open = Math.max(this.open, 0.001);
  }

  /** Is the die standing in the doorway? */
  contains(p: THREE.Vector3): boolean {
    return this.isOpen && Math.hypot(p.x - this.group.position.x, p.z - this.group.position.z) < 1.5;
  }

  update(dt: number) {
    if (!this.group.visible) return;
    this.t += dt;
    this.open = Math.min(1, this.open + dt / 1.2);
    this.glowMat.opacity = this.open * (0.45 + 0.15 * Math.sin(this.t * 3));
    this.light.intensity = this.open * 14;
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
