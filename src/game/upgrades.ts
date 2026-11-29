import { CONFIG } from '../config';

/**
 * Permanent upgrades (bought in shops, kept forever via the save file) and the
 * pure function that turns owned levels into the numbers gameplay uses.
 */
export type UpgradeId = 'sword_edge' | 'long_dodge' | 'quick_dodge' | 'shockwave';
export type UpgradeLevels = Partial<Record<UpgradeId, number>>;

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  /** Description of the NEXT level, given the level about to be bought (1-based). */
  describe(level: number): string;
  costs: readonly number[];
}

const U = CONFIG.upgrades;

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'sword_edge',
    name: 'Honed Edge',
    describe: (l) => `Sword damage +${Math.round(U.swordEdge.perLevel * 100 * l)}%`,
    costs: U.swordEdge.costs,
  },
  {
    id: 'long_dodge',
    name: 'Long Roll',
    describe: (l) => `Dodge rolls ${CONFIG.dodge.tumbles + U.longDodge.perLevel * l} faces`,
    costs: U.longDodge.costs,
  },
  {
    id: 'quick_dodge',
    name: 'Quick Recovery',
    describe: (l) => `Dodge cooldown −${Math.round(U.quickDodge.perLevel * 1000 * l)} ms`,
    costs: U.quickDodge.costs,
  },
  {
    id: 'shockwave',
    name: 'Shockwave',
    describe: () => 'New ability (Q / B): blast every droid near you',
    costs: U.shockwave.costs,
  },
];

export function upgradeDef(id: UpgradeId): UpgradeDef {
  return UPGRADES.find((u) => u.id === id)!;
}

export function maxLevel(id: UpgradeId): number {
  return upgradeDef(id).costs.length;
}

/** Price of the next level, or null if maxed. */
export function nextCost(id: UpgradeId, owned: UpgradeLevels): number | null {
  const lvl = owned[id] ?? 0;
  const costs = upgradeDef(id).costs;
  return lvl < costs.length ? costs[lvl] : null;
}

export interface PlayerStats {
  swordMultiplier: number;
  dodgeTumbles: number;
  dodgeCooldown: number;
  shockwave: boolean;
}

export function deriveStats(owned: UpgradeLevels): PlayerStats {
  const lv = (id: UpgradeId) => Math.min(owned[id] ?? 0, maxLevel(id));
  return {
    swordMultiplier: 1 + U.swordEdge.perLevel * lv('sword_edge'),
    dodgeTumbles: CONFIG.dodge.tumbles + U.longDodge.perLevel * lv('long_dodge'),
    dodgeCooldown: Math.max(0.1, CONFIG.dodge.cooldown - U.quickDodge.perLevel * lv('quick_dodge')),
    shockwave: lv('shockwave') > 0,
  };
}
