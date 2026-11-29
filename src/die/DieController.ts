import { Quaternion, Vector3 } from 'three';
import { CONFIG } from '../config';
import { D20_FACES, orientationWithFaceUp, topFace } from './d20';
import { DieState } from './DieState';
import { PathLine, Pose, Tumble, evaluateTumble, planTumble, restHeight, snapToRest, tumbleEase } from './tumble';

/**
 * Motion state machine for the Black Die. Deterministic, no rendering.
 *
 *   idle ──move──▶ rolling ──stop──▶ (idle) ──▶ flicking ──▶ idle
 *     └──dodge──▶ dodging ──end──▶ idle (active face may change)
 *
 * Normal rolling physically tumbles the die but NEVER touches the active face.
 * Dodging tumbles fast, grants invulnerability, and on landing hands the top face
 * to DieState.dodgeLanded(). Coming to rest flicks the active face upright.
 */
export type MotionState = 'idle' | 'rolling' | 'dodging' | 'flicking' | 'dead';

export interface ControlInput {
  /** Desired horizontal move direction in world space; zero vector = no input. */
  move: Vector3;
  /** True on the frame the dodge button went down. */
  dodge: boolean;
}

export interface MotionEvents {
  onTumbleLanded?(dodge: boolean): void;
  onDodgeStart?(): void;
  onDodgeEnd?(changedActive: boolean): void;
  onFlickStart?(): void;
  onFlickEnd?(): void;
}

export class DieController {
  readonly pose: Pose;
  state: MotionState = 'idle';
  /** Last direction the die moved. Sword aim uses this when stationary. */
  readonly facing = new Vector3(0, 0, -1);

  private tumble: Tumble | null = null;
  private progress = 0;
  private dodgeLeft = 0;
  private readonly dodgeDir = new Vector3();
  private dodgeBuffered = false;
  private cooldown = 0;
  private grace = 0;
  private idleTime = 0;
  /** Extra wait before an automatic flick (lets a face-break read before the die hops). */
  private flickHold = 0;

  /** The straight line the die is currently trying to roll along. */
  private line: PathLine | null = null;

  /** Values that upgrades can change at runtime. */
  readonly tuning = {
    dodgeTumbles: CONFIG.dodge.tumbles as number,
    dodgeCooldown: CONFIG.dodge.cooldown as number,
  };

  private flickFrom = new Quaternion();
  private flickTo = new Quaternion();

  constructor(
    readonly die: DieState,
    private readonly events: MotionEvents = {},
    readonly radius: number = CONFIG.die.radius,
  ) {
    const q = orientationWithFaceUp(die.activeFace, new Quaternion());
    this.pose = { q, pos: new Vector3(0, restHeight(radius), 0) };
    snapToRest(this.pose, radius);
  }

  get invulnerable(): boolean {
    return this.state === 'dodging' || this.grace > 0;
  }

  get dodgeReady(): boolean {
    return this.cooldown <= 0 && this.state !== 'dodging' && this.state !== 'dead';
  }

  /** 0 → ready, 1 → just used. For the HUD. */
  get dodgeCooldownFraction(): number {
    return Math.max(0, this.cooldown / this.tuning.dodgeCooldown);
  }

  /** Face physically on top right now (may differ from the active face while walking). */
  get visibleTopFace(): number {
    return topFace(this.pose.q);
  }

  isMoving(): boolean {
    return this.state === 'rolling' || this.state === 'dodging';
  }

  holdFlick(seconds: number) {
    this.flickHold = Math.max(this.flickHold, seconds);
  }

  kill() {
    this.state = 'dead';
    this.tumble = null;
  }

  teleport(x: number, z: number) {
    this.pose.pos.set(x, restHeight(this.radius), z);
    this.line = null;
  }

