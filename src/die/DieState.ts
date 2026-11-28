import { D20_FACES, FACE_COUNT } from './d20';

/**
 * Health + attack-number rules. Pure logic, no rendering, no timing.
 *
 * Invariant (while alive): the active face is always an intact face, so the
 * attack number can never point at a hole.
 *
 * Rules (spec §3, §4 + design decisions):
 *  - 20 faces = 20 health. Each enemy hit destroys exactly one face: the ACTIVE face.
 *  - After the active face is destroyed, the attack number drops to the LOWEST
 *    surviving face's number.
 *  - Normal movement never changes the active face (handled by the controller simply
 *    never calling into here while walking).
 *  - A dodge that lands with an intact face on top makes that face active;
 *    landing on a hole keeps the previous active face.
 */
export type DieEvent =
  | { type: 'faceDestroyed'; face: number; newActive: number | null }
  | { type: 'activeChanged'; from: number; to: number; cause: 'dodge' | 'damage' }
  | { type: 'facesRestored'; faces: number[] }
  | { type: 'died' };

export class DieState {
  readonly intact: boolean[] = new Array(FACE_COUNT).fill(true);
  /** Destruction order; most recent last. Used to decide which faces healing restores. */
  private readonly lost: number[] = [];
  private _active: number;
  private listeners: ((e: DieEvent) => void)[] = [];

  constructor(startActiveFace: number) {
    this._active = startActiveFace;
  }

  on(fn: (e: DieEvent) => void): () => void {
    this.listeners.push(fn);
    return () => (this.listeners = this.listeners.filter((l) => l !== fn));
  }

  private emit(e: DieEvent) {
    for (const l of this.listeners) l(e);
  }

  get activeFace(): number {
    return this._active;
  }

  get activeNumber(): number {
    return D20_FACES[this._active].number;
  }

  get facesRemaining(): number {
    return this.intact.reduce((n, ok) => n + (ok ? 1 : 0), 0);
  }

  get isDead(): boolean {
    return this.facesRemaining === 0;
  }

  /** Surviving face numbers, ascending. For the HUD row. */
  survivingNumbers(): number[] {
    return D20_FACES.filter((f) => this.intact[f.index])
      .map((f) => f.number)
      .sort((a, b) => a - b);
  }

  isIntact(face: number): boolean {
    return this.intact[face];
  }

  /**
   * An enemy hit. Destroys the active face regardless of the attack's damage value.
   * Returns the destroyed face index, or null if already dead.
   */
  takeHit(): number | null {
    if (this.isDead) return null;
    const destroyed = this._active;
    this.intact[destroyed] = false;
    this.lost.push(destroyed);

    const lowest = this.lowestSurvivingFace();
    this.emit({ type: 'faceDestroyed', face: destroyed, newActive: lowest });
    if (lowest === null) {
      this.emit({ type: 'died' });
      return destroyed;
    }
    this._active = lowest;
    this.emit({ type: 'activeChanged', from: destroyed, to: lowest, cause: 'damage' });
    return destroyed;
  }

  /** Called once when a dodge finishes, with the face now pointing up. */
  dodgeLanded(topFace: number): boolean {
    if (this.isDead || !this.intact[topFace] || topFace === this._active) return false;
    const from = this._active;
    this._active = topFace;
    this.emit({ type: 'activeChanged', from, to: topFace, cause: 'dodge' });
    return true;
  }

  /**
   * Restore up to `count` destroyed faces (most recently lost first). Never exceeds 20.
   * Excess healing is simply wasted, as per spec §9.
   */
  restoreFaces(count: number): number[] {
    if (this.isDead) return [];
    const restored: number[] = [];
    while (restored.length < count && this.lost.length > 0) {
      const f = this.lost.pop()!;
      this.intact[f] = true;
      restored.push(f);
    }
    if (restored.length) this.emit({ type: 'facesRestored', faces: restored });
    return restored;
  }

  private lowestSurvivingFace(): number | null {
    let best: number | null = null;
    for (const f of D20_FACES) {
      if (this.intact[f.index] && (best === null || f.number < D20_FACES[best].number)) best = f.index;
    }
    return best;
  }
}
