import * as THREE from 'three';

/** Original blocky astronaut model built from boxes (no external assets). */
export class Avatar {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private head: THREE.Mesh;
  private armL: THREE.Mesh;
  private armR: THREE.Mesh;
  private legL: THREE.Mesh;
  private legR: THREE.Mesh;
  private phase = 0;
  private t = Math.random() * 10;
  /** Head turn relative to the body (NPCs look at you). */
  headYaw = 0;
  /** Seconds left in a wave/gesture (NPC greeting). */
  wave = 0;

  private ghost = false;

  /**
   * Exosuit-styled avatar. `suit` changes the silhouette (Bulwark: heavy pauldrons, Nightveil: slim with a hood
   * crest, Aegis: halo array, Striker: angular shoulder fins); `helmet` picks one of three helmet styles.
   */
  constructor(suitColor = 0xe8ecf2, accent = 0x3fa0ff, opts: { helmet?: number; suit?: string } = {}) {
    const suit = new THREE.MeshLambertMaterial({ color: suitColor });
    const dark = new THREE.MeshLambertMaterial({ color: 0x2c303c });
    const glow = new THREE.MeshBasicMaterial({ color: accent });
    const box = (w: number, h: number, d: number, mat: THREE.Material, pivotTop = false) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (pivotTop) g.translate(0, -h / 2, 0);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true;
      return m;
    };
    const kind = opts.suit ?? 'striker';
    const bulk = kind === 'bulwark' ? 1.18 : kind === 'nightveil' ? 0.9 : 1;
    const torso = box(0.5 * bulk, 0.65, 0.3 * bulk, suit);
    torso.position.y = 1.08;
    const chest = box(0.3 * bulk, 0.08, 0.02, glow);
    chest.position.set(0, 1.2, -0.16 * bulk);
    const pack = box(0.4 * bulk, 0.5, 0.18, dark);
    pack.position.set(0, 1.1, 0.24 * bulk);
    this.head = box(0.44, 0.44, 0.44, suit);
    this.head.position.y = 1.62;
    const helmet = opts.helmet ?? 0;
    if (helmet === 0) { const v = box(0.36, 0.12, 0.02, glow); v.position.set(0, 0.03, -0.23); this.head.add(v); }
    if (helmet === 1) { const v = box(0.34, 0.26, 0.04, glow); v.position.set(0, 0.0, -0.23); this.head.add(v); const c = box(0.06, 0.12, 0.36, suit); c.position.set(0, 0.27, 0.02); this.head.add(c); }
    if (helmet === 2) {
      const v = box(0.1, 0.1, 0.02, glow); v.position.set(-0.1, 0.04, -0.23); this.head.add(v);
      const v2 = box(0.1, 0.1, 0.02, glow); v2.position.set(0.1, 0.04, -0.23); this.head.add(v2);
      for (const x of [-0.18, 0.18]) { const h = box(0.05, 0.22, 0.05, glow); h.position.set(x, 0.3, 0.05); h.rotation.z = -x * 2; this.head.add(h); }
    }
    this.armL = box(0.16 * bulk, 0.62, 0.18 * bulk, suit, true);
    this.armL.position.set(-0.34 * bulk, 1.38, 0);
    this.armR = box(0.16 * bulk, 0.62, 0.18 * bulk, suit, true);
    this.armR.position.set(0.34 * bulk, 1.38, 0);
    this.legL = box(0.2 * bulk, 0.76, 0.22, dark, true);
    this.legL.position.set(-0.13 * bulk, 0.76, 0);
    this.legR = box(0.2 * bulk, 0.76, 0.22, dark, true);
    this.legR.position.set(0.13 * bulk, 0.76, 0);
    const belt = box(0.52 * bulk, 0.06, 0.32 * bulk, glow);
    belt.position.y = 0.92;
    for (const leg of [this.legL, this.legR]) {
      const s = box(0.04, 0.4, 0.02, glow); s.position.set(0, -0.35, -0.12); leg.add(s);
      const boot = box(0.23 * bulk, 0.16, 0.3, dark); boot.position.set(0, -0.68, -0.03); leg.add(boot);   // boots
      const knee = box(0.21 * bulk, 0.12, 0.06, suit); knee.position.set(0, -0.36, -0.12); leg.add(knee);  // knee pads
    }
    for (const arm of [this.armL, this.armR]) {
      const glove = box(0.17 * bulk, 0.14, 0.19 * bulk, dark); glove.position.y = -0.56; arm.add(glove);  // gloves
      const pad = box(0.19 * bulk, 0.14, 0.21 * bulk, suit); pad.position.y = -0.04; arm.add(pad);         // shoulder joints
    }
    // Visor frame, chest panel lines, backpack vents.
    const frame = box(0.46, 0.04, 0.46, dark); frame.position.y = -0.2; this.head.add(frame);
    const panel = box(0.36 * bulk, 0.02, 0.02, dark); panel.position.set(0, 1.0, -0.16 * bulk);
    const vents = box(0.28 * bulk, 0.04, 0.02, glow); vents.position.set(0, 1.25, 0.34 * bulk);
    this.body.add(torso, chest, pack, this.head, this.armL, this.armR, this.legL, this.legR, belt, panel, vents);
    // Class silhouettes
    if (kind === 'bulwark') for (const x of [-0.42, 0.42]) { const p = box(0.28, 0.16, 0.36, suit); p.position.set(x, 1.42, 0); this.body.add(p); const e = box(0.29, 0.03, 0.37, glow); e.position.set(x, 1.5, 0); this.body.add(e); }
    if (kind === 'striker') for (const x of [-0.36, 0.36]) { const f = box(0.06, 0.24, 0.24, glow); f.position.set(x, 1.48, 0.04); f.rotation.z = x > 0 ? -0.5 : 0.5; this.body.add(f); }
    if (kind === 'nightveil') { const hood = box(0.5, 0.12, 0.5, dark); hood.position.set(0, 1.88, 0.03); this.body.add(hood); const tail = box(0.3, 0.5, 0.03, dark); tail.position.set(0, 0.95, 0.2); this.body.add(tail); }
    if (kind === 'aegis') { const halo = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 6, 24), glow); halo.position.set(0, 1.62, 0.3); this.body.add(halo); }
    this.root.add(this.body);
  }

  /** Veil: make the suit see-through. */
  setGhost(on: boolean) {
    if (on === this.ghost) return;
    this.ghost = on;
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const m = o.material as THREE.Material & { opacity: number };
        m.transparent = on;
        m.opacity = on ? 0.22 : 1;
        m.needsUpdate = true;
      }
    });
  }

  /** speed in blocks/s, swinging = mining/attacking animation. */
  animate(dt: number, speed: number, pitch: number, swinging: boolean) {
    this.t += dt;
    this.phase += dt * Math.min(speed, 7) * 2.2;
    const walk = Math.min(1, speed / 4);
    const a = Math.sin(this.phase) * walk * 0.8;
    const idle = 1 - walk;
    // Idle: gentle breathing and a slight arm sway so standing characters don't look frozen.
    this.body.position.y = Math.abs(Math.sin(this.phase)) * 0.04 * walk + Math.sin(this.t * 1.6) * 0.008 * idle;
    this.legL.rotation.x = a;
    this.legR.rotation.x = -a;
    this.armL.rotation.x = -a * 0.8 + Math.sin(this.t * 1.1) * 0.04 * idle;
    this.armL.rotation.z = 0.04 * idle;
    this.armR.rotation.z = -0.04 * idle;
    this.wave = Math.max(0, this.wave - dt);
    if (this.wave > 0) { this.armR.rotation.x = -2.6; this.armR.rotation.z = -0.3 + Math.sin(this.t * 10) * 0.35; }
    else this.armR.rotation.x = swinging ? -1.2 + Math.sin(performance.now() / 60) * 0.6 : a * 0.8 + Math.sin(this.t * 1.3 + 1) * 0.04 * idle;
    this.head.rotation.x = -pitch * 0.6;
    this.head.rotation.y += (this.headYaw + Math.sin(this.t * 0.35) * 0.15 * idle - this.head.rotation.y) * Math.min(1, dt * 4);
  }

  dispose() {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}

/** Floating name label rendered to a small canvas sprite. */
export function makeNameTag(name: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(5,6,15,0.6)';
  g.fillRect(0, 8, 256, 48);
  g.fillStyle = '#fff';
  let size = 32;
  do { g.font = `bold ${size}px system-ui, sans-serif`; size -= 2; } while (g.measureText(name).width > 240 && size > 12);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 128, 33);
  const tex = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.6, 0.4, 1);
  s.position.y = 2.25;
  return s;
}
