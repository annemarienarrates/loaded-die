import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CONFIG } from '../config';
import { D20_FACES, faceByNumber } from '../die/d20';
import { DieController } from '../die/DieController';
import { DieState } from '../die/DieState';
import { DieView } from '../die/DieView';
import { TestTurret } from '../debug/TestTurret';
import { Input } from '../input/Input';
import { Hud } from '../ui/Hud';
import { Menu } from '../ui/Menu';
import { Arena } from '../world/Arena';
import { CameraRig } from '../world/CameraRig';

type Phase = 'menu' | 'playing' | 'dying';

/** Top-level orchestration: owns the scene, the run, and the phase (menu / playing / dying). */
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
  private readonly turret: TestTurret;
  private readonly spot: THREE.SpotLight;
  private die!: DieState;
  private ctl!: DieController;
  private phase: Phase = 'menu';
  private deathTimer = 0;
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
    this.scene.fog = new THREE.FogExp2(0x000000, 0.032);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;

    this.scene.add(new THREE.HemisphereLight(0x4a4660, 0x050407, 0.45));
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
    this.turret = new TestTurret(this.scene, new THREE.Vector3(0, 0, -10));
    this.input = new Input(this.renderer.domElement);
    this.hud = new Hud(root);
    this.hud.setHelp(
      `<b>WASD</b> roll · <b>Shift</b> dodge · <b>mouse</b> look<br/>
       pad: <b>L-stick</b> roll · <b>A</b> dodge · <b>R-stick</b> look<br/>
       <span class="dbg">TEST KEYS · <b>T</b> turret on/off · <b>H</b> take hit · <b>R</b> restore 3 faces</span>`,
    );
    this.menu = new Menu(root, () => this.startRun());

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.newRunState();
    this.hud.visible = false;
    this.menu.show();
    (window as unknown as { __game: Game }).__game = this;
  }

  private newRunState() {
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
  }

  startRun() {
    if (this.phase === 'playing') return;
    this.newRunState();
    this.turret.setEnabled(true);
    this.phase = 'playing';
    this.menu.hide();
    this.hud.visible = true;
    this.hud.toast('TAKE REVENGE', 'info');
  }

  /** An enemy attack connected with the die. Returns false if dodged. */
  hitPlayer(): boolean {
    if (this.phase !== 'playing') return false;
    if (this.ctl.invulnerable) {
      this.hud.toast('DODGED', 'good');
      return false;
    }
    this.die.takeHit();
    this.ctl.holdFlick(0.4); // let the break read before the die hops to its new face
    return true;
  }

  private beginDeath() {
    this.phase = 'dying';
    this.ctl.kill();
    this.turret.setEnabled(false);
    this.view.dissolve();
    this.deathTimer = CONFIG.death.dissolveTime + CONFIG.death.returnToMenuDelay;
    this.hud.toast('THE VOID TAKES YOU', 'bad');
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
      if (this.input.keyPressed('KeyT')) {
        this.turret.setEnabled(!this.turret.enabled);
        this.hud.toast(this.turret.enabled ? 'TEST TURRET ON' : 'TEST TURRET OFF');
      }
      if (this.input.keyPressed('KeyH')) this.hitPlayer();
      if (this.input.keyPressed('KeyR')) {
        const r = this.die.restoreFaces(3);
        this.hud.toast(r.length ? `+${r.length} FACES RESTORED` : 'NOTHING TO RESTORE', 'good');
      }
      this.rig.look(a.lookX, a.lookY);
      this.rig.moveDirection(a.moveX, a.moveY, this.moveDir);
      this.arena.filterMove(this.ctl.pose.pos, this.moveDir);
      this.ctl.update(dt, { move: this.moveDir, dodge: a.dodge });
      if (this.ctl.state === 'idle') this.arena.clamp(this.ctl.pose.pos);
      this.turret.update(dt, this.ctl.pose.pos, this.ctl.radius * 0.85, () => this.hitPlayer());
    } else if (this.phase === 'dying') {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) {
        this.phase = 'menu';
        this.hud.visible = false;
        this.menu.show('The die dissolved into the void. Roll again.');
      }
    }

    this.view.setPose(this.ctl.pose);
    this.view.update(dt, this.die.facesRemaining);
    this.rig.update(dt, this.ctl.pose.pos);
    this.spot.position.set(this.ctl.pose.pos.x + 1.5, 9, this.ctl.pose.pos.z + 2);
    this.spot.target.position.copy(this.ctl.pose.pos);
    this.hud.update(dt, this.die, this.ctl.visibleTopFace, this.ctl.isMoving() || this.ctl.state === 'flicking', this.ctl.dodgeCooldownFraction);
    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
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
    };
  }
}
