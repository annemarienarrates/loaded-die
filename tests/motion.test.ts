import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CONFIG } from '../src/config';
import { D20_FACES, D20_VERTICES, bottomFace, faceByNumber, worldNormal } from '../src/die/d20';
import { DieController } from '../src/die/DieController';
import { DieState } from '../src/die/DieState';
import { planTumble, evaluateTumble, restHeight, rollTargets, snapToRest } from '../src/die/tumble';

const DT = 1 / 120;
const none = () => ({ move: new Vector3(), dodge: false });

function make(startNumber = 20) {
  const state = new DieState(faceByNumber(startNumber).index);
  const ctl = new DieController(state);
  return { state, ctl };
}

function run(ctl: DieController, seconds: number, input = none) {
  for (let t = 0; t < seconds; t += DT) ctl.update(DT, input());
}

describe('tumble physics', () => {
  it('offers 3 edge rolls and 6 corner rolls from every face', () => {
    for (const f of D20_FACES) {
      const t = rollTargets(f.index);
      expect(t.filter((x) => !x.corner)).toHaveLength(3);
      expect(t.filter((x) => x.corner)).toHaveLength(6);
      for (const x of t.filter((x) => !x.corner)) expect(f.neighbors).toContain(x.face);
    }
  });

  it('each roll lands exactly flat on a face that shared an edge or corner', () => {
    const { ctl } = make();
    const r = CONFIG.die.radius;
    let corners = 0;
    for (let i = 0; i < 80; i++) {
      const dir = new Vector3(Math.cos(i * 1.7), 0, Math.sin(i * 1.7));
      const before = bottomFace(ctl.pose.q);
      const t = planTumble(ctl.pose, dir, r);
      if (t.corner) corners++;
      // Mid-roll nothing goes through the floor.
      for (const p of [0.25, 0.5, 0.75]) {
        const mid = { q: ctl.pose.q.clone(), pos: ctl.pose.pos.clone() };
        evaluateTumble(t, p, mid, r);
        for (const v of D20_VERTICES) {
          expect(mid.pos.y + v.clone().multiplyScalar(r).applyQuaternion(mid.q).y).toBeGreaterThan(-1e-6);
        }
      }
      evaluateTumble(t, 1, ctl.pose);
      // Before snapping, the landing must already be essentially exact.
      expect(worldNormal(t.toBottom, ctl.pose.q).y).toBeCloseTo(-1, 5);
      expect(ctl.pose.pos.y).toBeCloseTo(restHeight(r), 5);
      const after = snapToRest(ctl.pose, r);
      expect(after).toBe(t.toBottom);
      const shared = D20_FACES[after].vertexIds.filter((v) => D20_FACES[before].vertexIds.includes(v));
      expect(shared.length).toBeGreaterThanOrEqual(1);
    }
    expect(corners).toBeGreaterThan(0); // corner rolls actually get used
  });

  it('holds a straight line in any direction', () => {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + 0.1;
      const dir = new Vector3(Math.cos(a), 0, Math.sin(a));
      const { ctl } = make();
      const line = { origin: ctl.pose.pos.clone(), dir: dir.clone() };
      let maxLateral = 0;
      for (let i = 0; i < 30; i++) {
        evaluateTumble(planTumble(ctl.pose, dir, CONFIG.die.radius, line), 1, ctl.pose);
        snapToRest(ctl.pose, CONFIG.die.radius);
        const lat = Math.abs(ctl.pose.pos.x * dir.z - ctl.pose.pos.z * dir.x);
        maxLateral = Math.max(maxLateral, lat);
      }
      const forward = ctl.pose.pos.x * dir.x + ctl.pose.pos.z * dir.z;
      expect(forward).toBeGreaterThan(14);
      expect(maxLateral).toBeLessThan(0.2);
    }
  });

  it('rolling in one direction makes net progress in that direction', () => {
    const { ctl } = make();
    const dir = new Vector3(1, 0, 0);
    for (let i = 0; i < 12; i++) {
      evaluateTumble(planTumble(ctl.pose, dir, CONFIG.die.radius), 1, ctl.pose);
      snapToRest(ctl.pose, CONFIG.die.radius);
    }
    expect(ctl.pose.pos.x).toBeGreaterThan(4);
    expect(Math.abs(ctl.pose.pos.z)).toBeLessThan(ctl.pose.pos.x * 0.5);
  });
});

