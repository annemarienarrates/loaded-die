import { D20_FACES } from '../die/d20';
import { DieState } from '../die/DieState';

/**
 * DOM HUD. Distinguishes two things the spec cares about:
 *   ATTACK  = the active face's number (what your sword hits for)
 *   FACE UP = whatever face is physically on top while rolling (cosmetic)
 */
export class Hud {
  private readonly el: HTMLElement;
  private readonly chips = new Map<number, HTMLElement>();
  private readonly attack: HTMLElement;
  private readonly faceUp: HTMLElement;
  private readonly faces: HTMLElement;
  private readonly dodgeBar: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly debugEl: HTMLElement;
  private readonly waveEl: HTMLElement;
  private readonly droidsEl: HTMLElement;
  private toastTimer = 0;
  private lastActive = -1;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="hud-tl">
        <div class="chips"></div>
        <div class="attack-block">
          <div class="label">ATTACK</div>
          <div class="attack">20</div>
          <div class="face-up"></div>
        </div>
        <div class="faces"></div>
        <div class="dodge"><span>DODGE</span><div class="bar"><i></i></div></div>
      </div>
      <div class="hud-tr"><div class="wave"></div><div class="droids"></div></div>
      <div class="toast"></div>
      <div class="hud-br"></div>`;
    root.appendChild(this.el);
    const chipRow = this.el.querySelector('.chips')!;
    for (let n = 1; n <= 20; n++) {
      const c = document.createElement('span');
      c.className = 'chip';
      c.textContent = String(n);
      chipRow.appendChild(c);
      this.chips.set(n, c);
    }
    this.attack = this.el.querySelector('.attack')!;
    this.faceUp = this.el.querySelector('.face-up')!;
    this.faces = this.el.querySelector('.faces')!;
    this.dodgeBar = this.el.querySelector('.dodge i')!;
    this.toastEl = this.el.querySelector('.toast')!;
    this.debugEl = this.el.querySelector('.hud-br')!;
    this.waveEl = this.el.querySelector('.wave')!;
    this.droidsEl = this.el.querySelector('.droids')!;
  }

  setEncounter(wave: string, droids: string) {
    this.waveEl.textContent = wave;
    this.droidsEl.textContent = droids;
  }

  set visible(v: boolean) {
    this.el.style.display = v ? '' : 'none';
  }

  setHelp(html: string) {
    this.debugEl.innerHTML = html;
  }

  toast(text: string, kind: 'good' | 'bad' | 'info' = 'info') {
    this.toastEl.textContent = text;
    this.toastEl.className = `toast show ${kind}`;
    this.toastTimer = 1.1;
  }

  update(dt: number, die: DieState, visibleTop: number, moving: boolean, dodgeCooldown: number) {
    const activeNum = die.activeNumber;
    const topNum = D20_FACES[visibleTop].number;
    for (const f of D20_FACES) {
      const chip = this.chips.get(f.number)!;
      chip.classList.toggle('dead', !die.isIntact(f.index));
      chip.classList.toggle('active', !die.isDead && f.index === die.activeFace);
      chip.classList.toggle('top', moving && f.index === visibleTop && f.index !== die.activeFace);
    }
    if (die.activeFace !== this.lastActive) {
      this.attack.classList.remove('bump');
      void this.attack.offsetWidth; // restart CSS animation
      this.attack.classList.add('bump');
      this.lastActive = die.activeFace;
    }
    this.attack.textContent = die.isDead ? '—' : String(activeNum);
    const showTop = moving && visibleTop !== die.activeFace;
    this.faceUp.textContent = showTop
      ? die.isIntact(visibleTop)
        ? `face up ${topNum} · attack locked`
        : 'face up: hole · attack locked'
      : '';
    const n = die.facesRemaining;
    this.faces.textContent = `${n} / 20 FACES`;
    this.faces.classList.toggle('critical', n <= 5);
    this.dodgeBar.style.width = `${(1 - dodgeCooldown) * 100}%`;
    this.dodgeBar.parentElement!.parentElement!.classList.toggle('ready', dodgeCooldown <= 0);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.remove('show');
    }
  }
}
