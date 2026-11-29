/**
 * Unified keyboard/mouse + gamepad input. Gameplay reads actions, never raw keys.
 *
 * Keyboard & mouse (spec §5):  WASD move · Shift dodge · LMB ranged · RMB melee · mouse look
 * Controller (standard mapping, Xbox names / PlayStation names):
 *   Left stick move · Right stick camera
 *   A / Cross        dodge   (also LB / L1)
 *   RT / R2          ranged sword attack
 *   X / Square       melee sword swing   (also RB / R1)
 *   Y / Triangle     interact (buy / take)
 *   B / Circle       special ability
 *   Start / Options  pause / menu
 * Keyboard extras: E interact · Q ability
 */
export const GAMEPAD_BINDINGS = {
  dodge: [0, 4],
  ranged: [7],
  melee: [2, 5],
  interact: [3],
  ability: [1],
  pause: [9],
  confirm: [0],
} as const;

export interface Actions {
  moveX: number; // -1 left … +1 right (camera relative)
  moveY: number; // -1 back … +1 forward
  lookX: number; // radians-ish delta this frame
  lookY: number;
  dodge: boolean; // pressed this frame
  ranged: boolean; // held
  melee: boolean; // held
  pause: boolean; // pressed this frame
  interact: boolean; // pressed this frame
  ability: boolean; // pressed this frame
  usingGamepad: boolean;
}

const DEADZONE = 0.18;

function dz(v: number) {
  return Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE);
}

export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private mouseButtons = new Set<number>();
  private mouseDX = 0;
  private mouseDY = 0;
  private prevPad: boolean[] = [];
  private lastWasPad = false;
  mouseSensitivity = 1;
  stickSensitivity = 1;
  invertY = false;

  constructor(canvas: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      this.lastWasPad = false;
      if (['Space', 'ShiftLeft', 'ShiftRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousedown', (e) => {
      this.mouseButtons.add(e.button);
      this.lastWasPad = false;
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
    });
    window.addEventListener('mouseup', (e) => this.mouseButtons.delete(e.button));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });
  }

  /** True once per key press (keyboard codes, e.g. 'KeyH'). For debug keys and menus. */
  keyPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  poll(dt: number): Actions {
    const a: Actions = {
      moveX: 0,
      moveY: 0,
      lookX: this.mouseDX * this.mouseSensitivity,
      lookY: this.mouseDY * this.mouseSensitivity,
      dodge: this.pressed.has('ShiftLeft') || this.pressed.has('ShiftRight'),
      ranged: this.mouseButtons.has(0),
      melee: this.mouseButtons.has(2),
      pause: this.pressed.has('Escape'),
      interact: this.pressed.has('KeyE'),
      ability: this.pressed.has('KeyQ'),
      usingGamepad: this.lastWasPad,
    };
    if (this.keys.has('KeyW')) a.moveY += 1;
    if (this.keys.has('KeyS')) a.moveY -= 1;
    if (this.keys.has('KeyD')) a.moveX += 1;
    if (this.keys.has('KeyA')) a.moveX -= 1;

    const pad = navigator.getGamepads?.().find((p) => p && p.connected) ?? null;
    if (pad) {
      const btn = (i: number) => !!pad.buttons[i]?.pressed;
      const down = (list: readonly number[]) => list.some(btn);
      const edge = (list: readonly number[]) => list.some((i) => btn(i) && !this.prevPad[i]);
      const lx = dz(pad.axes[0] ?? 0);
      const ly = dz(pad.axes[1] ?? 0);
      const rx = dz(pad.axes[2] ?? 0);
      const ry = dz(pad.axes[3] ?? 0);
      if (lx || ly) {
        a.moveX += lx;
        a.moveY -= ly;
        this.lastWasPad = true;
      }
      a.lookX += rx * dt * 900 * this.stickSensitivity;
      a.lookY += ry * dt * 500 * this.stickSensitivity;
      a.dodge ||= edge(GAMEPAD_BINDINGS.dodge);
      a.ranged ||= down(GAMEPAD_BINDINGS.ranged);
      a.melee ||= down(GAMEPAD_BINDINGS.melee);
      a.pause ||= edge(GAMEPAD_BINDINGS.pause);
      a.interact ||= edge(GAMEPAD_BINDINGS.interact);
      a.ability ||= edge(GAMEPAD_BINDINGS.ability);
      if (pad.buttons.some((b) => b.pressed)) this.lastWasPad = true;
      this.prevPad = pad.buttons.map((b) => b.pressed);
      a.usingGamepad = this.lastWasPad;
    }

    const len = Math.hypot(a.moveX, a.moveY);
    if (len > 1) {
      a.moveX /= len;
      a.moveY /= len;
    }
    if (this.invertY) a.lookY = -a.lookY;
    return a;
  }

  /** Call at the end of each frame. */
  endFrame() {
    this.pressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
  }
}
