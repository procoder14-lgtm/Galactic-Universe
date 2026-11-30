/** Unified input state for keyboard/mouse and touch. The game reads this every frame. */
export class InputState {
  keys = new Set<string>();
  /** Analog move vector from the touch joystick (x = strafe, y = forward), -1..1. */
  joy = { x: 0, y: 0 };
  lookDX = 0;
  lookDY = 0;
  mining = false;
  placing = false;
  jumpHeld = false;
  sprintToggle = false;
  descend = false;
  /** One-shot actions queued by UI or keys, consumed each frame. */
  pressed = new Set<string>();
  wheel = 0;

  consumeLook(): [number, number] {
    const r: [number, number] = [this.lookDX, this.lookDY];
    this.lookDX = this.lookDY = 0;
    return r;
  }

  take(action: string): boolean {
    return this.pressed.delete(action);
  }

  reset() {
    this.keys.clear();
    this.joy.x = this.joy.y = 0;
    this.mining = this.placing = this.jumpHeld = this.descend = false;
    this.pressed.clear();
  }
}

export function attachKeyboardMouse(canvas: HTMLCanvasElement, input: InputState, opts: {
  onAction: (a: string) => void;
  isPlaying: () => boolean;
  sensitivity: () => number;
}): () => void {
  const onKey = (e: KeyboardEvent, down: boolean) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const code = e.code;
    if (down) {
      if (!input.keys.has(code)) {
        if (/^Digit[1-9]$/.test(code)) opts.onAction(`slot${Number(code.slice(5)) - 1}`);
        const map: Record<string, string> = {
          KeyE: 'inventory', KeyY: 'trade', KeyV: 'camera', KeyZ: 'ability0', KeyX: 'ability1', KeyR: 'ability2', KeyC: 'slide', KeyG: 'suitbay', F5: 'camera', KeyF: 'swaphands', KeyT: 'chat', KeyQ: 'drop', Escape: 'pause', KeyM: 'map', KeyH: 'help',
        };
        if (map[code]) { opts.onAction(map[code]); if (code === 'F5' || code === 'KeyT') e.preventDefault(); }
      }
      input.keys.add(code);
      if (code === 'Space') { input.pressed.add('jump'); e.preventDefault(); }
    } else input.keys.delete(code);
  };
  const kd = (e: KeyboardEvent) => onKey(e, true);
  const ku = (e: KeyboardEvent) => onKey(e, false);
  const mm = (e: MouseEvent) => {
    if (document.pointerLockElement !== canvas) return;
    const s = opts.sensitivity();
    input.lookDX += e.movementX * s;
    input.lookDY += e.movementY * s;
  };
  const md = (e: MouseEvent) => {
    if (!opts.isPlaying()) return;
    if (document.pointerLockElement !== canvas) {
      canvas.requestPointerLock?.();
      return;
    }
    if (e.button === 0) { input.mining = true; input.pressed.add('attack'); }
    if (e.button === 2) { input.placing = true; input.pressed.add('use'); }
    if (e.button === 1) { input.pressed.add('pick'); e.preventDefault(); }
  };
  const mu = (e: MouseEvent) => {
    if (e.button === 0) input.mining = false;
    if (e.button === 2) input.placing = false;
  };
  const wheel = (e: WheelEvent) => { if (document.pointerLockElement === canvas) input.wheel += Math.sign(e.deltaY); };
  const ctx = (e: Event) => e.preventDefault();
  const blur = () => input.reset();
  const lockChange = () => { if (document.pointerLockElement !== canvas && opts.isPlaying()) opts.onAction('unlocked'); };
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);
  window.addEventListener('mousemove', mm);
  canvas.addEventListener('mousedown', md);
  window.addEventListener('mouseup', mu);
  window.addEventListener('wheel', wheel, { passive: true });
  canvas.addEventListener('contextmenu', ctx);
  window.addEventListener('blur', blur);
  document.addEventListener('pointerlockchange', lockChange);
  return () => {
    window.removeEventListener('keydown', kd);
    window.removeEventListener('keyup', ku);
    window.removeEventListener('mousemove', mm);
    canvas.removeEventListener('mousedown', md);
    window.removeEventListener('mouseup', mu);
    window.removeEventListener('wheel', wheel);
    canvas.removeEventListener('contextmenu', ctx);
    window.removeEventListener('blur', blur);
    document.removeEventListener('pointerlockchange', lockChange);
  };
}

/**
 * Gamepad support (standard mapping — Xbox, PlayStation, MFi controllers; supported by Safari on iPadOS).
 * Polled once per frame. Layout:
 *   Left stick move (click = sprint toggle) · Right stick look · A jump · B slide (descend while flying; closes menus)
 *   X / Y / RB abilities 1–3 · RT attack/mine · LT use/place · LB or D-pad ←/→ hotbar · D-pad ↑ inventory · D-pad ↓ camera
 *   Start pause · Back/Select Suit Bay
 */
export class GamepadInput {
  private prev: boolean[] = [];
  connected = false;
  private usedSticks = false;

  poll(dt: number, input: InputState, onAction: (a: string) => void, opts: { uiOpen: boolean; flying: boolean; sensitivity: number }) {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    const pad = [...pads].find((p) => p && p.connected && p.mapping === 'standard') ?? [...pads].find((p) => p && p.connected);
    if (!pad) {
      if (this.connected) { this.connected = false; this.release(input); }
      return;
    }
    if (!this.connected) { this.connected = true; onAction('gamepad-connected'); }
    const b = pad.buttons.map((x) => x.pressed || x.value > 0.5);
    const down = (i: number) => !!b[i] && !this.prev[i];
    const ax = (i: number) => { const v = pad.axes[i] ?? 0; return Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85; };

    if (down(9)) onAction('pause');
    if (opts.uiOpen) {
      if (down(1)) onAction('close');
      this.prev = b;
      this.release(input);
      return;
    }
    const lx = ax(0), ly = ax(1), rx = ax(2), ry = ax(3);
    if (lx || ly || this.usedSticks) { input.joy.x = lx; input.joy.y = -ly; this.usedSticks = !!(lx || ly); }
    // Right stick: rate-based look with a gentle response curve for precision.
    const curve = (v: number) => Math.sign(v) * v * v;
    input.lookDX += curve(rx) * 900 * opts.sensitivity * dt;
    input.lookDY += curve(ry) * 650 * opts.sensitivity * dt;

    input.jumpHeld = !!b[0];
    if (down(0)) input.pressed.add('jump');
    if (opts.flying) input.descend = !!b[1];
    else if (down(1)) input.pressed.add('slide');
    if (down(2)) onAction('ability0');
    if (down(3)) onAction('ability1');
    if (down(5)) onAction('ability2');
    if (down(7)) input.pressed.add('attack');
    input.mining = !!b[7];
    if (down(6)) input.pressed.add('use');
    input.placing = !!b[6];
    if (down(4) || down(14)) input.wheel -= 1;
    if (down(15)) input.wheel += 1;
    if (down(12)) onAction('inventory');
    if (down(13)) onAction('camera');
    if (down(8)) onAction('suitbay');
    if (down(10)) input.sprintToggle = !input.sprintToggle;
    this.prev = b;
  }

  private release(input: InputState) {
    if (this.usedSticks) { input.joy.x = input.joy.y = 0; this.usedSticks = false; }
    input.jumpHeld = false; input.mining = false; input.placing = false; input.descend = false;
  }
}
