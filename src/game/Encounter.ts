import { CONFIG } from '../config';

/**
 * A finite set of waves for one combat room. No endless spawning: when the last
 * wave's droids are all destroyed the encounter is cleared, permanently.
 * Spawn x/z are normalised (−1…1); the room maps them into its floor shape.
 * Pure logic — it only calls `spawn` and asks handles whether they're alive.
 */
export interface SpawnDef {
  type: string;
  x: number;
  z: number;
  /** Seconds after the wave starts. */
  delay?: number;
}

export interface WaveDef {
  spawns: SpawnDef[];
}

export interface EnemyHandle {
  readonly alive: boolean;
}

export type EncounterState = 'pending' | 'active' | 'between' | 'cleared';

export class Encounter {
  state: EncounterState = 'pending';
  waveIndex = -1;
  private waveTime = 0;
  private pause = 0;
  private queued: SpawnDef[] = [];
  private live: EnemyHandle[] = [];

  constructor(
    readonly waves: WaveDef[],
    private readonly spawn: (def: SpawnDef) => EnemyHandle,
    private readonly hooks: { onWaveStart?(i: number, total: number): void; onCleared?(): void } = {},
  ) {}

  get totalWaves() {
    return this.waves.length;
  }

  get aliveCount() {
    return this.live.filter((h) => h.alive).length + this.queued.length;
  }

  start() {
    if (this.state !== 'pending') return;
    this.beginWave(0);
  }

  update(dt: number) {
    if (this.state === 'active') {
      this.waveTime += dt;
      const due = this.queued.filter((s) => (s.delay ?? 0) <= this.waveTime);
      if (due.length) {
        this.queued = this.queued.filter((s) => !due.includes(s));
        for (const s of due) this.live.push(this.spawn(s));
      }
      if (this.queued.length === 0 && this.live.every((h) => !h.alive)) {
        if (this.waveIndex >= this.waves.length - 1) {
          this.state = 'cleared';
          this.hooks.onCleared?.();
        } else {
          this.state = 'between';
          this.pause = CONFIG.encounter.pauseBetweenWaves;
        }
      }
    } else if (this.state === 'between') {
      this.pause -= dt;
      if (this.pause <= 0) this.beginWave(this.waveIndex + 1);
    }
  }

  private beginWave(i: number) {
    this.waveIndex = i;
    this.waveTime = 0;
    this.queued = [...this.waves[i].spawns];
    this.live = [];
    this.state = 'active';
    this.hooks.onWaveStart?.(i, this.waves.length);
  }
}
