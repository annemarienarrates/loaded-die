import * as THREE from 'three';
import { CONFIG } from '../config';
import { DieState } from '../die/DieState';
import { Arbiter } from '../enemies/Arbiter';
import { EnemyManager } from '../enemies/EnemyManager';
import { SaveSystem } from '../save/SaveSystem';
import { WorldLabels } from '../ui/WorldLabels';
import { Arena } from '../world/Arena';
import { ExitGate, GateKind } from '../world/ExitGate';
import { Pedestal } from '../world/Pedestal';
import { Pickups } from '../world/Pickups';
import { Encounter } from './Encounter';
import { CHALLENGE_ENCOUNTERS, COMBAT_ENCOUNTERS } from './encounters';
import { RoomKind, arenaFor } from './levels';
import { Run } from './Run';
import { Offer, takeOffer, viewOffer } from './shop';
import { UPGRADES, nextCost } from './upgrades';

/** Everything a room needs from the game, passed in rather than reached for. */
export interface RoomServices {
  scene: THREE.Scene;
  labels: WorldLabels;
  enemies: EnemyManager;
  pickups: Pickups;
  run: Run;
  save: SaveSystem;
  die: () => DieState;
  rng: () => number;
  toast(text: string, kind?: 'good' | 'bad' | 'info'): void;
  /** Called once when the room's main business is done (droids dead, boss down). */
  onCleared(room: Room): void;
}

/**
 * One room: its floor, its contents (droids / pedestals / boss) and its exit gates.
 * Gates open when the room is cleared and lead to the next step's choices.
 */
export class Room {
  readonly arena: Arena;
  readonly gates: ExitGate[] = [];
  readonly pedestals: Pedestal[] = [];
  encounter: Encounter | null = null;
  boss: Arbiter | null = null;
  cleared = false;
  /** Text for the HUD's interact prompt, or null. */
  prompt: string | null = null;
  private bossDelay = 1.6;

  constructor(
    readonly kind: RoomKind,
    private readonly s: RoomServices,
  ) {
    const { shape, style } = arenaFor(kind, s.run.level, s.rng);
    this.arena = new Arena(s.scene, shape, style);

    // Gates for the next step (or a single "onward" gate after the boss).
    const options = s.run.nextOptions();
    const kinds: GateKind[] = kind === 'boss' ? ['exit'] : options;
    this.arena.exits(kinds.length).forEach((p, i) => this.gates.push(new ExitGate(s.scene, p, kinds[i], s.labels)));

    if (kind === 'combat' || kind === 'challenge') this.setupEncounter(kind);
    if (kind === 'shop') this.setupShop();
    if (kind === 'reward') this.setupReward();
    if (kind === 'shop' || kind === 'reward') this.clear(); // nothing to fight: doors open at once
  }

  get waveLabel(): string {
    const e = this.encounter;
    if (this.kind === 'boss') return this.boss?.alive ? '' : 'BOSS DEFEATED';
    if (!e) return this.kind === 'shop' ? 'SHOP' : this.kind === 'reward' ? 'REWARD' : '';
    if (e.state === 'cleared') return 'ROOM CLEARED';
    if (e.waveIndex < 0) return '';
    return `WAVE ${e.waveIndex + 1} / ${e.totalWaves}`;
  }

  get droidsLabel(): string {
    const e = this.encounter;
    if (this.cleared) return this.gates.length > 1 ? 'choose a gate' : 'the gate is open';
    if (e && e.waveIndex >= 0) return `${e.aliveCount} DROIDS`;
    return '';
  }

  /** Which gate (if any) the die is standing in. */
  gateAt(p: THREE.Vector3): ExitGate | null {
    return this.gates.find((g) => g.contains(p)) ?? null;
  }

