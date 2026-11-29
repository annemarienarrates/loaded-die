import * as THREE from 'three';
import { CONFIG } from '../config';
import { swordDamage } from './hit';
import { Projectiles } from './Projectiles';

/**
 * The die's one sword. It hovers beside the die (a die has no hands) and points
 * where the die last moved. Right mouse: swing. Left mouse: fire a crescent.
 * Damage always comes from the active attack number at the moment of the attack.
 */
export interface SwordHooks {
  /** Resolve a melee swing. Return how many targets were hit. */
  onMelee(origin: THREE.Vector3, dir: THREE.Vector3, damage: number): number;
}

function buildModel(edgeMat: THREE.MeshStandardMaterial): THREE.Group {
  const steel = new THREE.MeshPhysicalMaterial({ color: 0x15151a, metalness: 0.9, roughness: 0.22, clearcoat: 0.6 });
  const g = new THREE.Group();

  // Blade along local -Z; tip at z = -1.75.
  const s = new THREE.Shape();
  s.moveTo(-0.075, 0);
  s.lineTo(-0.06, 1.45);
  s.lineTo(0, 1.75);
  s.lineTo(0.06, 1.45);
  s.lineTo(0.075, 0);
  s.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(s, {
    depth: 0.025,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 1,
  });
  bladeGeo.translate(0, 0, -0.0125);
  bladeGeo.rotateX(-Math.PI / 2);
  const blade = new THREE.Mesh(bladeGeo, steel);
  // Glowing fuller down the centre of the blade.
  const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 1.3), edgeMat);
  fuller.position.set(0, 0, -0.72);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.08), steel);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.38, 8), steel);
  grip.rotation.x = Math.PI / 2;
  grip.position.z = 0.22;
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), edgeMat);
  pommel.position.z = 0.43;
  for (const m of [blade, guard, grip, pommel]) m.castShadow = true;
  g.add(blade, fuller, guard, grip, pommel);
  return g;
}

export class Sword {
  private readonly pivot = new THREE.Group();
  private readonly arm = new THREE.Group();
  private readonly model: THREE.Group;
  private readonly edgeMat: THREE.MeshStandardMaterial;
  private readonly trail: THREE.Mesh;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private yaw = 0;
  private time = 0;
  private meleeCd = 0;
  private rangedCd = 0;
  private swingT = -1;
  private swingResolved = false;
  private swingDamage = 0;
  private readonly swingDir = new THREE.Vector3();
  private thrust = 0;
  private trailAge = 1;
  /** Permanent-upgrade multiplier on top of the attack number. */
  damageScale = 1;

