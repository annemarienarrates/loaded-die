import * as THREE from 'three';

/**
 * Stage 1 test arena: a circular dais of dark stone floating in the black void,
 * engraved like a celestial dial, ringed with the wreckage of shattered dice.
 * Later stages replace this with authored rooms; the interface (radius, clamp) stays.
 */
export class Arena {
  readonly group = new THREE.Group();

  constructor(
    scene: THREE.Scene,
    readonly radius = 15,
  ) {
    this.group.add(this.buildFloor());
    this.group.add(this.buildRim());
    this.scatterWreckage();
    this.buildMonoliths();
    scene.add(this.group);
  }

  /** Keep a point inside the playable disc. */
  clamp(p: THREE.Vector3, margin = 1) {
    const r = Math.hypot(p.x, p.z);
    const max = this.radius - margin;
    if (r > max) {
      p.x *= max / r;
      p.z *= max / r;
    }
  }

  /** Remove the outward component of a move direction near the edge. */
  filterMove(pos: THREE.Vector3, dir: THREE.Vector3, margin = 1.6) {
    const r = Math.hypot(pos.x, pos.z);
    if (r < this.radius - margin || dir.lengthSq() < 1e-6) return;
    const out = new THREE.Vector3(pos.x / r, 0, pos.z / r);
    const d = dir.dot(out);
    if (d > 0) dir.addScaledVector(out, -d);
  }

  private floorTexture(): THREE.CanvasTexture {
    const S = 2048;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    g.fillStyle = '#1b1a1e';
    g.fillRect(0, 0, S, S);
    // Stone grain.
    const img = g.getImageData(0, 0, S, S);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 18;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n * 1.1;
    }
    g.putImageData(img, 0, 0);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '60,58,70'},${Math.random() * 0.08})`;
      const r = 20 + Math.random() * 140;
      g.beginPath();
      g.arc(Math.random() * S, Math.random() * S, r, 0, Math.PI * 2);
      g.fill();
    }
    // Celestial dial engraving.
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
    // Cracks.
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 3;
    for (let i = 0; i < 26; i++) {
      let x = Math.random() * S;
      let y = Math.random() * S;
      g.beginPath();
      g.moveTo(x, y);
      for (let s = 0; s < 8; s++) {
        x += (Math.random() - 0.5) * 120;
        y += (Math.random() - 0.5) * 120;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  private buildFloor(): THREE.Object3D {
    const tex = this.floorTexture();
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(this.radius, 128),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.02 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    // Uneven underside cliff that falls away into the void.
    const side = new THREE.Mesh(
      new THREE.CylinderGeometry(this.radius, this.radius * 0.55, 6, 96, 6, true),
      new THREE.MeshStandardMaterial({ color: 0x111014, roughness: 1, flatShading: true }),
    );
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
    const g = new THREE.Group();
    g.add(floor, side);
    return g;
  }

  private buildRim(): THREE.Object3D {
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(this.radius - 0.05, 0.05, 8, 160),
      new THREE.MeshBasicMaterial({ color: 0x5b3a7a }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.02;
    return rim;
  }

  /** Remains of the dice the droids shattered. */
  private scatterWreckage() {
    const bone = new THREE.MeshStandardMaterial({ color: 0xbdb6a6, roughness: 0.5 });
    const red = new THREE.MeshStandardMaterial({ color: 0x6b1d1d, roughness: 0.35 });
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = this.radius * (0.72 + Math.random() * 0.25);
      const big = Math.random() < 0.3;
      const geo =
        Math.random() < 0.5
          ? new THREE.BoxGeometry(1, 1, 1).toNonIndexed()
          : new THREE.IcosahedronGeometry(0.6, 0);
      // Knock chunks out so they read as broken, not decorative.
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const keep = Math.floor(pos.count * (0.45 + Math.random() * 0.35));
      const cut = new THREE.BufferGeometry();
      cut.setAttribute('position', new THREE.BufferAttribute((pos.array as Float32Array).slice(0, keep - (keep % 9)), 3));
      cut.computeVertexNormals();
      const m = new THREE.Mesh(cut, Math.random() < 0.2 ? red : bone);
      (m.material as THREE.Material).side = THREE.DoubleSide;
      const s = big ? 0.7 + Math.random() * 0.5 : 0.18 + Math.random() * 0.25;
      m.scale.setScalar(s);
      m.position.set(Math.cos(a) * r, s * 0.25, Math.sin(a) * r);
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    }
  }

  private buildMonoliths() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x18171b, roughness: 0.7, metalness: 0.1 });
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + 0.3;
      const h = 3 + Math.random() * 4;
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, h, 0.7), mat);
      m.position.set(Math.cos(a) * (this.radius + 2.5), h / 2 - 1.2, Math.sin(a) * (this.radius + 2.5));
      m.rotation.set((Math.random() - 0.5) * 0.25, a, (Math.random() - 0.5) * 0.25);
      m.castShadow = true;
      this.group.add(m);
    }
  }
}
