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

  constructor(suitColor = 0xe8ecf2, accent = 0x3fa0ff) {
    const suit = new THREE.MeshLambertMaterial({ color: suitColor });
    const dark = new THREE.MeshLambertMaterial({ color: 0x40454f });
    const visor = new THREE.MeshBasicMaterial({ color: accent });
    const box = (w: number, h: number, d: number, mat: THREE.Material, pivotTop = false) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (pivotTop) g.translate(0, -h / 2, 0);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true;
      return m;
    };
    const torso = box(0.5, 0.65, 0.3, suit);
    torso.position.y = 1.08;
    const pack = box(0.4, 0.5, 0.18, dark);
    pack.position.set(0, 1.1, 0.24);
    this.head = box(0.46, 0.46, 0.46, suit);
    this.head.position.y = 1.62;
    const v = box(0.36, 0.2, 0.02, visor);
    v.position.set(0, 0.02, -0.235);
    this.head.add(v);
    this.armL = box(0.16, 0.62, 0.18, suit, true);
    this.armL.position.set(-0.34, 1.38, 0);
    this.armR = box(0.16, 0.62, 0.18, suit, true);
    this.armR.position.set(0.34, 1.38, 0);
    this.legL = box(0.2, 0.76, 0.22, dark, true);
    this.legL.position.set(-0.13, 0.76, 0);
    this.legR = box(0.2, 0.76, 0.22, dark, true);
    this.legR.position.set(0.13, 0.76, 0);
    const stripe = box(0.52, 0.06, 0.32, new THREE.MeshBasicMaterial({ color: accent }));
    stripe.position.y = 0.92;
    this.body.add(torso, pack, this.head, this.armL, this.armR, this.legL, this.legR, stripe);
    this.root.add(this.body);
  }

  /** speed in blocks/s, swinging = mining/attacking animation. */
  animate(dt: number, speed: number, pitch: number, swinging: boolean) {
    this.phase += dt * Math.min(speed, 7) * 2.2;
    const a = Math.sin(this.phase) * Math.min(1, speed / 4) * 0.8;
    this.legL.rotation.x = a;
    this.legR.rotation.x = -a;
    this.armL.rotation.x = -a * 0.8;
    this.armR.rotation.x = swinging ? -1.2 + Math.sin(performance.now() / 60) * 0.6 : a * 0.8;
    this.head.rotation.x = -pitch * 0.6;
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
