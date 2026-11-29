import * as THREE from 'three';
import { CONFIG } from '../config';

/** Third-person orbit camera that sits behind the die. Mouse / right stick turn it. */
export class CameraRig {
  yaw = 0;
  pitch = 0.42;
  private readonly target = new THREE.Vector3();
  private shake = 0;
  /** Pull the camera back for big rooms (bosses). */
  zoom = 1;
  private currentZoom = 1;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  addShake(amount: number) {
    this.shake = Math.min(1, this.shake + amount);
  }

  look(dx: number, dy: number) {
    const s = CONFIG.camera.mouseSensitivity;
    this.yaw -= dx * s;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * s, CONFIG.camera.minPitch, CONFIG.camera.maxPitch);
  }

  snapTo(p: THREE.Vector3) {
    this.target.copy(p);
  }

  /** Camera-relative input → world direction on the ground plane. */
  moveDirection(x: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    return out.set(fx * y + rx * x, 0, fz * y + rz * x);
  }

  update(dt: number, follow: THREE.Vector3) {
    const k = 1 - Math.exp(-CONFIG.camera.followLerp * dt);
    this.target.x += (follow.x - this.target.x) * k;
    this.target.z += (follow.z - this.target.z) * k;
    this.target.y = CONFIG.camera.lookHeight;
    this.currentZoom += (this.zoom - this.currentZoom) * Math.min(1, dt * 2);
    const d = CONFIG.camera.distance * this.currentZoom;
    const horiz = Math.cos(this.pitch) * d;
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * horiz,
      this.target.y + Math.sin(this.pitch) * d + CONFIG.camera.height * 0.35,
      this.target.z + Math.cos(this.yaw) * horiz,
    );
    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.25;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    this.camera.lookAt(this.target);
  }
}
