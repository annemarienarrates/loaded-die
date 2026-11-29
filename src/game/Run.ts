import { CONFIG } from '../config';
import { LevelDef, RoomKind } from './levels';

/**
 * One attempt from the menu to death or victory. Pure state: which level and
 * step you're on, your pips, what you've bought this run.
 */
export class Run {
  pips = 0;
  levelIndex = 0;
  /** Index of the step the current room belongs to (−1 = not yet entered). */
  stepIndex = -1;
  room: RoomKind | null = null;
  repairsBought = 0;
  roomsCleared = 0;

  constructor(readonly levels: readonly LevelDef[]) {}

  get level(): LevelDef {
    return this.levels[this.levelIndex];
  }

  get isFinalLevel(): boolean {
    return this.levelIndex >= this.levels.length - 1;
  }

  /** Room choices for the next step of this level ([] once the boss step is done). */
  nextOptions(): RoomKind[] {
    return this.level.steps[this.stepIndex + 1] ?? [];
  }

  enter(kind: RoomKind) {
    const options = this.nextOptions();
    if (!options.includes(kind)) throw new Error(`Room "${kind}" is not an option here`);
    this.stepIndex++;
    this.room = kind;
  }

  nextLevel() {
    if (this.isFinalLevel) throw new Error('No next level');
    this.levelIndex++;
    this.stepIndex = -1;
    this.room = null;
  }

  addPips(n: number) {
    this.pips += Math.max(0, Math.round(n));
  }

  spend(n: number): boolean {
    if (n > this.pips) return false;
    this.pips -= n;
    return true;
  }

  repairCost(): number {
    return CONFIG.economy.faceRepairBase + CONFIG.economy.faceRepairStep * this.repairsBought;
  }

  /** "ROOM 3 / 7" */
  get roomLabel(): string {
    return `ROOM ${this.stepIndex + 1} / ${this.level.steps.length}`;
  }
}