  update(dt: number, input: ControlInput) {
    if (this.state === 'dead') return;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.grace = Math.max(0, this.grace - dt);
    this.flickHold = Math.max(0, this.flickHold - dt);
    if (input.dodge) this.dodgeBuffered = true;

    const hasMove = input.move.lengthSq() > 1e-4;

    switch (this.state) {
      case 'idle':
        if (this.tryStartDodge(input)) break;
        if (hasMove) {
          this.startTumble(input.move, false);
          break;
        }
        this.idleTime += dt;
        if (
          this.flickHold <= 0 &&
          this.idleTime >= CONFIG.movement.flickDelay &&
          this.visibleTopFace !== this.die.activeFace
        ) {
          this.startFlick();
        }
        break;

      case 'rolling': {
        // A buffered dodge hurries the current step so dodge feels instant.
        const speedUp = this.dodgeBuffered && this.cooldown <= 0 ? 4 : 1;
        this.advance((dt * speedUp) / (CONFIG.movement.normalTumbleTime * this.tumble!.timeScale));
        if (this.progress >= 1) {
          this.finishTumble(false);
          if (this.tryStartDodge(input)) break;
          if (hasMove) this.startTumble(input.move, false);
          else this.goIdle();
        }
        break;
      }

      case 'dodging':
        this.advance(dt / (CONFIG.dodge.tumbleTime * this.tumble!.timeScale));
        if (this.progress >= 1) {
          this.finishTumble(true);
          this.dodgeLeft--;
          if (this.dodgeLeft > 0) {
            this.startTumble(this.dodgeDir, true);
          } else {
            this.endDodge();
            if (hasMove) this.startTumble(input.move, false);
            else this.goIdle();
          }
        }
        break;

      case 'flicking': {
        const speedUp = hasMove || this.dodgeBuffered ? 3 : 1;
        this.progress = Math.min(1, this.progress + (dt * speedUp) / CONFIG.movement.flickTime);
        const e = tumbleEase(this.progress);
        this.pose.q.slerpQuaternions(this.flickFrom, this.flickTo, e);
        this.pose.pos.y = restHeight(this.radius) + Math.sin(Math.PI * this.progress) * CONFIG.movement.flickHopHeight;
        if (this.progress >= 1) {
          this.pose.q.copy(this.flickTo);
          snapToRest(this.pose, this.radius);
          this.events.onFlickEnd?.();
          this.goIdle();
          this.idleTime = Infinity; // don't immediately re-check a flick
        }
        break;
      }
    }
  }

  private tryStartDodge(input: ControlInput): boolean {
    if (!this.dodgeBuffered) return false;
    if (this.cooldown > 0) {
      this.dodgeBuffered = false; // pressed during cooldown: drop it, no queued surprise dodges
      return false;
    }
    this.dodgeBuffered = false;
    const dir = input.move.lengthSq() > 1e-4 ? input.move : this.facing;
    this.dodgeDir.set(dir.x, 0, dir.z).normalize();
    this.dodgeLeft = this.tuning.dodgeTumbles;
    this.events.onDodgeStart?.();
    this.startTumble(this.dodgeDir, true);
    return true;
  }

  private startTumble(dir: Vector3, dodge: boolean) {
    const flat = new Vector3(dir.x, 0, dir.z).normalize();
    // Start a fresh line whenever the heading changes noticeably (or we were standing still).
    if (!this.line || this.state === 'idle' || this.state === 'flicking' || this.line.dir.dot(flat) < Math.cos(0.2)) {
      this.line = { origin: this.pose.pos.clone(), dir: flat };
    }
    this.tumble = planTumble(this.pose, flat, this.radius, this.line);
    this.progress = 0;
    this.state = dodge ? 'dodging' : 'rolling';
    this.facing.set(dir.x, 0, dir.z).normalize();
  }

  private advance(dp: number) {
    if (!this.tumble) return;
    this.progress = Math.min(1, this.progress + dp);
    evaluateTumble(this.tumble, tumbleEase(this.progress), this.pose, this.radius);
  }

  private finishTumble(dodge: boolean) {
    if (this.tumble) evaluateTumble(this.tumble, 1, this.pose);
    snapToRest(this.pose, this.radius);
    this.tumble = null;
    this.events.onTumbleLanded?.(dodge);
  }

  private endDodge() {
    const changed = this.die.dodgeLanded(this.visibleTopFace);
    this.cooldown = this.tuning.dodgeCooldown;
    this.grace = CONFIG.dodge.graceAfter;
    this.events.onDodgeEnd?.(changed);
  }

  private startFlick() {
    this.state = 'flicking';
    this.progress = 0;
    this.flickFrom.copy(this.pose.q);
    orientationWithFaceUp(this.die.activeFace, this.pose.q, this.flickTo);
    this.events.onFlickStart?.();
  }

  private goIdle() {
    this.state = 'idle';
    this.line = null;
    this.idleTime = 0;
  }

  /** Debug/inspection helper. */
  describe(): string {
    return `${this.state} active=${this.die.activeNumber} top=${D20_FACES[this.visibleTopFace].number}`;
  }
}
