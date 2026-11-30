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
          KeyE: 'inventory', KeyY: 'trade', KeyV: 'camera', KeyZ: 'ability0', KeyX: 'ability1', KeyR: 'ability2', KeyC: 'slide', KeyG: 'suitbay', F5: 'camera', KeyF: 'fly', KeyT: 'chat', KeyQ: 'drop', Escape: 'pause', KeyM: 'map', KeyH: 'help',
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