  update(dt: number, playerPos: THREE.Vector3, interact: boolean, started: boolean) {
    for (const g of this.gates) g.update(dt);
    if (started && this.encounter) {
      if (this.encounter.state === 'pending') this.encounter.start();
      this.encounter.update(dt);
    }
    if (started && this.kind === 'boss' && !this.boss && !this.cleared) {
      this.bossDelay -= dt;
      if (this.bossDelay <= 0) this.spawnBoss();
    }
    if (this.boss && !this.boss.alive && !this.cleared) this.clear();

    // Pedestals: highlight the nearest one in reach, take it on Interact.
    this.prompt = null;
    const die = this.s.die();
    let nearest: Pedestal | null = null;
    for (const p of this.pedestals) {
      p.update(dt);
      if (p.near(playerPos) && (!nearest || p.position.distanceTo(playerPos) < nearest.position.distanceTo(playerPos))) nearest = p;
    }
    for (const p of this.pedestals) {
      const view = viewOffer(p.offer, this.s.run, this.s.save, die);
      p.render(view, p === nearest);
      if (p === nearest) {
        this.prompt = view.blocked ? `${view.title} — ${view.blocked}` : `<b>E</b> / <b>Y</b> — take ${view.title}${view.price ? ` for ◆ ${view.price}` : ''}`;
        if (interact && !view.blocked && takeOffer(p.offer, this.s.run, this.s.save, die)) {
          p.take();
          this.s.toast(view.price ? `BOUGHT ${view.title.toUpperCase()}` : view.title.toUpperCase(), 'good');
          if (p.offer.kind === 'gift-pips' || p.offer.kind === 'gift-face') {
            for (const other of this.pedestals) if (other !== p) other.take(); // reward: pick one
          }
        }
      }
    }
  }

  private clear() {
    if (this.cleared) return;
    this.cleared = true;
    for (const g of this.gates) g.show();
    this.s.pickups.collectAll();
    this.s.onCleared(this);
  }

  private setupEncounter(kind: 'combat' | 'challenge') {
    const pool = kind === 'challenge' ? CHALLENGE_ENCOUNTERS : COMBAT_ENCOUNTERS;
    const waves = pool[Math.floor(this.s.rng() * pool.length)];
    const difficulty = this.s.run.level.difficulty;
    this.encounter = new Encounter(
      waves,
      (def) => {
        const p = this.arena.map(def.x, def.z);
        return this.s.enemies.spawn(def.type, p.x, p.z, difficulty);
      },
      {
        onWaveStart: (i, n) => this.s.toast(i === n - 1 && n > 1 ? 'FINAL WAVE' : `WAVE ${i + 1}`, 'bad'),
        onCleared: () => {
          if (kind === 'challenge') {
            const bonus = Math.round(CONFIG.economy.challengeBonus * difficulty);
            this.s.run.addPips(bonus);
            this.s.toast(`CHALLENGE BEATEN · +${bonus} PIPS`, 'good');
          } else {
            this.s.toast('ROOM CLEARED', 'good');
          }
          this.clear();
        },
      },
    );
  }

  private setupShop() {
    const owned = this.s.save.data.upgrades;
    const available = UPGRADES.filter((u) => nextCost(u.id, owned) !== null);
    // Shuffle, keep up to 3 upgrades, always offer a face repair.
    const picks = [...available].sort(() => this.s.rng() - 0.5).slice(0, 3);
    const offers: Offer[] = [{ kind: 'repair' }, ...picks.map((u) => ({ kind: 'upgrade', id: u.id }) as Offer)];
    const spots = offers.length;
    offers.forEach((o, i) => {
      const t = spots === 1 ? 0 : (i / (spots - 1)) * 2 - 1;
      const p = this.arena.map(t * 0.75, -0.05 + Math.abs(t) * 0.18);
      this.pedestals.push(new Pedestal(this.s.scene, this.s.labels, o, p));
    });
  }

  private setupReward() {
    const amount = Math.round(CONFIG.economy.rewardPips * this.s.run.level.difficulty);
    const offers: Offer[] = [{ kind: 'gift-pips', amount }, { kind: 'gift-face' }];
    offers.forEach((o, i) => {
      const p = this.arena.map(i === 0 ? -0.45 : 0.45, -0.1);
      this.pedestals.push(new Pedestal(this.s.scene, this.s.labels, o, p));
    });
  }

  private spawnBoss() {
    const lv = this.s.run.level;
    const p = this.arena.map(0, -0.15);
    this.boss = this.s.enemies.add(new Arbiter(this.s.enemies.context, p.x, p.z, lv.boss.health, lv.boss.name));
    this.s.toast(lv.boss.name, 'bad');
  }

  dispose() {
    for (const g of this.gates) g.dispose();
    for (const p of this.pedestals) p.dispose();
    this.arena.dispose();
  }
}
