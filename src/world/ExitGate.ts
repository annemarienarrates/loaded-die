import * as THREE from 'three';

/**
 * The way out of a cleared room: a standing triangular gate — a D20 face,
 * hollow, burning gold. Hidden until the encounter is cleared.
 */
export class ExitGate {
  readonly group = new THREE.Group();
  private readonly glowMat: THREE.MeshBasicMaterial;
  private readonly light: THREE.PointLight;
  private open = 0;
  private t = 0;

  constructor(scene: THREE.Scene, position: THREE.Vector3) {
    const stone = new THREE.MeshStandardMaterial({ color: 0x141317, roughness: 0.6, metalness: 0.3 });
    this.glowMat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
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
    this.light = new THREE.PointLight(0xffa040, 0, 9, 2);
    this.light.position.set(0, 1.4, 1);
    this.group.add(frame, veil, this.light);
    this.group.position.copy(position);
    this.group.lookAt(0, 0, 0);
    this.group.visible = false;
    scene.add(this.group);
  }

  get isOpen() {
    return this.open > 0.5;
  }

  show() {
    this.group.visible = true;
    this.open = Math.max(this.open, 0.001);
  }

  hide() {
    this.group.visible = false;
    this.open = 0;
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
}
