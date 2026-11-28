/**
 * Minimal title screen for Stage 1: Play only. Settings / Credits / Quit arrive in
 * the menus stage; the structure here is where they'll slot in.
 */
export class Menu {
  private readonly el: HTMLElement;
  private readonly sub: HTMLElement;

  constructor(root: HTMLElement, onPlay: () => void) {
    this.el = document.createElement('div');
    this.el.className = 'menu';
    this.el.innerHTML = `
      <div class="menu-inner">
        <h1>LOADED DIE</h1>
        <p class="tagline">THE DROIDS CAME TO THE LAND. EVERY DIE WAS SHATTERED.<br/><b>TAKE REVENGE.</b></p>
        <p class="sub"></p>
        <button class="play">Play</button>
        <p class="stage">Stage 1 build · movement, dodge, attack number, face destruction</p>
      </div>`;
    root.appendChild(this.el);
    this.sub = this.el.querySelector('.sub')!;
    const btn = this.el.querySelector<HTMLButtonElement>('.play')!;
    btn.addEventListener('click', () => onPlay());
    window.addEventListener('keydown', (e) => {
      if (this.isOpen && (e.code === 'Enter' || e.code === 'Space')) onPlay();
    });
    this.pollPad = () => {
      const pad = navigator.getGamepads?.().find((p) => p?.connected);
      const pressed = !!pad?.buttons[0]?.pressed;
      if (this.isOpen && pressed && !this.padWasDown) onPlay();
      this.padWasDown = pressed;
    };
  }

  private padWasDown = true;
  readonly pollPad: () => void;

  get isOpen() {
    return this.el.classList.contains('open');
  }

  show(subtitle = '') {
    this.sub.textContent = subtitle;
    this.el.classList.add('open');
    this.padWasDown = true;
    if (document.pointerLockElement) document.exitPointerLock();
  }

  hide() {
    this.el.classList.remove('open');
  }
}
