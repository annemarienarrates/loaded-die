import * as THREE from 'three';
import { ArenaShape, P, clampToShape, entryPoint, exitPoints, filterMoveForShape, mapNormalized } from './shape';

/**
 * A room's floor: dark stone floating in the black void, edged in light, ringed
 * with the wreckage of shattered dice. Shape (circle / rectangle) and accent colour
 * vary per room; the gameplay interface (clamp, filterMove, map) is shape-agnostic.
 */
export interface ArenaStyle {
  /** Edge glow + engraving tint. */
  accent: number;
  /** Draw the celestial-dial engraving (circle rooms). */
  dial?: boolean;
  wreckage?: number;
}

const textureCache = new Map<string, THREE.CanvasTexture>();

function grain(g: CanvasRenderingContext2D, S: number) {
  g.fillStyle = '#1b1a1e';
  g.fillRect(0, 0, S, S);
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n * 1.1;
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < S * 0.45; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '60,58,70'},${Math.random() * 0.08})`;
    g.beginPath();
    g.arc(Math.random() * S, Math.random() * S, 10 + Math.random() * S * 0.07, 0, Math.PI * 2);
    g.fill();
  }
}

function cracks(g: CanvasRenderingContext2D, S: number, count: number) {
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  g.lineWidth = 3;
  for (let i = 0; i < count; i++) {
    let x = Math.random() * S;
    let y = Math.random() * S;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 8; s++) {
      x += (Math.random() - 0.5) * S * 0.06;
      y += (Math.random() - 0.5) * S * 0.06;
      g.lineTo(x, y);
    }
    g.stroke();
  }
}

function dialTexture(): THREE.CanvasTexture {
  const hit = textureCache.get('dial');
  if (hit) return hit;
  const S = 2048;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  grain(g, S);
  const cx = S / 2;
  g.strokeStyle = 'rgba(150,140,170,0.16)';
  g.lineWidth = 6;
  for (const r of [0.12, 0.3, 0.33, 0.46]) {
    g.beginPath();
    g.arc(cx, cx, r * S, 0, Math.PI * 2);
    g.stroke();
  }
  g.lineWidth = 4;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 0.12 * S, cx + Math.sin(a) * 0.12 * S);
    g.lineTo(cx + Math.cos(a) * 0.46 * S, cx + Math.sin(a) * 0.46 * S);
    g.stroke();
  }
  g.fillStyle = 'rgba(150,140,170,0.14)';
  g.font = `700 ${S * 0.04}px Georgia, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2;
    g.save();
    g.translate(cx + Math.cos(a) * 0.395 * S, cx + Math.sin(a) * 0.395 * S);
    g.rotate(a + Math.PI / 2);
    g.fillText(String(k + 1), 0, 0);
    g.restore();
  }
  cracks(g, S, 26);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  textureCache.set('dial', tex);
  return tex;
}

function flagstoneTexture(): THREE.CanvasTexture {
  const hit = textureCache.get('flag');
  if (hit) return hit;
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  grain(g, S);
  // Offset flagstone joints.
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.lineWidth = 5;
  const rows = 4;
  for (let r = 0; r <= rows; r++) {
    const y = (r / rows) * S;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(S, y);
    g.stroke();
    const off = r % 2 ? S / 6 : 0;
    for (let k = 0; k < 3; k++) {
      const x = off + (k / 3) * S;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y + S / rows);
      g.stroke();
    }
  }
  cracks(g, S, 10);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  textureCache.set('flag', tex);
  return tex;
}

export class Arena {
  readonly group = new THREE.Group();
  private readonly disposables: { dispose(): void }[] = [];

  constructor(
    private readonly scene: THREE.Scene,
    readonly shape: ArenaShape = { kind: 'circle', radius: 15 },
    readonly style: ArenaStyle = { accent: 0x5b3a7a, dial: true },
  ) {
    if (shape.kind === 'circle') this.buildCircle(shape.radius);
    else this.buildRect(shape.width, shape.depth);
    this.scatterWreckage(style.wreckage ?? 30);
    this.buildMonoliths();
    scene.add(this.group);
  }

  /** Largest distance from the centre to the edge (for camera/lighting decisions). */
  get extent(): number {
    return this.shape.kind === 'circle' ? this.shape.radius : Math.hypot(this.shape.width, this.shape.depth) / 2;
  }

  clamp(p: THREE.Vector3, margin = 1) {
    clampToShape(this.shape, p, margin);
  }

  filterMove(pos: THREE.Vector3, dir: THREE.Vector3, margin = 1.6) {
    if (dir.lengthSq() < 1e-6) return;
    filterMoveForShape(this.shape, pos, dir, margin);
  }

  map(u: number, v: number, inset?: number): P {
    return mapNormalized(this.shape, u, v, inset);
  }

  entry(): P {
    return entryPoint(this.shape);
  }

