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
import { DamageNumbers } from '../ui/DamageNumbers';
import { Hud } from '../ui/Hud';
import { Menu } from '../ui/Menu';
import { Arena } from '../world/Arena';
import { CameraRig } from '../world/CameraRig';
import { ExitGate } from '../world/ExitGate';
import { Encounter } from './Encounter';
import { FIRST_COMBAT_ROOM } from './rooms';

type Phase = 'menu' | 'playing' | 'dying' | 'leaving';

/** Top-level orchestration: owns the scene, the run, and the phase. */
export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
  private readonly rig = new CameraRig(this.camera);
  private readonly input: Input;
  private readonly arena: Arena;
  private readonly view: DieView;
  private readonly hud: Hud;
  private readonly menu: Menu;
  private readonly spot: THREE.SpotLight;
  private readonly projectiles: Projectiles;
  private readonly debris: Debris;
  private readonly enemies: EnemyManager;
  private readonly sword: Sword;
  private readonly dmg: DamageNumbers;
  private readonly gate: ExitGate;
  private encounter!: Encounter;
  private die!: DieState;
  private ctl!: DieController;
  private phase: Phase = 'menu';
  private phaseTimer = 0;
  private hitIframes = 0;
  private last = performance.now();
  private readonly moveDir = new THREE.Vector3();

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
    this.scene.fog = new THREE.FogExp2(0x000000, 0.03);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;

    this.scene.add(new THREE.HemisphereLight(0x4a4660, 0x050407, 0.5));
    const key = new THREE.DirectionalLight(0xfff1e0, 1.6);
    key.position.set(-8, 16, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -18;
    sc.right = sc.top = 18;
    sc.near = 1;
    sc.far = 50;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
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

    this.arena = new Arena(this.scene, 15);
    this.view = new DieView(this.scene);
    this.projectiles = new Projectiles(this.scene);
    this.debris = new Debris(this.scene);
    this.gate = new ExitGate(this.scene, new THREE.Vector3(0, 0, -13));
    this.input = new Input(this.renderer.domElement);
    this.dmg = new DamageNumbers(root);
    this.hud = new Hud(root);
    this.hud.setHelp(
      `<b>WASD</b> roll · <b>Shift</b> dodge · <b>LMB</b> ranged · <b>RMB</b> swing · <b>mouse</b> look<br/>
       pad: <b>L-stick</b> roll · <b>A</b> dodge · <b>RT</b> ranged · <b>X</b> swing · <b>R-stick</b> look<br/>
       <span class="dbg">TEST KEYS · <b>H</b> take hit · <b>R</b> restore 3 faces</span>`,
    );
    this.menu = new Menu(root, () => this.startRun());

    const game = this;
    const ctx: EnemyContext = {
      scene: this.scene,
      projectiles: this.projectiles,
      debris: this.debris,
      arena: this.arena,
      get playerPos() {
        return game.ctl.pose.pos;
      },
      get playerRadius() {
        return game.ctl.radius;
      },
      hitPlayer: () => this.hitPlayer(),
      shake: (a) => this.rig.addShake(a),
    };
    this.enemies = new EnemyManager(ctx, (e, amount, killed) => {
      this.dmg.show(e.pos.clone().setY(e.radius + 0.6), amount, amount >= 15);
      this.debris.flash(e.pos.clone().setY(1), 0xffc070, 3, 0.12);
      if (killed) this.updateEncounterHud();
    });
    this.sword = new Sword(this.projectiles, {
      onMelee: (origin, dir, damage) =>
        this.enemies.melee(origin, dir, CONFIG.sword.meleeRange, THREE.MathUtils.degToRad(CONFIG.sword.meleeArc), damage),
    }, this.scene);

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.newRunState();
    this.hud.visible = false;
    this.sword.visible = false;
    this.menu.show();
    (window as unknown as { __game: Game }).__game = this;
  }

  private newRunState() {
    this.enemies?.clear();
    this.projectiles.clear();
    this.dmg?.clear();
    this.gate.hide();
    this.hitIframes = 0;
    this.die = new DieState(faceByNumber(CONFIG.die.startNumber).index);
    this.ctl = new DieController(this.die, {
      onDodgeEnd: (changed) => {
        if (changed) this.hud.toast(`ATTACK ${this.die.activeNumber}`, 'good');
        this.view.pulseActive();
      },
      onFlickEnd: () => this.view.pulseActive(),
    });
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
    this.rig.snapTo(this.ctl.pose.pos);
    this.rig.yaw = 0;
    this.sword?.reset();

    this.encounter = new Encounter(
      FIRST_COMBAT_ROOM,
      (def) => this.enemies.spawn(def.type, def.x, def.z),
      {
        onWaveStart: (i, n) => this.hud.toast(i === n - 1 ? 'FINAL WAVE' : `WAVE ${i + 1}`, 'bad'),
        onCleared: () => {
          this.hud.toast('ROOM CLEARED', 'good');
          this.gate.show();
        },
      },
    );
  }

  startRun() {
    if (this.phase === 'playing') return;
    this.newRunState();
    this.phase = 'playing';
    this.menu.hide();
    this.hud.visible = true;
    this.sword.visible = true;
    this.hud.toast('TAKE REVENGE', 'info');
    this.phaseTimer = 1.4; // a breath before the first wave
  }

  /** A droid attack connected with the die. Returns false if dodged / invulnerable. */
  hitPlayer(): boolean {
    if (this.phase !== 'playing') return false;
    if (this.ctl.invulnerable) {
      this.hud.toast('DODGED', 'good');
      return false;
    }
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
    this.phaseTimer = CONFIG.death.dissolveTime + CONFIG.death.returnToMenuDelay;
    this.hud.toast('THE VOID TAKES YOU', 'bad');
  }

  private toMenu(subtitle: string) {
    this.phase = 'menu';
    this.hud.visible = false;
    this.sword.visible = false;
    this.enemies.clear();
    this.projectiles.clear();
    this.dmg.clear();
    this.menu.show(subtitle);
  }

  private updateEncounterHud() {
    const e = this.encounter;
    if (e.state === 'cleared') this.hud.setEncounter('ROOM CLEARED', 'the gate is open');
    else if (e.waveIndex < 0) this.hud.setEncounter('', '');
    else this.hud.setEncounter(`WAVE ${e.waveIndex + 1} / ${e.totalWaves}`, `${e.aliveCount} DROIDS`);
  }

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

    if (this.phase === 'playing') {
      if (this.input.keyPressed('KeyH')) this.hitPlayer();
      if (this.input.keyPressed('KeyR')) {
        const r = this.die.restoreFaces(3);
        this.hud.toast(r.length ? `+${r.length} FACES RESTORED` : 'NOTHING TO RESTORE', 'good');
      }
      this.hitIframes = Math.max(0, this.hitIframes - dt);
      this.rig.look(a.lookX, a.lookY);
      this.rig.moveDirection(a.moveX, a.moveY, this.moveDir);
      this.arena.filterMove(this.ctl.pose.pos, this.moveDir);
      this.ctl.update(dt, { move: this.moveDir, dodge: a.dodge });
      if (this.ctl.state === 'idle') this.arena.clamp(this.ctl.pose.pos);

      if (this.encounter.state === 'pending') {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) this.encounter.start();
      }
      this.encounter.update(dt);
      this.updateEncounterHud();
      if (this.gate.contains(this.ctl.pose.pos)) {
        this.phase = 'leaving';
        this.phaseTimer = 1.2;
        this.hud.toast('THE DIE ROLLS ON', 'good');
      }
    } else if (this.phase === 'dying') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.toMenu('The die dissolved into the void. Roll again.');
    } else if (this.phase === 'leaving') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.toMenu('Room cleared. More rooms, bosses and shops arrive in Stage 3.');
    }

    if (this.phase !== 'menu') {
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
    }
    this.debris.update(dt);
    this.gate.update(dt);

    this.view.setPose(this.ctl.pose);
    this.view.setBlink(this.hitIframes > 0 && this.phase === 'playing');
    this.view.update(dt, this.die.facesRemaining);
    this.rig.update(dt, this.ctl.pose.pos);
    this.spot.position.set(this.ctl.pose.pos.x + 1.5, 9, this.ctl.pose.pos.z + 2);
    this.spot.target.position.copy(this.ctl.pose.pos);
    this.hud.update(
      dt,
      this.die,
      this.ctl.visibleTopFace,
      this.ctl.isMoving() || this.ctl.state === 'flicking',
      this.ctl.dodgeCooldownFraction,
    );
    this.dmg.update(dt, this.camera, this.renderer.domElement.clientWidth, this.renderer.domElement.clientHeight);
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

  /** Test hook: advance the simulation without rendering every step. */
  simulate(seconds: number, step = 1 / 60) {
    const render = this.renderer.render.bind(this.renderer);
    this.renderer.render = () => {};
    try {
      for (let t = 0; t < seconds; t += step) this.tick(step);
    } finally {
      this.renderer.render = render;
    }
  }

  /** Test/inspection hook. */
  debugSnapshot() {
    return {
      phase: this.phase,
      state: this.ctl.state,
      active: this.die.activeNumber,
      top: D20_FACES[this.ctl.visibleTopFace].number,
      faces: this.die.facesRemaining,
      pos: this.ctl.pose.pos.toArray().map((v) => +v.toFixed(2)),
      invulnerable: this.ctl.invulnerable,
      wave: this.encounter.waveIndex,
      encounter: this.encounter.state,
      enemies: this.enemies.all.map((e) => `${e.type}:${e.hp}`),
    };
  }
}
