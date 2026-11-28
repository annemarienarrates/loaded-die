import { describe, expect, it } from 'vitest';
import { circlesOverlap, inArc, swordDamage } from '../src/combat/hit';
import { Encounter, SpawnDef } from '../src/game/Encounter';

describe('sword damage', () => {
  it('equals the attack number (×1) and never drops below 1', () => {
    for (let n = 1; n <= 20; n++) expect(swordDamage(n, 1)).toBe(n);
    expect(swordDamage(1, 0.2)).toBe(1);
  });
});

describe('hit tests', () => {
  const o = { x: 0, z: 0 };
  const fwd = { x: 0, z: -1 };
  const arc = (150 * Math.PI) / 180;
  it('hits in front within range', () => {
    expect(inArc(o, fwd, { x: 0, z: -2 }, 0.5, 2.7, arc)).toBe(true);
    expect(inArc(o, fwd, { x: 1.5, z: -1 }, 0.5, 2.7, arc)).toBe(true);
  });
  it('misses behind and out of range', () => {
    expect(inArc(o, fwd, { x: 0, z: 2 }, 0.5, 2.7, arc)).toBe(false);
    expect(inArc(o, fwd, { x: 0, z: -4 }, 0.5, 2.7, arc)).toBe(false);
  });
  it('a big target at the arc edge still counts', () => {
    expect(inArc(o, fwd, { x: 2, z: 0.2 }, 1.2, 2.7, arc)).toBe(true);
  });
  it('overlapping circles', () => {
    expect(circlesOverlap(o, 1, { x: 1.5, z: 0 }, 0.6)).toBe(true);
    expect(circlesOverlap(o, 1, { x: 2, z: 0 }, 0.6)).toBe(false);
  });
});

describe('encounter', () => {
  function setup() {
    const spawned: { def: SpawnDef; alive: boolean }[] = [];
    const waves = [
      { spawns: [{ type: 'a', x: 0, z: 0 }, { type: 'a', x: 1, z: 0, delay: 0.5 }] },
      { spawns: [{ type: 'b', x: 0, z: 0 }] },
    ];
    let cleared = 0;
    const enc = new Encounter(
      waves,
      (def) => {
        const h = { def, alive: true };
        spawned.push(h);
        return h;
      },
      { onCleared: () => cleared++ },
    );
    return { enc, spawned, get cleared() { return cleared; } };
  }

  it('spawns on schedule and waits for every droid to die', () => {
    const s = setup();
    s.enc.start();
    s.enc.update(0.1);
    expect(s.spawned).toHaveLength(1);
    s.spawned[0].alive = false;
    s.enc.update(0.1);
    expect(s.enc.state).toBe('active'); // delayed spawn still queued
    s.enc.update(0.5);
    expect(s.spawned).toHaveLength(2);
    s.spawned[1].alive = false;
    s.enc.update(0.1);
    expect(s.enc.state).toBe('between');
  });

  it('is finite: clears after the last wave and never spawns again', () => {
    const s = setup();
    s.enc.start();
    for (let i = 0; i < 200; i++) {
      for (const h of s.spawned) h.alive = false;
      s.enc.update(0.1);
    }
    expect(s.enc.state).toBe('cleared');
    expect(s.cleared).toBe(1);
    expect(s.spawned).toHaveLength(3);
  });
});
