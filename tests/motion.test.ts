import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CONFIG } from '../src/config';
import { D20_FACES, bottomFace, faceByNumber, worldNormal } from '../src/die/d20';
import { DieController } from '../src/die/DieController';
import { DieState } from '../src/die/DieState';
import { planTumble, evaluateTumble, restHeight, snapToRest } from '../src/die/tumble';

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
  it('each tumble lands flat on an edge-neighbour of the previous bottom face', () => {
    const { ctl } = make();
    const r = CONFIG.die.radius;
    for (let i = 0; i < 40; i++) {
      const dir = new Vector3(Math.cos(i * 1.7), 0, Math.sin(i * 1.7));
      const before = bottomFace(ctl.pose.q);
      const t = planTumble(ctl.pose, dir, r);
      evaluateTumble(t, 1, ctl.pose);
      // Before snapping, the landing must already be essentially exact.
      expect(worldNormal(t.toBottom, ctl.pose.q).y).toBeCloseTo(-1, 5);
      expect(ctl.pose.pos.y).toBeCloseTo(restHeight(r), 5);
      const after = snapToRest(ctl.pose, r);
      expect(after).toBe(t.toBottom);
      expect(D20_FACES[before].neighbors).toContain(after);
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
    expect(dodgeFrames * DT).toBeLessThan(expectedTumbles * CONFIG.dodge.tumbleTime + 0.05);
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
  it('each hit destroys exactly the active face; attack drops to lowest survivor', () => {
    const state = new DieState(faceByNumber(17).index);
    expect(state.takeHit()).toBe(faceByNumber(17).index);
    expect(state.facesRemaining).toBe(19);
    expect(state.activeNumber).toBe(1);
    state.takeHit(); // destroys the 1
    expect(state.activeNumber).toBe(2);
    expect(state.isIntact(faceByNumber(1).index)).toBe(false);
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
    state.takeHit(); // 20 gone, active -> 1
    const restored = state.restoreFaces(4);
    expect(restored).toEqual([faceByNumber(20).index]); // only 1 was missing: rest wasted
    expect(state.facesRemaining).toBe(20);
    expect(D20_FACES[restored[0]].number).toBe(20);
  });
});