describe('normal movement vs dodge', () => {
  it('normal movement never changes the active attack number, then flicks it upright', () => {
    const { state, ctl } = make(20);
    let sawDifferentTop = false;
    for (let i = 0; i < 600; i++) {
      const a = i * 0.013;
      ctl.update(DT, { move: new Vector3(Math.cos(a), 0, Math.sin(a)), dodge: false });
      expect(state.activeNumber).toBe(20);
      if (ctl.state === 'rolling' && D20_FACES[ctl.visibleTopFace].number !== 20) sawDifferentTop = true;
    }
    expect(sawDifferentTop).toBe(true); // it really did roll onto other faces
    run(ctl, 1.0);
    expect(ctl.state).toBe('idle');
    expect(ctl.visibleTopFace).toBe(state.activeFace);
    expect(state.activeNumber).toBe(20);
  });

  it('dodge tumbles, is invulnerable throughout, and adopts the landing face', () => {
    const { state, ctl } = make(20);
    let first = true;
    let dodgeFrames = 0;
    let wasInvulnerableEveryDodgeFrame = true;
    const expectedTumbles = CONFIG.dodge.tumbles;
    let landed = 0;
    const ctl2 = new DieController(state, { onTumbleLanded: (d) => d && landed++ });
    for (let i = 0; i < 200; i++) {
      ctl2.update(DT, { move: new Vector3(0, 0, -1), dodge: first });
      first = false;
      if (ctl2.state === 'dodging') {
        dodgeFrames++;
        if (!ctl2.invulnerable) wasInvulnerableEveryDodgeFrame = false;
      }
      if (ctl2.state !== 'dodging' && dodgeFrames > 0) break;
    }
    expect(landed).toBe(expectedTumbles);
    expect(wasInvulnerableEveryDodgeFrame).toBe(true);
    // Corner rolls take up to ~1.7× an edge roll.
    expect(dodgeFrames * DT).toBeLessThan(expectedTumbles * CONFIG.dodge.tumbleTime * 1.75 + 0.05);
    // Active face is whatever ended on top (it is intact).
    expect(state.activeFace).toBe(ctl2.visibleTopFace);
    void ctl;
  });

  it('dodge respects cooldown', () => {
    const { ctl } = make();
    let starts = 0;
    const c = new DieController(ctl.die, { onDodgeStart: () => starts++ });
    c.update(DT, { move: new Vector3(1, 0, 0), dodge: true });
    run(c, 0.25);
    c.update(DT, { move: new Vector3(1, 0, 0), dodge: true }); // still cooling down
    run(c, 0.1);
    expect(starts).toBe(1);
    run(c, CONFIG.dodge.cooldown + 0.2);
    c.update(DT, { move: new Vector3(1, 0, 0), dodge: true });
    run(c, 0.05);
    expect(starts).toBe(2);
  });

  it('dodge landing on a hole keeps the previous attack number', () => {
    const state = new DieState(faceByNumber(20).index);
    const ctl = new DieController(state);
    // Find where a dodge from this exact pose will land, then pre-destroy that face.
    const probe = new DieController(new DieState(faceByNumber(20).index));
    probe.update(DT, { move: new Vector3(0, 0, -1), dodge: true });
    run(probe, 0.5);
    const landingFace = probe.visibleTopFace;
    expect(landingFace).not.toBe(state.activeFace);
    state.intact[landingFace] = false; // simulate a hole there
    ctl.update(DT, { move: new Vector3(0, 0, -1), dodge: true });
    run(ctl, 0.5);
    expect(ctl.visibleTopFace === landingFace || ctl.state === 'flicking').toBe(true);
    expect(state.activeNumber).toBe(20);
    run(ctl, 1);
    expect(ctl.visibleTopFace).toBe(state.activeFace); // flicked back up to the 20
  });
});

describe('health and attack number rules', () => {
  it('each hit destroys exactly the active face, then re-rolls to a random survivor', () => {
    const state = new DieState(faceByNumber(17).index);
    expect(state.takeHit()).toBe(faceByNumber(17).index);
    expect(state.facesRemaining).toBe(19);
    expect(state.activeNumber).not.toBe(17);
    expect(state.isIntact(state.activeFace)).toBe(true);
    const second = state.activeFace;
    expect(state.takeHit()).toBe(second);
    expect(state.isIntact(second)).toBe(false);
  });

  it('the re-roll is uniform over surviving faces (not biased low)', () => {
    let seed = 7;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const counts = new Array(21).fill(0);
    for (let run = 0; run < 4000; run++) {
      const s = new DieState(faceByNumber(20).index, rng);
      s.takeHit();
      counts[s.activeNumber]++;
    }
    expect(counts[20]).toBe(0);
    for (let n = 1; n <= 19; n++) {
      expect(counts[n]).toBeGreaterThan(130); // ~210 expected each
      expect(counts[n]).toBeLessThan(300);
    }
  });

  it('active face is never a hole; dies at zero faces', () => {
    const state = new DieState(0);
    let died = false;
    state.on((e) => e.type === 'died' && (died = true));
    for (let i = 0; i < 19; i++) {
      state.takeHit();
      expect(state.isIntact(state.activeFace)).toBe(true);
    }
    expect(state.facesRemaining).toBe(1);
    expect(died).toBe(false);
    state.takeHit();
    expect(state.facesRemaining).toBe(0);
    expect(died).toBe(true);
    expect(state.takeHit()).toBeNull();
  });

  it('healing restores most-recent losses, keeps numbers, caps at 20', () => {
    const state = new DieState(faceByNumber(20).index);
    state.takeHit(); // 20 gone, active re-rolls
    const restored = state.restoreFaces(4);
    expect(restored).toEqual([faceByNumber(20).index]); // only 1 was missing: rest wasted
    expect(state.facesRemaining).toBe(20);
    expect(D20_FACES[restored[0]].number).toBe(20);
  });
});