  exits(n: number): P[] {
    return exitPoints(this.shape, n);
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const d of this.disposables) d.dispose();
  }

  private stoneSide(): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color: 0x111014, roughness: 1, flatShading: true });
    this.disposables.push(m);
    return m;
  }

  private rimMaterial(): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({ color: this.style.accent });
    this.disposables.push(m);
    return m;
  }

  private buildCircle(radius: number) {
    const mat = new THREE.MeshStandardMaterial({ map: dialTexture(), roughness: 0.92, metalness: 0.02 });
    this.disposables.push(mat);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(radius, 128), mat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    const side = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.55, 6, 96, 6, true), this.stoneSide());
    const sp = side.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      if (sp.getY(i) < 2.9) {
        const k = 1 + (Math.random() - 0.5) * 0.12;
        sp.setX(i, sp.getX(i) * k);
        sp.setZ(i, sp.getZ(i) * k);
      }
    }
    side.geometry.computeVertexNormals();
    side.position.y = -3.0;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.05, 0.05, 8, 160), this.rimMaterial());
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.02;
    this.group.add(floor, side, rim);
  }

  private buildRect(w: number, d: number) {
    const tex = flagstoneTexture().clone();
    tex.repeat.set(w / 8, d / 8);
    tex.needsUpdate = true;
    this.disposables.push(tex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.02 });
    this.disposables.push(mat);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    const side = new THREE.Mesh(new THREE.BoxGeometry(w, 5, d), this.stoneSide());
    side.position.y = -2.52;
    // Thin glowing border.
    const rimMat = this.rimMaterial();
    const t = 0.08;
    const edges: [number, number, number, number][] = [
      [0, -d / 2, w, t],
      [0, d / 2, w, t],
      [-w / 2, 0, t, d],
      [w / 2, 0, t, d],
    ];
    for (const [x, z, sx, sz] of edges) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.04, sz), rimMat);
      e.position.set(x, 0.02, z);
      this.group.add(e);
    }
    // An engraved triangle sigil — a D20 face — at the centre.
    const sig = new THREE.Mesh(
      new THREE.RingGeometry(Math.min(w, d) * 0.22, Math.min(w, d) * 0.235, 3),
      new THREE.MeshBasicMaterial({ color: this.style.accent, transparent: true, opacity: 0.35 }),
    );
    this.disposables.push(sig.material as THREE.Material);
    sig.rotation.x = -Math.PI / 2;
    sig.rotation.z = Math.PI / 2;
    sig.position.y = 0.015;
    this.group.add(floor, side, sig);
  }

  /** Remains of the dice the droids shattered, scattered near the edges. */
  private scatterWreckage(count: number) {
    const bone = new THREE.MeshStandardMaterial({ color: 0xbdb6a6, roughness: 0.5, side: THREE.DoubleSide });
    const red = new THREE.MeshStandardMaterial({ color: 0x6b1d1d, roughness: 0.35, side: THREE.DoubleSide });
    this.disposables.push(bone, red);
    for (let i = 0; i < count; i++) {
      const geo =
        Math.random() < 0.5 ? new THREE.BoxGeometry(1, 1, 1).toNonIndexed() : new THREE.IcosahedronGeometry(0.6, 0);
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const keep = Math.floor(pos.count * (0.45 + Math.random() * 0.35));
      const cut = new THREE.BufferGeometry();
      cut.setAttribute('position', new THREE.BufferAttribute((pos.array as Float32Array).slice(0, keep - (keep % 9)), 3));
      cut.computeVertexNormals();
      geo.dispose();
      const m = new THREE.Mesh(cut, Math.random() < 0.2 ? red : bone);
      const big = Math.random() < 0.3;
      const s = big ? 0.6 + Math.random() * 0.5 : 0.18 + Math.random() * 0.25;
      m.scale.setScalar(s);
      // Pick a spot near the edge: random direction, pushed out to 85–97% of the edge.
      const a = Math.random() * Math.PI * 2;
      const p = this.map(Math.cos(a), Math.sin(a), 0.85 + Math.random() * 0.12);
      m.position.set(p.x, s * 0.25, p.z);
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    }
  }

  private buildMonoliths() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x18171b, roughness: 0.7, metalness: 0.1 });
    this.disposables.push(mat);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3;
      // Only on the flanks: keep the gates (north) and the camera's view (south) clear.
      if (Math.abs(Math.sin(a)) > 0.55) continue;
      const h = 3 + Math.random() * 4;
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, h, 0.7), mat);
      const p = this.map(Math.cos(a), Math.sin(a), 1);
      const out = 2.5 / Math.max(1, Math.hypot(p.x, p.z));
      m.position.set(p.x * (1 + out), h / 2 - 1.2, p.z * (1 + out));
      m.rotation.set((Math.random() - 0.5) * 0.25, a, (Math.random() - 0.5) * 0.25);
      m.castShadow = true;
      this.group.add(m);
    }
  }
}
