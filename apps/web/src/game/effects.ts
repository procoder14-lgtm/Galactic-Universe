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

/**
 * Sky: a gradient dome (zenith → bright hazy horizon) with a sun disc and glow, warm sunset tint,
 * stars at night and chunky shaded 3D clouds. Fog takes the horizon colour so distant terrain melts
 * into the haze. Everything is a few draw calls and one tiny shader — fine on low-end devices.
 */
export class Sky {
  readonly stars: THREE.Points;
  readonly clouds: THREE.Group;
  readonly dome: THREE.Mesh;
  /** 0..1, 0 = midnight, 0.5 = noon */
  time = 0.36;
  readonly dayLength = 600; // seconds per full day
  private uniforms: Record<string, { value: unknown }>;
  private zenithDay: THREE.Color;
  private horizonDay: THREE.Color;
  private cloudMat: THREE.MeshLambertMaterial | null = null;

  constructor(daySky: THREE.Color, fogColor: THREE.Color, withClouds: boolean, withStars: boolean, private space = false) {
    this.zenithDay = daySky.clone().multiplyScalar(0.78);
    this.horizonDay = fogColor.clone().lerp(new THREE.Color(0xffffff), 0.18);
    this.uniforms = {
      uZenith: { value: this.zenithDay.clone() }, uHorizon: { value: this.horizonDay.clone() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(0xfff2d0) }, uSunVis: { value: 1 },
    };
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(800, 24, 12),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunVis;
          varying vec3 vDir;
          void main(){
            vec3 d = normalize(vDir);
            float h = clamp(d.y, 0.0, 1.0);
            vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
            if (d.y < 0.0) col = uHorizon * (1.0 + d.y * 0.4);
            float s = max(dot(d, normalize(uSunDir)), 0.0);
            col += uSunColor * (pow(s, 900.0) * 3.0 + pow(s, 24.0) * 0.35 + pow(s, 4.0) * 0.12) * uSunVis;
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    const n = withStars ? 700 : 0;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection();
      v.y = Math.abs(v.y);
      v.multiplyScalar(400);
      p.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -9;
    this.clouds = new THREE.Group();
    if (withClouds && !space) {
      // Chunky voxel clouds: each is a cluster of thick boxes; lit so undersides are shaded.
      this.cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x9aa4b8, emissiveIntensity: 0.35, transparent: true, opacity: 0.92, fog: false });
      const geo = new THREE.BoxGeometry(1, 1, 1);
      let seed = 4242;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 26; i++) {
        const cloud = new THREE.Group();
        const parts = 3 + Math.floor(rnd() * 4);
        for (let k = 0; k < parts; k++) {
          const m = new THREE.Mesh(geo, this.cloudMat);
          m.scale.set(10 + rnd() * 22, 4 + rnd() * 4, 8 + rnd() * 16);
          m.position.set((rnd() - 0.5) * 26, rnd() * 4, (rnd() - 0.5) * 20);
          cloud.add(m);
        }
        cloud.position.set((rnd() - 0.5) * 420, rnd() * 10, (rnd() - 0.5) * 420);
        this.clouds.add(cloud);
      }
      this.clouds.position.y = 104;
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
    const d = this.space ? 0 : this.daylight;
    const sun = this.sunDirection(new THREE.Vector3());
    const u = this.uniforms;
    const zen = u.uZenith.value as THREE.Color, hor = u.uHorizon.value as THREE.Color;
    zen.set(0x040612).lerp(this.zenithDay, d);
    hor.set(0x0c1226).lerp(this.horizonDay, d);
    // Sunrise/sunset: warm the horizon while the sun is low.
    const low = this.space ? 0 : Math.max(0, 1 - Math.abs(sun.y) * 4) * Math.min(1, d * 3);
    hor.lerp(new THREE.Color(0xff9a5a), low * 0.45);
    (u.uSunDir.value as THREE.Vector3).copy(sun);
    u.uSunVis.value = this.space ? 1 : Math.max(0, Math.min(1, sun.y * 6 + 0.4));
    (u.uSunColor.value as THREE.Color).set(0xfff2d0).lerp(new THREE.Color(0xff8a4a), low);
    skyColor.copy(hor);
    fog.color.copy(hor);
    this.dome.position.copy(cam);
    (this.stars.material as THREE.PointsMaterial).opacity = 1 - d;
    this.stars.visible = d < 0.95;
    this.stars.position.copy(cam);
    this.clouds.children.forEach((c) => {
      c.position.x += dt * 1.2;
      if (c.position.x - cam.x > 210) c.position.x -= 420;
      if (c.position.x - cam.x < -210) c.position.x += 420;
      if (c.position.z - cam.z > 210) c.position.z -= 420;
      if (c.position.z - cam.z < -210) c.position.z += 420;
    });
    if (this.cloudMat) { this.cloudMat.emissiveIntensity = 0.1 + d * 0.3; this.cloudMat.opacity = 0.55 + d * 0.37; }
  }
}
