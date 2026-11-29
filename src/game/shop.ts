import { DieState } from '../die/DieState';
import { SaveSystem } from '../save/SaveSystem';
import { Run } from './Run';
import { UpgradeId, nextCost, upgradeDef } from './upgrades';

/**
 * What can sit on a pedestal, what it costs, and what buying it does.
 * Pure rules (no rendering) so the economy is testable.
 */
export type Offer =
  | { kind: 'repair' }
  | { kind: 'upgrade'; id: UpgradeId }
  | { kind: 'gift-pips'; amount: number }
  | { kind: 'gift-face' };

export interface OfferView {
  title: string;
  detail: string;
  price: number;
  /** null if it can be taken; otherwise why not. */
  blocked: string | null;
}

export function viewOffer(o: Offer, run: Run, save: SaveSystem, die: DieState): OfferView {
  switch (o.kind) {
    case 'repair': {
      const price = run.repairCost();
      const full = die.facesRemaining >= 20;
      return {
        title: 'Face Repair',
        detail: 'Restore 1 lost face (this run)',
        price,
        blocked: full ? 'no faces missing' : run.pips < price ? 'not enough pips' : null,
      };
    }
    case 'upgrade': {
      const def = upgradeDef(o.id);
      const lvl = save.level(o.id);
      const price = nextCost(o.id, save.data.upgrades);
      if (price === null) return { title: def.name, detail: 'Mastered', price: 0, blocked: 'already maxed' };
      const roman = ['I', 'II', 'III', 'IV'][lvl] ?? String(lvl + 1);
      return {
        title: `${def.name} ${def.costs.length > 1 ? roman : ''}`.trim(),
        detail: `${def.describe(lvl + 1)} · permanent`,
        price,
        blocked: run.pips < price ? 'not enough pips' : null,
      };
    }
    case 'gift-pips':
      return { title: `${o.amount} Pips`, detail: 'Take the hoard', price: 0, blocked: null };
    case 'gift-face': {
      const full = die.facesRemaining >= 20;
      return { title: 'Mend', detail: 'Restore 1 lost face', price: 0, blocked: full ? 'no faces missing' : null };
    }
  }
}

/** Attempt to take an offer. Returns true if it happened. */
export function takeOffer(o: Offer, run: Run, save: SaveSystem, die: DieState): boolean {
  const v = viewOffer(o, run, save, die);
  if (v.blocked) return false;
  if (!run.spend(v.price)) return false;
  switch (o.kind) {
    case 'repair':
      die.restoreFaces(1);
      run.repairsBought++;
      break;
    case 'upgrade':
      save.grantUpgrade(o.id);
      break;
    case 'gift-pips':
      run.addPips(o.amount);
      break;
    case 'gift-face':
      die.restoreFaces(1);
      break;
  }
  return true;
}