  constructor(
    private readonly projectiles: Projectiles,
    private readonly hooks: SwordHooks,
    scene: THREE.Scene,
  ) {
    this.edgeMat = new THREE.MeshStandardMaterial({ color: 0x2a1a08, emissive: 0xffa040, emissiveIntensity: 1 });
    this.model = buildModel(this.edgeMat);
    this.arm.add(this.model);
    this.pivot.add(this.arm);
    scene.add(this.pivot);

    const arc = THREE.MathUtils.degToRad(CONFIG.sword.meleeArc);
    const trailGeo = new THREE.RingGeometry(0.7, CONFIG.sword.meleeRange, 32, 1, -arc / 2, arc);
    trailGeo.rotateX(-Math.PI / 2);
    trailGeo.rotateY(Math.PI / 2); // centre the arc on local -Z
    this.trailMat = new THREE.MeshBasicMaterial({
      color: 0xffb060,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.trail = new THREE.Mesh(trailGeo, this.trailMat);
    this.trail.position.y = 0.45;
    this.pivot.add(this.trail);
  }

  set visible(v: boolean) {
    this.pivot.visible = v;
  }

  reset() {
    this.meleeCd = this.rangedCd = 0;
    this.swingT = -1;
    this.thrust = 0;
    this.trailAge = 1;
    this.pivot.visible = true;
  }

  update(
    dt: number,
    diePos: THREE.Vector3,
    facing: THREE.Vector3,
    attackNumber: number,
    input: { melee: boolean; ranged: boolean },
    enabled: boolean,
  ) {
    this.time += dt;
    this.meleeCd = Math.max(0, this.meleeCd - dt);
    this.rangedCd = Math.max(0, this.rangedCd - dt);

    // Follow the die; turn toward the facing direction (sword aims where the die moves).
    this.pivot.position.set(diePos.x, 0.75, diePos.z);
    const targetYaw = Math.atan2(-facing.x, -facing.z);
    let d = targetYaw - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * (this.swingT >= 0 ? 30 : 14));
    this.pivot.rotation.y = this.yaw;

    // Blade glows with the attack number.
    this.edgeMat.emissiveIntensity = 0.25 + (attackNumber / 20) * 2.2;

    if (enabled) {
      if (input.melee && this.meleeCd <= 0 && this.swingT < 0) this.startSwing(facing, attackNumber);
      else if (input.ranged && this.rangedCd <= 0 && this.swingT < 0) this.fire(diePos, facing, attackNumber);
    }

    // Pose: blend between hovering at rest and the swing pose.
    const rest = { x: 0.95, y: 0.15 + Math.sin(this.time * 2.2) * 0.06, z: 0.15 - this.thrust * 0.9 };
    if (this.swingT >= 0) {
      this.swingT += dt / CONFIG.sword.meleeSwingTime;
      const t = Math.min(1, this.swingT);
      const arc = THREE.MathUtils.degToRad(CONFIG.sword.meleeArc);
      const e = 1 - Math.pow(1 - t, 2);
      this.arm.rotation.y = -arc / 2 + e * arc; // right → left sweep
      this.model.position.set(0, 0, -0.55);
      this.model.rotation.set(0, 0, -0.3);
      if (!this.swingResolved && t >= 0.35) {
        this.swingResolved = true;
        this.hooks.onMelee(this.pivot.position.clone().setY(0), this.swingDir, this.swingDamage);
      }
      if (this.swingT >= 1.6) this.swingT = -1; // brief follow-through hold
    } else {
      this.arm.rotation.y = 0;
      this.model.position.set(rest.x, rest.y, rest.z);
      this.model.rotation.set(0.12, 0, 0.25);
    }
    this.thrust = Math.max(0, this.thrust - dt * 6);

    this.trailAge += dt;
    this.trailMat.opacity = Math.max(0, 0.45 * (1 - this.trailAge / 0.22));
  }

  private startSwing(facing: THREE.Vector3, attackNumber: number) {
    this.swingT = 0;
    this.swingResolved = false;
    this.swingDir.copy(facing).setY(0).normalize();
    this.swingDamage = swordDamage(attackNumber, CONFIG.sword.meleeMultiplier * this.damageScale);
    this.meleeCd = CONFIG.sword.meleeCooldown;
    this.yaw = Math.atan2(-facing.x, -facing.z);
    this.trailAge = 0;
  }

  private fire(diePos: THREE.Vector3, facing: THREE.Vector3, attackNumber: number) {
    this.rangedCd = CONFIG.sword.rangedCooldown;
    this.thrust = 1;
    const dir = facing.clone().setY(0).normalize();
    const geo = new THREE.TorusGeometry(0.42, 0.06, 6, 24, Math.PI);
    geo.rotateZ(Math.PI); // arc bulges toward -Y …
    geo.rotateX(-Math.PI / 2); // … which becomes +Z, the travel direction
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffc070,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 4, 16, Math.PI).rotateZ(Math.PI).rotateX(-Math.PI / 2), mat);
    mesh.add(inner);
    mesh.position.set(diePos.x, 0.75, diePos.z).addScaledVector(dir, 0.9);
    this.projectiles.add({
      team: 'player',
      mesh,
      vel: dir.multiplyScalar(CONFIG.sword.rangedSpeed),
      radius: CONFIG.sword.rangedRadius,
      damage: swordDamage(attackNumber, CONFIG.sword.rangedMultiplier * this.damageScale),
      lifetime: CONFIG.sword.rangedLifetime,
    });
  }
}
