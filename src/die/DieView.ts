import * as THREE from 'three';
import { CONFIG } from '../config';
import { D20_FACES, FACE_COUNT, INRADIUS_RATIO } from './d20';
import { Pose } from './tumble';

/**
 * Rendering for the Black Die. Each of the 20 faces is a separate bevelled plate
 * (a thin triangular prism). Together they form a closed hollow shell, so removing
 * a plate leaves a real hole you can see into. Gameplay never reads from here.
 */

const BEVEL_INSET = 0.045; // fraction the outer face is pulled in to form a chamfer

interface Shard {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
  hold: number;
}

function numberTexture(n: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${n >= 10 ? 150 : 176}px "Cormorant Garamond", "Palatino Linotype", Palatino, Georgia, serif`;
  g.fillText(String(n), 128, 140);
  if (n === 6 || n === 9) g.fillRect(80, 224, 96, 14); // underline, like a real die
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function pushTri(arr: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
  arr.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
}

/** Push a triangle, flipped if needed so its normal points away from `inside`. */
function pushTriFacing(arr: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, inside: THREE.Vector3) {
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
  const mid = new THREE.Vector3().add(a).add(b).add(c).divideScalar(3);
  if (n.dot(mid.sub(inside)) >= 0) pushTri(arr, a, b, c);
  else pushTri(arr, a, c, b);
}

/** Bevelled triangular prism. outer = 3 outer-surface points, innerScale maps them to the inner surface. */
function prismGeometry(outer: THREE.Vector3[], innerScale: number, inset: number, origin = new THREE.Vector3()) {
  const C = new THREE.Vector3().add(outer[0]).add(outer[1]).add(outer[2]).divideScalar(3);
  const O = outer.map((p) => p.clone().sub(C).multiplyScalar(1 - inset).add(C).sub(origin));
  const I = outer.map((p) => p.clone().multiplyScalar(innerScale).sub(origin));
  const inside = C.clone().multiplyScalar((1 + innerScale) / 2).sub(origin);
  const ext: number[] = [];
  const int: number[] = [];
  pushTriFacing(ext, O[0], O[1], O[2], inside);
  for (let e = 0; e < 3; e++) {
    const j = (e + 1) % 3;
    pushTriFacing(ext, O[e], I[e], I[j], inside);
    pushTriFacing(ext, O[e], I[j], O[j], inside);
  }
  pushTriFacing(int, I[0], I[1], I[2], C.clone().multiplyScalar(2).sub(origin)); // faces the die centre
  const pos = new Float32Array([...ext, ...int]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.addGroup(0, ext.length / 3, 0);
  geo.addGroup(ext.length / 3, int.length / 3, 1);
  geo.computeVertexNormals();
  return geo;
}

export class DieView {
  readonly root = new THREE.Group();
  private readonly shakeGroup = new THREE.Group();
  private readonly plates: THREE.Mesh[] = [];
  private readonly numberMats: THREE.MeshStandardMaterial[] = [];
  private readonly shellMat: THREE.MeshPhysicalMaterial;
  private readonly innerMat: THREE.MeshStandardMaterial;
  private readonly core: THREE.Mesh;
  private shards: Shard[] = [];
  private flashes: { light: THREE.PointLight; age: number }[] = [];
  private restoring = new Map<number, number>();
  private activeFace = -1;
  private activePulse = 0;
  private dissolveT = -1;
  private motes: THREE.Points | null = null;
  private readonly R = CONFIG.die.radius;
  private readonly innerScale: number;
  private time = 0;
  private readonly contact: THREE.Mesh;

  constructor(private readonly scene: THREE.Scene) {
    this.innerScale = 1 - CONFIG.die.plateThickness / (this.R * INRADIUS_RATIO);
    this.shellMat = new THREE.MeshPhysicalMaterial({
      color: 0x0a0a0c,
      roughness: 0.26,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      reflectivity: 0.6,
      sheen: 0.2,
      sheenColor: new THREE.Color(0x3a3550),
    });
    this.innerMat = new THREE.MeshStandardMaterial({
      color: 0x050407,
      roughness: 0.95,
      emissive: 0x160a1c,
      emissiveIntensity: 0.6,
      side: THREE.DoubleSide,
    });

    this.root.add(this.shakeGroup);
    scene.add(this.root);

    // Soft contact shadow so the die sits on the floor rather than hovering over it.
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(0,0,0,0.85)');
    grad.addColorStop(0.45, 'rgba(0,0,0,0.55)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    this.contact = new THREE.Mesh(
      new THREE.PlaneGeometry(this.R * 2.3, this.R * 2.3).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
    );
    this.contact.renderOrder = 1;
    scene.add(this.contact);

    // Faint void-heart inside the shell: only visible through holes.
    this.core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(this.R * 0.28, 1),
      new THREE.MeshBasicMaterial({ color: 0x2a0d35, transparent: true, opacity: 0.0 }),
    );
    this.shakeGroup.add(this.core);

    for (const f of D20_FACES) {
      const outer = f.vertices.map((v) => v.clone().multiplyScalar(this.R));
      const plate = new THREE.Mesh(prismGeometry(outer, this.innerScale, BEVEL_INSET), [this.shellMat, this.innerMat]);
      plate.castShadow = true;
      plate.receiveShadow = true;
      plate.userData.face = f.index;

      const tex = numberTexture(f.number);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        color: 0xf4ecd8,
        roughness: 0.55,
        metalness: 0.05,
        emissive: new THREE.Color(0xfff0d0),
        emissiveMap: tex,
        emissiveIntensity: 0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        depthWrite: false,
      });
      this.numberMats.push(mat);
      const size = this.R * 0.58;
      const num = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      const C = f.centroid.clone().multiplyScalar(this.R);
      const n = f.normal.clone();
      const up = f.vertices[0].clone().multiplyScalar(this.R).sub(C).normalize();
      const right = new THREE.Vector3().crossVectors(up, n).normalize();
      num.matrix.makeBasis(right, up, n).setPosition(C.addScaledVector(n, 0.002).addScaledVector(up, -size * 0.04));
      num.matrixAutoUpdate = false;
      plate.add(num);

      this.plates.push(plate);
      this.shakeGroup.add(plate);
    }
  }

  setPose(pose: Pose) {
    this.root.position.copy(pose.pos);
    this.root.quaternion.copy(pose.q);
    const lift = Math.max(0, pose.pos.y - this.R * 0.79);
    this.contact.position.set(pose.pos.x, 0.015, pose.pos.z);
    this.contact.scale.setScalar(1 + lift * 0.6);
    (this.contact.material as THREE.MeshBasicMaterial).opacity = this.root.visible && this.dissolveT < 0 ? Math.max(0.25, 1 - lift * 1.5) : 0;
  }

  setActiveFace(face: number, pulse = false) {
    this.activeFace = face;
    if (pulse) this.activePulse = 1;
  }

  /** Flicker while briefly invulnerable after a hit. */
  setBlink(on: boolean) {
    this.shakeGroup.visible = !on || Math.floor(this.time * 18) % 2 === 0;
  }

  pulseActive() {
    this.activePulse = 1;
  }

  /** Crack, shatter into black fragments, leave a hole. */
  destroyFace(face: number) {
    const plate = this.plates[face];
    if (!plate.visible) return;
    plate.visible = false;
    this.restoring.delete(face);
    this.root.updateMatrixWorld(true);
    const world = this.shakeGroup.matrixWorld;
    const f = D20_FACES[face];
    const outer = f.vertices.map((v) => v.clone().multiplyScalar(this.R));
    const n = CONFIG.destruction.shardSubdivisions;
    const normalWorld = f.normal.clone().transformDirection(world);

    const lerpTri = (u: number, v: number) =>
      outer[0].clone().multiplyScalar(1 - u - v).addScaledVector(outer[1], u).addScaledVector(outer[2], v);

    const tris: THREE.Vector3[][] = [];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n - i; j++) {
        const a = lerpTri(i / n, j / n);
        const b = lerpTri((i + 1) / n, j / n);
        const c = lerpTri(i / n, (j + 1) / n);
        tris.push([a, b, c]);
        if (i + j < n - 1) tris.push([b, lerpTri((i + 1) / n, (j + 1) / n), c]);
      }

    for (const tri of tris) {
      // Jitter interior points slightly so fragments are irregular.
      const jit = tri.map((p) => p.clone().addScaledVector(new THREE.Vector3().randomDirection(), 0.012));
      const centre = new THREE.Vector3().add(jit[0]).add(jit[1]).add(jit[2]).divideScalar(3);
      const geo = prismGeometry(jit, this.innerScale, 0.12, centre);
      const mat = this.shellMat.clone();
      mat.transparent = true;
      mat.clearcoat = 0.35;
      mat.roughness = 0.5;
      mat.envMapIntensity = 0.4;
      const mesh = new THREE.Mesh(geo, [mat, mat]);
      mesh.castShadow = true;
      mesh.position.copy(centre).applyMatrix4(world);
      mesh.quaternion.setFromRotationMatrix(world);
      this.scene.add(mesh);
      const outward = centre.clone().sub(f.centroid.clone().multiplyScalar(this.R)).transformDirection(world);
      const vel = normalWorld
        .clone()
        .multiplyScalar(1.6 + Math.random() * 2.2)
        .addScaledVector(outward, 1.2 + Math.random())
        .add(new THREE.Vector3(0, 1.5 + Math.random() * 1.5, 0));
      const spin = new THREE.Vector3().randomDirection().multiplyScalar(6 + Math.random() * 10);
      this.shards.push({ mesh, vel, spin, age: 0, hold: 0.09 + Math.random() * 0.05 });
    }

    const light = new THREE.PointLight(0xff5a3c, 9, 5, 2);
    light.position.copy(f.centroid.clone().multiplyScalar(this.R * 1.1)).applyMatrix4(world);
    this.scene.add(light);
    this.flashes.push({ light, age: 0 });
  }

  restoreFace(face: number) {
    const plate = this.plates[face];
    plate.visible = true;
    this.restoring.set(face, 0);
  }

  /** Reset to a pristine die (new run). */
  reset() {
    for (const p of this.plates) {
      p.visible = true;
      p.position.set(0, 0, 0);
      p.rotation.set(0, 0, 0);
      p.scale.setScalar(1);
    }
    for (const m of [this.shellMat, this.innerMat, ...this.numberMats]) {
      m.opacity = 1;
      m.transparent = this.numberMats.includes(m as THREE.MeshStandardMaterial);
    }
    this.root.visible = true;
    this.dissolveT = -1;
    if (this.motes) {
      this.scene.remove(this.motes);
      this.motes = null;
    }
  }

  dissolve() {
    if (this.dissolveT >= 0) return;
    this.dissolveT = 0;
    for (const m of [this.shellMat, this.innerMat]) m.transparent = true;
    const count = 260;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const vel: number[] = [];
    for (let i = 0; i < count; i++) {
      const d = new THREE.Vector3().randomDirection();
      const p = d.clone().multiplyScalar(this.R * Math.random()).add(this.root.position);
      pos.set([p.x, p.y, p.z], i * 3);
      vel.push(d.x * 0.6, 0.4 + Math.random() * 0.9, d.z * 0.6);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.userData.vel = vel;
    this.motes = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0x1a1022, size: 0.07, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.scene.add(this.motes);
  }

  get dissolved(): boolean {
    return this.dissolveT >= 1;
  }

  update(dt: number, facesRemaining: number) {
    this.time += dt;

    // Instability at low health.
    const shakeT = CONFIG.die.shakeThreshold;
    if (facesRemaining <= shakeT && facesRemaining > 0 && this.dissolveT < 0) {
      const amp = CONFIG.die.shakeAmplitude * (1 + (shakeT - facesRemaining) * 0.45);
      this.shakeGroup.position.set(
        (Math.random() - 0.5) * amp,
        (Math.random() - 0.5) * amp,
        (Math.random() - 0.5) * amp,
      );
      this.shakeGroup.rotation.set((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp, 0);
    } else {
      this.shakeGroup.position.set(0, 0, 0);
      this.shakeGroup.rotation.set(0, 0, 0);
    }

    // The void-heart shows more as the shell empties.
    const missing = FACE_COUNT - facesRemaining;
    const coreMat = this.core.material as THREE.MeshBasicMaterial;
    coreMat.opacity = missing === 0 ? 0 : Math.min(0.85, 0.25 + missing * 0.03) * (0.8 + 0.2 * Math.sin(this.time * 5));
    if (this.dissolveT >= 0) coreMat.opacity *= 1 - this.dissolveT;
    this.core.visible = missing > 0;

    // Active number glow; brighter pulse after a flick or change.
    this.activePulse = Math.max(0, this.activePulse - dt * 1.6);
    for (let i = 0; i < this.numberMats.length; i++) {
      const m = this.numberMats[i];
      if (i === this.activeFace) {
        m.emissive.setHex(0xffb347);
        m.emissiveIntensity = 0.9 + this.activePulse * 2.2;
      } else {
        // Every number glows faintly so it reads even in shadow.
        m.emissive.setHex(0xfff0d0);
        m.emissiveIntensity = 0.32;
      }
    }

    for (const [face, t] of this.restoring) {
      const nt = Math.min(1, t + dt / 0.45);
      const e = 1 - Math.pow(1 - nt, 3);
      this.plates[face].scale.setScalar(0.4 + 0.6 * e);
      if (nt >= 1) this.restoring.delete(face);
      else this.restoring.set(face, nt);
    }

    this.updateShards(dt);

    for (const fl of this.flashes) {
      fl.age += dt;
      fl.light.intensity = 9 * Math.max(0, 1 - fl.age / 0.35);
    }
    this.flashes = this.flashes.filter((fl) => {
      if (fl.age < 0.35) return true;
      this.scene.remove(fl.light);
      fl.light.dispose();
      return false;
    });

    if (this.dissolveT >= 0 && this.dissolveT < 1) this.updateDissolve(dt);
  }

  private updateShards(dt: number) {
    const life = CONFIG.destruction.shardLifetime;
    const g = -14;
    for (const s of this.shards) {
      s.age += dt;
      if (s.age > s.hold) {
        s.vel.y += g * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += s.spin.x * dt;
        s.mesh.rotation.y += s.spin.y * dt;
        s.mesh.rotation.z += s.spin.z * dt;
        if (s.mesh.position.y < 0.03) {
          s.mesh.position.y = 0.03;
          s.vel.y = Math.abs(s.vel.y) * 0.28;
          s.vel.x *= 0.6;
          s.vel.z *= 0.6;
          s.spin.multiplyScalar(0.6);
        }
      } else {
        // Crack phase: hairline jitter before the face lets go.
        s.mesh.position.addScaledVector(s.vel, dt * 0.02);
      }
      const fade = Math.min(1, Math.max(0, (life - s.age) / (life * 0.4)));
      const m = (s.mesh.material as THREE.Material[])[0] as THREE.MeshPhysicalMaterial;
      m.opacity = fade;
      s.mesh.scale.setScalar(0.4 + 0.6 * fade);
    }
    this.shards = this.shards.filter((s) => {
      if (s.age < life) return true;
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material[])[0].dispose();
      return false;
    });
  }

  private updateDissolve(dt: number) {
    this.dissolveT = Math.min(1, this.dissolveT + dt / CONFIG.death.dissolveTime);
    const t = this.dissolveT;
    const fade = 1 - t;
    this.shellMat.opacity = fade;
    this.innerMat.opacity = fade;
    for (const m of this.numberMats) m.opacity = fade;
    this.root.position.y -= dt * 0.15;
    this.shakeGroup.scale.setScalar(1 - t * 0.5);
    if (this.motes) {
      const pos = this.motes.geometry.getAttribute('position') as THREE.BufferAttribute;
      const vel = this.motes.geometry.userData.vel as number[];
      for (let i = 0; i < pos.count; i++) {
        pos.setXYZ(i, pos.getX(i) + vel[i * 3] * dt, pos.getY(i) + vel[i * 3 + 1] * dt, pos.getZ(i) + vel[i * 3 + 2] * dt);
      }
      pos.needsUpdate = true;
      (this.motes.material as THREE.PointsMaterial).opacity = 0.9 * (1 - t * t);
    }
    if (t >= 1) this.root.visible = false;
  }
}
