import { UPGRADES, UpgradeId, UpgradeLevels, maxLevel } from '../game/upgrades';

/**
 * Persistent progress, kept apart from gameplay code. Saves to the browser's
 * localStorage (later: a file on disk for desktop builds — swap the Storage).
 * Everything loaded is validated; a corrupt or tampered save falls back safely.
 */
export interface SaveData {
  version: 1;
  upgrades: UpgradeLevels;
  stats: {
    runs: number;
    deaths: number;
    bossesDefeated: number;
    /** Highest level index reached (0-based). */
    bestLevel: number;
    victories: number;
  };
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SAVE_KEY = 'loaded-die.save.v1';

export function emptySave(): SaveData {
  return { version: 1, upgrades: {}, stats: { runs: 0, deaths: 0, bossesDefeated: 0, bestLevel: 0, victories: 0 } };
}

function nonNegInt(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

export function sanitize(raw: unknown): SaveData {
  const out = emptySave();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  const ups = (r.upgrades ?? {}) as Record<string, unknown>;
  for (const def of UPGRADES) {
    const lvl = Math.min(nonNegInt(ups[def.id]), maxLevel(def.id));
    if (lvl > 0) out.upgrades[def.id] = lvl;
  }
  const st = (r.stats ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(out.stats) as (keyof SaveData['stats'])[]) out.stats[k] = nonNegInt(st[k]);
  return out;
}

function browserStorage(): KeyValueStorage | null {
  try {
    const s = window.localStorage;
    s.setItem('__ld_probe', '1');
    return s;
  } catch {
    return null; // private mode / blocked: play on without saving
  }
}

export class SaveSystem {
  data: SaveData;
  private readonly storage: KeyValueStorage | null;

  constructor(storage?: KeyValueStorage | null) {
    this.storage = storage === undefined ? browserStorage() : storage;
    this.data = this.load();
  }

  get available(): boolean {
    return this.storage !== null;
  }

  load(): SaveData {
    if (!this.storage) return emptySave();
    try {
      const raw = this.storage.getItem(SAVE_KEY);
      return raw ? sanitize(JSON.parse(raw)) : emptySave();
    } catch {
      return emptySave();
    }
  }

  save() {
    if (!this.storage) return;
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      /* storage full or blocked: keep playing */
    }
  }

  level(id: UpgradeId): number {
    return this.data.upgrades[id] ?? 0;
  }

  /** Raise an upgrade one level and save immediately. */
  grantUpgrade(id: UpgradeId) {
    const next = Math.min(this.level(id) + 1, maxLevel(id));
    this.data.upgrades[id] = next;
    this.save();
  }

  recordRunStart() {
    this.data.stats.runs++;
    this.save();
  }

  recordProgress(levelIndex: number) {
    this.data.stats.bestLevel = Math.max(this.data.stats.bestLevel, levelIndex);
    this.save();
  }

  recordBoss() {
    this.data.stats.bossesDefeated++;
    this.save();
  }

  recordDeath() {
    this.data.stats.deaths++;
    this.save();
  }

  recordVictory() {
    this.data.stats.victories++;
    this.save();
  }

  /** Wipe everything (Settings → reset progress, later). */
  reset() {
    this.data = emptySave();
    this.save();
  }
}
