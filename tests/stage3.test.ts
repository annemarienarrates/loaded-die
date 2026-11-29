import { describe, expect, it } from 'vitest';
import { faceByNumber } from '../src/die/d20';
import { DieState } from '../src/die/DieState';
import { LEVELS } from '../src/game/levels';
import { Run } from '../src/game/Run';
import { takeOffer, viewOffer } from '../src/game/shop';
import { deriveStats, nextCost } from '../src/game/upgrades';
import { KeyValueStorage, SAVE_KEY, SaveSystem, sanitize } from '../src/save/SaveSystem';
import { clampToShape, exitPoints, filterMoveForShape, mapNormalized } from '../src/world/shape';
import { CONFIG } from '../src/config';

class MemStore implements KeyValueStorage {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

describe('arena shapes', () => {
  it('clamps inside circles and rectangles', () => {
    const p = { x: 30, z: 0 };
    clampToShape({ kind: 'circle', radius: 10 }, p, 1);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(9);
    const q = { x: 30, z: -30 };
    clampToShape({ kind: 'rect', width: 20, depth: 10 }, q, 1);
    expect(q).toEqual({ x: 9, z: -4 });
  });
  it('blocks outward movement at the edge only', () => {
    const d = { x: 1, z: 0.5 };
    filterMoveForShape({ kind: 'rect', width: 20, depth: 20 }, { x: 9.5, z: 0 }, d, 1);
    expect(d).toEqual({ x: 0, z: 0.5 });
  });
  it('maps normalised layouts inside any shape and puts gates on the far side', () => {
    for (const s of [{ kind: 'circle', radius: 12 } as const, { kind: 'rect', width: 15, depth: 30 } as const]) {
      for (const [u, v] of [[1, 1], [-1, -1], [0.5, -0.9]]) {
        const p = mapNormalized(s, u, v);
        const c = { ...p };
        clampToShape(s, c, 0.5);
        expect(c).toEqual(p);
      }
      for (const g of exitPoints(s, 2)) expect(g.z).toBeLessThan(0);
    }
  });
});

describe('levels and runs', () => {
  it('every level starts with one room choice and ends with the boss', () => {
    for (const lv of LEVELS) {
      expect(lv.steps[0]).toHaveLength(1);
      expect(lv.steps[lv.steps.length - 1]).toEqual(['boss']);
      expect(lv.boss.heal).toBeGreaterThanOrEqual(2);
      expect(lv.boss.heal).toBeLessThanOrEqual(4);
    }
  });
  it('walks a level step by step and refuses illegal rooms', () => {
    const run = new Run(LEVELS);
    run.enter('combat');
    expect(() => run.enter('boss')).toThrow();
    for (let i = 1; i < run.level.steps.length; i++) run.enter(run.nextOptions()[0]);
    expect(run.room).toBe('boss');
    expect(run.nextOptions()).toEqual([]);
    run.nextLevel();
    expect(run.levelIndex).toBe(1);
    expect(run.nextOptions()).toEqual(['combat']);
  });
});

describe('economy', () => {
  it('face repair costs pips, heals one face, and gets pricier', () => {
    const run = new Run(LEVELS);
    const save = new SaveSystem(null);
    const die = new DieState(faceByNumber(20).index);
    expect(viewOffer({ kind: 'repair' }, run, save, die).blocked).toBe('no faces missing');
    die.takeHit();
    die.takeHit();
    run.addPips(100);
    const first = run.repairCost();
    expect(takeOffer({ kind: 'repair' }, run, save, die)).toBe(true);
    expect(die.facesRemaining).toBe(19);
    expect(run.pips).toBe(100 - first);
    expect(run.repairCost()).toBe(first + CONFIG.economy.faceRepairStep);
  });
  it('cannot buy what you cannot afford', () => {
    const run = new Run(LEVELS);
    const save = new SaveSystem(null);
    const die = new DieState(0);
    expect(takeOffer({ kind: 'upgrade', id: 'sword_edge' }, run, save, die)).toBe(false);
    expect(save.level('sword_edge')).toBe(0);
  });
  it('upgrades are permanent: they survive a new SaveSystem (i.e. death and reload)', () => {
    const store = new MemStore();
    const run = new Run(LEVELS);
    run.addPips(1000);
    const save = new SaveSystem(store);
    const die = new DieState(0);
    expect(takeOffer({ kind: 'upgrade', id: 'sword_edge' }, run, save, die)).toBe(true);
    expect(takeOffer({ kind: 'upgrade', id: 'long_dodge' }, run, save, die)).toBe(true);
    const reloaded = new SaveSystem(store);
    expect(reloaded.level('sword_edge')).toBe(1);
    const stats = deriveStats(reloaded.data.upgrades);
    expect(stats.swordMultiplier).toBeCloseTo(1.15);
    expect(stats.dodgeTumbles).toBe(CONFIG.dodge.tumbles + 1);
  });
  it('upgrades cap at their max level', () => {
    const owned = { sword_edge: 3 };
    expect(nextCost('sword_edge', owned)).toBeNull();
    expect(deriveStats({ sword_edge: 99 }).swordMultiplier).toBeCloseTo(1.45);
  });
});

describe('save file', () => {
  it('survives garbage and tampering', () => {
    const store = new MemStore();
    store.setItem(SAVE_KEY, '{not json');
    expect(new SaveSystem(store).data.upgrades).toEqual({});
    const s = sanitize({ upgrades: { sword_edge: 50, long_dodge: -3, hacked: 9 }, stats: { runs: 'lots' } });
    expect(s.upgrades).toEqual({ sword_edge: 3 });
    expect(s.stats.runs).toBe(0);
  });
  it('plays on without storage', () => {
    const s = new SaveSystem(null);
    s.grantUpgrade('shockwave');
    expect(s.level('shockwave')).toBe(1);
    expect(s.available).toBe(false);
  });
});
