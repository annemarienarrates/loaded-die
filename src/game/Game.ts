import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CONFIG } from '../config';
import { Projectile, Projectiles } from '../combat/Projectiles';
import { Sword } from '../combat/Sword';
import { D20_FACES, faceByNumber } from '../die/d20';
import { DieController } from '../die/DieController';
import { DieState } from '../die/DieState';
import { DieView } from '../die/DieView';
import { EnemyContext } from '../enemies/Enemy';
import { EnemyManager } from '../enemies/EnemyManager';
import { Debris } from '../fx/Debris';
import { Input } from '../input/Input';
import { SaveSystem } from '../save/SaveSystem';
import { DamageNumbers } from '../ui/DamageNumbers';
import { Hud } from '../ui/Hud';
import { Menu } from '../ui/Menu';
import { WorldLabels } from '../ui/WorldLabels';
import { CameraRig } from '../world/CameraRig';
import { Pickups } from '../world/Pickups';
import { LEVELS, RoomKind } from './levels';
import { Room } from './Room';
import { Run } from './Run';
import { deriveStats } from './upgrades';

type Phase = 'menu' | 'playing' | 'transition' | 'dying';

/** Top-level orchestration: owns the scene, the run, rooms, and the phase. */
export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
  readonly save = new SaveSystem();
  private readonly rig = new CameraRig(this.camera);
  private readonly input: Input;
  private readonly view: DieView;
  private readonly hud: Hud;
  private readonly menu: Menu;
  private readonly labels: WorldLabels;
  private readonly spot: THREE.SpotLight;
  private readonly projectiles: Projectiles;
  private readonly debris: Debris;
  private readonly pickups: Pickups;
  private readonly enemies: EnemyManager;
  private readonly sword: Sword;
  private readonly dmg: DamageNumbers;
  private readonly fade: HTMLElement;
  private room: Room | null = null;
  private run = new Run(LEVELS);
  private die!: DieState;
  private ctl!: DieController;
  private phase: Phase = 'menu';
  private phaseTimer = 0;
  private roomStartDelay = 0;
  private pendingGate: (() => void) | null = null;
  private hitIframes = 0;
  private abilityCd = 0;
  private waves: { mesh: THREE.Mesh; age: number }[] = [];
  private last = performance.now();
  private readonly moveDir = new THREE.Vector3();
  private rng: () => number = Math.random;

  constructor(private readonly root: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    root.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x000000);
    this.scene.fog = new THREE.FogExp2(0x000000, 0.028);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;

    this.scene.add(new THREE.HemisphereLight(0x4a4660, 0x050407, 0.5));
    const key = new THREE.DirectionalLight(0xfff1e0, 1.6);
    key.position.set(-8, 16, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -20;
    sc.right = sc.top = 20;
    sc.near = 1;
    sc.far = 50;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.008;
    this.scene.add(key);
    const rimA = new THREE.PointLight(0x5fb4c9, 30, 40, 2);
    rimA.position.set(10, 5, -12);
    const rimB = new THREE.PointLight(0xa0466e, 22, 40, 2);
    rimB.position.set(-12, 4, 10);
    this.scene.add(rimA, rimB);
    this.spot = new THREE.SpotLight(0xffffff, 40, 18, 0.5, 0.6, 1.6);
    this.spot.castShadow = true;
    this.spot.shadow.mapSize.set(1024, 1024);
    this.scene.add(this.spot, this.spot.target);

    this.view = new DieView(this.scene);
    this.projectiles = new Projectiles(this.scene);
    this.debris = new Debris(this.scene);
    this.pickups = new Pickups(this.scene, (v) => this.run.addPips(v));
    this.input = new Input(this.renderer.domElement);
    this.labels = new WorldLabels(root);
    this.dmg = new DamageNumbers(root);
    this.hud = new Hud(root);
    this.hud.setHelp(
      `<b>WASD</b> roll · <b>Shift</b> dodge · <b>LMB</b> ranged · <b>RMB</b> swing · <b>E</b> take · <b>Q</b> ability<br/>
       pad: <b>L-stick</b> roll · <b>A</b> dodge · <b>RT</b> ranged · <b>X</b> swing · <b>Y</b> take · <b>B</b> ability<br/>
       <span class="dbg">TEST KEYS · <b>H</b> take hit · <b>R</b> restore 3 faces · <b>K</b> clear room · <b>P</b> +100 pips</span>`,
    );
    this.menu = new Menu(root, () => this.startRun());
    this.fade = document.createElement('div');
    this.fade.className = 'fade';
    root.appendChild(this.fade);

    const game = this;
    const ctx: EnemyContext = {
      scene: this.scene,
      projectiles: this.projectiles,
      debris: this.debris,
      get arena() {
        return game.room!.arena;
      },
      get playerPos() {
        return game.ctl.pose.pos;
      },
      get playerRadius() {
        return game.ctl.radius;
      },
      hitPlayer: () => this.hitPlayer(),
      shake: (a) => this.rig.addShake(a),
      summon: (type, u, v) => {
        const p = this.room!.arena.map(u, v);
        this.enemies.spawn(type, p.x, p.z, this.run.level.difficulty);
      },
    };
    this.enemies = new EnemyManager(ctx, (e, amount, killed) => {
      this.dmg.show(e.pos.clone().setY(e.radius + 0.6), amount, amount >= 15);
      this.debris.flash(e.pos.clone().setY(1), 0xffc070, 3, 0.12);
      if (killed) {
        const value = CONFIG.economy.pipsPerKill[e.type] ?? 0;
        this.pickups.spill(e.pos, Math.round(value * this.run.level.difficulty));
      }
    });
    this.sword = new Sword(
      this.projectiles,
      {
        onMelee: (origin, dir, damage) =>
          this.enemies.melee(origin, dir, CONFIG.sword.meleeRange, THREE.MathUtils.degToRad(CONFIG.sword.meleeArc), damage),
      },
      this.scene,
    );

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.newDie();
    this.enterRoomDirect('shop', true); // a quiet backdrop behind the title screen
    this.hud.visible = false;
    this.labels.hidden = true;
    this.sword.visible = false;
    this.menu.show(this.menuSubtitle(''));
    (window as unknown as { __game: Game }).__game = this;
  }

  // ───────────────────────────── run & rooms ─────────────────────────────

  private menuSubtitle(prefix: string): string {
    const st = this.save.data.stats;
    const ups = Object.values(this.save.data.upgrades).reduce((a, b) => a + (b ?? 0), 0);
    const tail = st.runs ? `Runs ${st.runs} · Bosses felled ${st.bossesDefeated} · Upgrades owned ${ups}` : '';
    return [prefix, tail].filter(Boolean).join('  —  ');
  }

  private newDie() {
    this.hitIframes = 0;
    this.die = new DieState(faceByNumber(CONFIG.die.startNumber).index);
    this.ctl = new DieController(this.die, { onDodgeEnd: () => this.view.pulseActive(), onFlickEnd: () => this.view.pulseActive() });
    this.die.on((e) => {
      if (e.type === 'faceDestroyed') {
        this.view.destroyFace(e.face);
        this.rig.addShake(0.6);
        this.hud.toast(`FACE ${D20_FACES[e.face].number} SHATTERED`, 'bad');
      }
      if (e.type === 'activeChanged') this.view.setActiveFace(e.to, true);
      if (e.type === 'facesRestored') for (const f of e.faces) this.view.restoreFace(f);
      if (e.type === 'died') this.beginDeath();
    });
    this.view.reset();
    this.view.setActiveFace(this.die.activeFace);
    this.view.setPose(this.ctl.pose);
    this.sword.reset();
    this.applyStats();
  }

  private applyStats() {
    const st = deriveStats(this.save.data.upgrades);
    this.ctl.tuning.dodgeTumbles = st.dodgeTumbles;
    this.ctl.tuning.dodgeCooldown = st.dodgeCooldown;
    this.sword.damageScale = st.swordMultiplier;
    return st;
  }

  startRun() {
    if (this.phase === 'playing' || this.phase === 'transition') return;
    this.run = new Run(LEVELS);
    this.save.recordRunStart();
    this.newDie();
    this.abilityCd = 0;
    this.enterRoom(this.run.nextOptions()[0]);
    this.phase = 'playing';
    this.menu.hide();
    this.hud.visible = true;
    this.labels.hidden = false;
    this.sword.visible = true;
  }

  /** Build a room for the next step and put the die at its entrance. */
  private enterRoom(kind: RoomKind) {
    this.run.enter(kind);
    this.enterRoomDirect(kind, false);
    if (this.run.stepIndex === 0) this.hud.toast(`LEVEL ${this.run.levelIndex + 1} · ${this.run.level.name}`, 'info');
    this.hud.setRoom(`LEVEL ${this.run.levelIndex + 1} · ${this.run.roomLabel} · ${kind.toUpperCase()}`);
  }

  private enterRoomDirect(kind: RoomKind, backdrop: boolean) {
    // Anything still on the floor is yours.
    this.pickups.flush();
    this.room?.dispose();
    this.enemies.clear();
    this.projectiles.clear();
    this.dmg.clear();
    const game = this;
    this.room = new Room(kind, {
      scene: this.scene,
      labels: this.labels,
      enemies: this.enemies,
      pickups: this.pickups,
      get run() {
        return game.run;
      },
      save: this.save,
      die: () => this.die,
      rng: this.rng,
      toast: (t, k) => this.hud.toast(t, k),
      onCleared: (room) => this.onRoomCleared(room),
    });
    const entry = this.room.arena.entry();
    this.ctl.teleport(entry.x, entry.z);
    this.ctl.facing.set(0, 0, -1);
    this.rig.yaw = 0;
    this.rig.zoom = kind === 'boss' ? 1.35 : 1;
    this.rig.snapTo(this.ctl.pose.pos);
    this.roomStartDelay = backdrop ? Infinity : 1.2;
  }

  private onRoomCleared(room: Room) {
    if (room.kind !== 'boss') return;
    const lv = this.run.level;
    const restored = this.die.restoreFaces(lv.boss.heal);
    this.run.addPips(lv.boss.pips);
    this.save.recordBoss();
    const wasted = lv.boss.heal - restored.length;
    this.hud.toast(
      `${lv.boss.name} FALLS · +${restored.length} FACES${wasted > 0 ? ` (${wasted} wasted)` : ''} · +${lv.boss.pips} PIPS`,
      'good',
    );
  }

  /** The die stepped into a gate. */
  private takeGate(kind: string) {
    this.phase = 'transition';
    this.fade.classList.add('on');
    this.phaseTimer = 0.4;
    this.pendingGate = () => {
      if (kind === 'exit') {
        if (this.run.isFinalLevel) {
          this.save.recordVictory();
          this.toMenu(this.menuSubtitle('The droids are scrap. You took revenge.'));
          return;
        }
        this.run.nextLevel();
        this.save.recordProgress(this.run.levelIndex);
        this.enterRoom(this.run.nextOptions()[0]);
      } else {
        this.enterRoom(kind as RoomKind);
      }
      this.phase = 'playing';
    };
  }

  /** A droid attack connected with the die. Returns false if dodged / invulnerable. */
  hitPlayer(): boolean {
    if (this.phase !== 'playing') return false;
    if (this.ctl.invulnerable) return false;
    if (this.hitIframes > 0) return false;
    this.die.takeHit();
    this.hitIframes = CONFIG.player.hitInvulnerability;
    this.ctl.holdFlick(0.4);
    return true;
  }

  private beginDeath() {
    this.phase = 'dying';
    this.ctl.kill();
    this.sword.visible = false;
    this.view.dissolve();
    this.save.recordDeath();
    this.phaseTimer = CONFIG.death.dissolveTime + CONFIG.death.returnToMenuDelay;
    this.hud.toast('THE VOID TAKES YOU', 'bad');
  }

  private toMenu(subtitle: string) {
    this.phase = 'menu';
    this.hud.visible = false;
    this.labels.hidden = true;
    this.sword.visible = false;
    this.fade.classList.remove('on');
    this.newDie();
    this.enterRoomDirect('shop', true);
    this.menu.show(subtitle);
  }

  private shockwave() {
    const st = CONFIG.upgrades.shockwave;
    const damage = Math.max(1, Math.round(this.die.activeNumber * st.damageMultiplier * this.sword.damageScale));
    this.enemies.melee(this.ctl.pose.pos.clone().setY(0), this.ctl.facing, st.radius, Math.PI * 2, damage);
    this.abilityCd = st.cooldown;
    this.rig.addShake(0.35);
    this.debris.flash(this.ctl.pose.pos.clone().setY(1), 0xffb347, 14, 0.3);
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    mesh.position.copy(this.ctl.pose.pos).setY(0.1);
    this.scene.add(mesh);
    this.waves.push({ mesh, age: 0 });
  }

  // ───────────────────────────── loop ─────────────────────────────

  private resize() {
    const w = this.root.clientWidth || window.innerWidth;
    const h = this.root.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  start() {
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.tick(dt);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  tick(dt: number) {
    const a = this.input.poll(dt);
    this.menu.pollPad();
    const stats = this.applyStats();
    const room = this.room!;

    if (this.phase === 'playing') {
      if (this.input.keyPressed('KeyH')) this.hitPlayer();
      if (this.input.keyPressed('KeyR')) this.die.restoreFaces(3);
      if (this.input.keyPressed('KeyK')) this.debugClearRoom();
      if (this.input.keyPressed('KeyP')) this.run.addPips(100);
      this.hitIframes = Math.max(0, this.hitIframes - dt);
      this.abilityCd = Math.max(0, this.abilityCd - dt);
      this.rig.look(a.lookX, a.lookY);
      this.rig.moveDirection(a.moveX, a.moveY, this.moveDir);
      room.arena.filterMove(this.ctl.pose.pos, this.moveDir);
      this.ctl.update(dt, { move: this.moveDir, dodge: a.dodge });
      if (this.ctl.state === 'idle') room.arena.clamp(this.ctl.pose.pos);
      if (stats.shockwave && a.ability && this.abilityCd <= 0) this.shockwave();

      this.roomStartDelay -= dt;
      room.update(dt, this.ctl.pose.pos, a.interact, this.roomStartDelay <= 0);
      const gate = room.gateAt(this.ctl.pose.pos);
      if (gate) this.takeGate(gate.kind);
    } else if (this.phase === 'transition') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0 && this.pendingGate) {
        const go = this.pendingGate;
        this.pendingGate = null;
        go();
        this.fade.classList.remove('on');
      }
    } else if (this.phase === 'dying') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.toMenu(this.menuSubtitle('The die dissolved into the void. Your upgrades remain.'));
    } else {
      room.update(dt, this.ctl.pose.pos, false, false);
    }

    if (this.phase === 'playing' || this.phase === 'dying') {
      this.sword.update(
        dt,
        this.ctl.pose.pos,
        this.ctl.facing,
        this.die.activeNumber,
        { melee: a.melee, ranged: a.ranged },
        this.phase === 'playing' && this.ctl.state !== 'dodging',
      );
      this.enemies.update(dt, this.camera);
      this.projectiles.update(dt, (p) => this.collide(p));
      this.pickups.update(dt, this.ctl.pose.pos);
    }
    this.debris.update(dt);
    for (const w of this.waves) {
      w.age += dt;
      const k = w.age / 0.35;
      w.mesh.scale.setScalar(0.5 + k * CONFIG.upgrades.shockwave.radius);
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k);
    }
    this.waves = this.waves.filter((w) => {
      if (w.age < 0.35) return true;
      this.scene.remove(w.mesh);
      w.mesh.geometry.dispose();
      return false;
    });

    this.view.setPose(this.ctl.pose);
    this.view.setBlink(this.hitIframes > 0 && this.phase === 'playing');
    this.view.update(dt, this.die.facesRemaining);
    this.rig.update(dt, this.ctl.pose.pos);
    this.spot.position.set(this.ctl.pose.pos.x + 1.5, 9, this.ctl.pose.pos.z + 2);
    this.spot.target.position.copy(this.ctl.pose.pos);

    this.hud.update(dt, this.die, this.ctl.visibleTopFace, this.ctl.isMoving() || this.ctl.state === 'flicking', this.ctl.dodgeCooldownFraction);
    this.hud.setEncounter(room.waveLabel, room.droidsLabel);
    this.hud.setPips(this.run.pips, dt);
    this.hud.setPrompt(this.phase === 'playing' ? room.prompt : null);
    this.hud.setAbility(stats.shockwave ? this.abilityCd / CONFIG.upgrades.shockwave.cooldown : null);
    const boss = this.enemies.boss;
    this.hud.setBoss(boss && !boss.spawning ? this.run.level.boss.name : null, boss ? boss.hp / boss.maxHp : 0, dt);

    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    this.dmg.update(dt, this.camera, w, h);
    this.labels.update(this.camera, w, h);
    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  }

  private collide(p: Projectile): boolean {
    if (p.team === 'player') return this.enemies.projectileHit(p);
    if (this.phase !== 'playing' || p.ignored.has('player')) return false;
    const d = p.mesh.position.distanceTo(this.ctl.pose.pos);
    if (d > this.ctl.radius * 0.85 + p.radius) return false;
    if (this.hitPlayer()) return true;
    p.ignored.add('player'); // dodged: it passes straight through
    return false;
  }

  // ───────────────────────────── test hooks ─────────────────────────────

  /** Destroy every droid in the room (test key K). */
  debugClearRoom() {
    for (const e of [...this.enemies.all]) if (!e.spawning && e.alive) this.enemies.damage(e, e.hp);
  }

  /** Advance the simulation without rendering every step. */
  simulate(seconds: number, step = 1 / 60) {
    const render = this.renderer.render.bind(this.renderer);
    this.renderer.render = () => {};
    try {
      for (let t = 0; t < seconds; t += step) this.tick(step);
    } finally {
      this.renderer.render = render;
    }
  }

  debugSnapshot() {
    return {
      phase: this.phase,
      state: this.ctl.state,
      active: this.die.activeNumber,
      faces: this.die.facesRemaining,
      pos: this.ctl.pose.pos.toArray().map((v) => +v.toFixed(2)),
      level: this.run.levelIndex,
      step: this.run.stepIndex,
      room: this.room?.kind,
      cleared: this.room?.cleared,
      gates: this.room?.gates.map((g) => g.kind),
      pips: this.run.pips,
      enemies: this.enemies.all.map((e) => `${e.type}:${e.hp}`),
      upgrades: this.save.data.upgrades,
    };
  }
}
