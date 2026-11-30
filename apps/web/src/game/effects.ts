import * as THREE from 'three';

/** Pooled block-break particles (one Points object, fixed capacity — no per-frame allocation). */
export class Particles {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private next = 0;

  constructor(private capacity: number) {
    this.pos = new Float32Array(capacity * 3).fill(-9999);
    this.col = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.PointsMaterial({ size: 0.12, vertexColors: true, sizeAttenuation: true });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }

  burst(x: number, y: number, z: number, color: number, count: number) {
    if (this.capacity === 0) return;
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const k = this.next;
      this.next = (this.next + 1) % this.capacity;
      this.pos[k * 3] = x + Math.random();
      this.pos[k * 3 + 1] = y + Math.random();
      this.pos[k * 3 + 2] = z + Math.random();
      this.vel[k * 3] = (Math.random() - 0.5) * 4;
      this.vel[k * 3 + 1] = Math.random() * 4 + 1;
      this.vel[k * 3 + 2] = (Math.random() - 0.5) * 4;
      const shade = 0.75 + Math.random() * 0.3;
      this.col[k * 3] = c.r * shade; this.col[k * 3 + 1] = c.g * shade; this.col[k * 3 + 2] = c.b * shade;
      this.life[k] = 0.6 + Math.random() * 0.5;
    }
  }

  update(dt: number) {
    let any = false;
    for (let k = 0; k < this.capacity; k++) {
      if (this.life[k] <= 0) continue;
      any = true;
      this.life[k] -= dt;
      this.vel[k * 3 + 1] -= 18 * dt;
      this.pos[k * 3] += this.vel[k * 3] * dt;
      this.pos[k * 3 + 1] += this.vel[k * 3 + 1] * dt;
      this.pos[k * 3 + 2] += this.vel[k * 3 + 2] * dt;
      if (this.life[k] <= 0) this.pos[k * 3 + 1] = -9999;
    }
    if (any) (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    if (any) (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** Rain / snow that follows the camera. A fixed box of streaks is recycled. */
export class Weather {
  readonly points: THREE.Points;
  private pos: Float32Array;
  intensity = 0;
  private target = 0;
  private timer = 60;

  constructor(private count: number, private snow: boolean) {
    this.pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.pos[i * 3] = (Math.random() - 0.5) * 40;
      this.pos[i * 3 + 1] = Math.random() * 30;
      this.pos[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const m = new THREE.PointsMaterial({ color: snow ? 0xffffff : 0x9fb8e0, size: snow ? 0.15 : 0.08, transparent: true, opacity: 0 });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }

  get raining() { return this.intensity > 0.3; }

  update(dt: number, cam: THREE.Vector3) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 60 + Math.random() * 120;
      this.target = Math.random() < 0.3 ? 1 : 0;
    }
    this.intensity += Math.sign(this.target - this.intensity) * Math.min(Math.abs(this.target - this.intensity), dt * 0.1);
    const mat = this.points.material as THREE.PointsMaterial;
    mat.opacity = this.intensity * 0.7;
    this.points.visible = this.intensity > 0.01;
    if (!this.points.visible) return;
    const fall = (this.snow ? 3 : 22) * dt;
    for (let i = 0; i < this.count; i++) {
      let y = this.pos[i * 3 + 1] - fall;
      if (y < 0) y += 30;
      this.pos[i * 3 + 1] = y;
      if (this.snow) this.pos[i * 3] += Math.sin(y + i) * dt * 0.5;
    }
    this.points.position.set(Math.floor(cam.x), Math.floor(cam.y) - 12, Math.floor(cam.z));
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** Sky colour, sun direction, stars and a day/night cycle. */
export class Sky {
  readonly stars: THREE.Points;
  readonly clouds: THREE.Group;
  /** 0..1, 0 = midnight, 0.5 = noon */
  time = 0.36;
  readonly dayLength = 600; // seconds per full day

  constructor(private daySky: THREE.Color, withClouds: boolean, withStars: boolean) {
    const n = withStars ? 600 : 0;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection();
      v.y = Math.abs(v.y);
      v.multiplyScalar(400);
      p.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, fog: false }));
    this.stars.frustumCulled = false;
    this.clouds = new THREE.Group();
    if (withClouds) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, fog: false });
      const geo = new THREE.BoxGeometry(1, 1, 1);
      for (let i = 0; i < 40; i++) {
        const m = new THREE.Mesh(geo, mat);
        m.scale.set(8 + Math.random() * 20, 2, 6 + Math.random() * 14);
        m.position.set((Math.random() - 0.5) * 400, 0, (Math.random() - 0.5) * 400);
        this.clouds.add(m);
      }
      this.clouds.position.y = 110;
    }
  }

  /** Daylight 0..1 */
  get daylight(): number {
    const s = Math.sin((this.time - 0.25) * Math.PI * 2);
    return THREE.MathUtils.clamp(s * 2 + 0.5, 0, 1);
  }

  get isNight() { return this.daylight < 0.2; }

  sunDirection(out: THREE.Vector3): THREE.Vector3 {
    const a = (this.time - 0.25) * Math.PI * 2;
    return out.set(Math.cos(a) * 0.6, Math.sin(a), 0.45).normalize();
  }

  update(dt: number, cam: THREE.Vector3, skyColor: THREE.Color, fog: THREE.Fog) {
    this.time = (this.time + dt / this.dayLength) % 1;
    const d = this.daylight;
    const night = new THREE.Color(0x050816);
    skyColor.copy(night).lerp(this.daySky, d);
    fog.color.copy(skyColor);
    (this.stars.material as THREE.PointsMaterial).opacity = 1 - d;
    this.stars.visible = d < 0.95;
    this.stars.position.copy(cam);
    this.clouds.children.forEach((c) => {
      c.position.x += dt * 1.5;
      if (c.position.x - cam.x > 200) c.position.x -= 400;
      if (c.position.x - cam.x < -200) c.position.x += 400;
      if (c.position.z - cam.z > 200) c.position.z -= 400;
      if (c.position.z - cam.z < -200) c.position.z += 400;
    });
    ((this.clouds.children[0] as THREE.Mesh | undefined)?.material as THREE.MeshBasicMaterial | undefined)?.color.setScalar(0.3 + d * 0.7);
  }
}

/** Tiny procedural grayscale detail texture (16×16) multiplied with block colours. */
export function makeDetailTexture(): THREE.DataTexture {
  const size = 16;
  const data = new Uint8Array(size * size * 4);
  let s = 1337;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < size * size; i++) {
    const x = i % size, y = Math.floor(i / size);
    const edge = x === 0 || y === 0 ? 0.86 : 1;
    const v = Math.floor((0.88 + rnd() * 0.12) * edge * 255);
    data.set([v, v, v, 255], i * 4);
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
