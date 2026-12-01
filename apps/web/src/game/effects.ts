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

  constructor(private count: number, readonly snow: boolean) {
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
const SUNSET_HORIZON = new THREE.Color(0xf0a060);
const SUNSET_ZENITH = new THREE.Color(0x2c4c9c);
const SUNSET_SUN = new THREE.Color(0xff8a30);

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
  /** Shader-pack sky (richer gradient, moon, cool nights) and enhanced (two-layer) clouds. */
  private fx = false;
  private highClouds: THREE.Group | null = null;
  /** Current sky colours and sun state, read by the environment lighting and water reflections. */
  readonly zenith = new THREE.Color();
  readonly horizon = new THREE.Color();
  readonly sunColor = new THREE.Color(0xfff2d0);
  lowSun = 0;
  private withClouds: boolean;

  constructor(daySky: THREE.Color, fogColor: THREE.Color, withClouds: boolean, withStars: boolean, private space = false) {
    this.withClouds = withClouds;
    this.zenithDay = daySky.clone().multiplyScalar(0.78);
    this.horizonDay = fogColor.clone().lerp(new THREE.Color(0xffffff), 0.18);
    this.uniforms = {
      uZenith: { value: this.zenithDay.clone() }, uHorizon: { value: this.horizonDay.clone() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(0xfff2d0) }, uSunVis: { value: 1 },
      uFx: { value: 0 }, uNight: { value: 0 }, uLow: { value: 0 },
    };
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(800, 24, 12),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunVis;
          uniform float uFx; uniform float uNight; uniform float uLow;
          varying vec3 vDir;
          void main(){
            vec3 d = normalize(vDir);
            float h = clamp(d.y, 0.0, 1.0);
            vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
            if (d.y < 0.0) col = uHorizon * (1.0 + d.y * 0.4);
            vec3 sd = normalize(uSunDir);
            float s = max(dot(d, sd), 0.0);
            col += uSunColor * (pow(s, 900.0) * 3.0 + pow(s, 24.0) * 0.35 + pow(s, 4.0) * 0.12) * uSunVis;
            if (uFx > 0.5) {
              // Shader-pack sky: bright haze around the sun, a glowing sunset band on the horizon,
              // deeper zenith, a moon with a halo and faint airglow at night.
              float band = exp(-abs(d.y) * 9.0);
              float az = pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(sd.x, 0.0, sd.z))), 0.0), 3.0);
              col += uSunColor * band * uLow * (0.1 + 0.75 * az);
              col += uSunColor * pow(s, 2.0) * 0.08 * uSunVis * (1.0 - h);
              col += uSunColor * (pow(s, 3.0) * 0.22 + pow(s, 16.0) * 0.5) * uLow;
              col *= mix(1.0, 0.85, pow(h, 1.5) * (1.0 - uNight));
              vec3 md = -sd;
              float m = max(dot(d, md), 0.0);
              col += vec3(0.85, 0.9, 1.0) * (smoothstep(0.9993, 0.9996, m) * 1.4 + pow(m, 60.0) * 0.12) * uNight * step(0.0, md.y + 0.05);
              col += vec3(0.08, 0.12, 0.22) * band * uNight * 0.6;
            }
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
          }`,
      }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.dome.userData.noAO = true; // far backdrop: no ambient occlusion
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
    this.clouds.position.y = 104;
    this.clouds.userData.noAO = true;
    if (withClouds && !space) this.addClouds(26, 4242, false);
  }

  /**
   * Chunky voxel clouds: clusters of thick boxes, lit so undersides are shaded. All boxes are drawn as
   * ONE instanced mesh (a single draw call), so clouds are affordable even on tablets.
   */
  private cloudList: { x: number; y: number; z: number; parts: number[][]; extra: boolean }[] = [];
  private cloudMesh: THREE.InstancedMesh | null = null;
  private cloudGeo = new THREE.BoxGeometry(1, 1, 1);
  private addClouds(n: number, seed0: number, extra: boolean) {
    if (!this.cloudMat) this.cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x9aa4b8, emissiveIntensity: 0.35, transparent: true, opacity: 0.92, fog: false });
    let seed = seed0;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const parts: number[][] = [];
      const count = extra ? 4 : 3 + Math.floor(rnd() * 4);
      for (let k = 0; k < count; k++) {
        const sx = 10 + rnd() * (extra ? 24 : 22), sy = 4 + rnd() * (extra ? 5 : 4), sz = 8 + rnd() * (extra ? 18 : 16);
        parts.push([(rnd() - 0.5) * (extra ? 28 : 26), rnd() * (extra ? 5 : 4), (rnd() - 0.5) * (extra ? 22 : 20), sx, sy, sz]);
      }
      this.cloudList.push({ x: (rnd() - 0.5) * 420, y: rnd() * 10, z: (rnd() - 0.5) * 420, parts, extra });
    }
    this.rebuildCloudMesh();
  }
  private rebuildCloudMesh() {
    if (this.cloudMesh) { this.clouds.remove(this.cloudMesh); this.cloudMesh.dispose(); this.cloudMesh = null; }
    const total = this.cloudList.reduce((a, c) => a + c.parts.length, 0);
    if (!total || !this.cloudMat) return;
    this.cloudMesh = new THREE.InstancedMesh(this.cloudGeo, this.cloudMat, total);
    this.cloudMesh.frustumCulled = false;
    this.clouds.add(this.cloudMesh);
    this.writeClouds();
  }
  private cm = new THREE.Matrix4();
  private cq = new THREE.Quaternion();
  private cp = new THREE.Vector3();
  private cs = new THREE.Vector3();
  private writeClouds() {
    if (!this.cloudMesh) return;
    let i = 0;
    for (const c of this.cloudList) for (const [px, py, pz, sx, sy, sz] of c.parts) {
      this.cm.compose(this.cp.set(c.x + px, c.y + py, c.z + pz), this.cq, this.cs.set(sx, sy, sz));
      this.cloudMesh.setMatrixAt(i++, this.cm);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
  }

  /** Fit the sky dome and stars inside the camera's far plane (otherwise they are clipped away on Low/Medium). */
  setFar(far: number) {
    this.dome.scale.setScalar((far * 0.9) / 800);
    this.stars.scale.setScalar((far * 0.85) / 400);
  }

  /** Shader pack switches: richer sky + moon, clouds on every preset, and enhanced two-layer clouds. */
  setFx(sky: boolean, enhancedClouds: boolean) {
    this.fx = sky && !this.space;
    this.uniforms.uFx.value = this.fx ? 1 : 0;
    if (this.space) return;
    // Clouds are a single draw call now, so the shader pack turns them on even where the preset didn't.
    if ((this.withClouds || this.fx) && !this.cloudList.some((c) => !c.extra)) this.addClouds(26, 4242, false);
    if (!this.withClouds && !this.fx && this.cloudList.length) { this.cloudList = []; this.rebuildCloudMesh(); }
    const wantHigh = enhancedClouds;
    if (wantHigh && !this.highClouds) {
      // A thin, high layer of wide flat cloud sheets (one instanced draw call) plus a denser low layer.
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false, fog: false });
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, 40);
      mesh.frustumCulled = false;
      let seed = 777;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      for (let i = 0; i < 40; i++) {
        const a = rnd() * Math.PI * 2, r = 40 + rnd() * 320;
        q.setFromEuler(e.set(0, rnd() * 0.6, 0));
        m.compose(new THREE.Vector3(Math.cos(a) * r, rnd() * 12, Math.sin(a) * r), q, new THREE.Vector3(30 + rnd() * 60, 1.5, 12 + rnd() * 30));
        mesh.setMatrixAt(i, m);
      }
      this.highClouds = new THREE.Group();
      this.highClouds.userData.noAO = true;
      this.highClouds.add(mesh);
      // Must be called after the sky is in the scene (the high layer joins the same parent).
      this.clouds.parent?.add(this.highClouds);
      this.addClouds(16, 991, true);
    } else if (!wantHigh && this.highClouds) {
      this.highClouds.parent?.remove(this.highClouds);
      this.highClouds.traverse((o) => { if (o instanceof THREE.InstancedMesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); o.dispose(); } });
      this.highClouds = null;
      this.cloudList = this.cloudList.filter((c) => !c.extra);
      this.rebuildCloudMesh();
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
    // Shader pack: cool, moonlit blue nights instead of near-black.
    zen.set(this.fx ? 0x0a1636 : 0x040612).lerp(this.zenithDay, d);
    hor.set(this.fx ? 0x1c2a52 : 0x0c1226).lerp(this.horizonDay, d);
    // Sunrise/sunset: warm the horizon while the sun is low.
    const low = this.space ? 0 : Math.max(0, 1 - Math.abs(sun.y) * 4) * Math.min(1, d * 3);
    if (this.fx) {
      // Shader pack: saturated golden-orange horizon under a violet-blue sky at sunrise/sunset.
      hor.lerp(SUNSET_HORIZON, low * 0.5);
      zen.lerp(SUNSET_ZENITH, low * 0.4);
    } else hor.lerp(new THREE.Color(0xff9a5a), low * 0.45);
    (u.uSunDir.value as THREE.Vector3).copy(sun);
    u.uSunVis.value = this.space ? 1 : Math.max(0, Math.min(1, sun.y * 6 + 0.4));
    (u.uSunColor.value as THREE.Color).set(0xfff2d0).lerp(this.fx ? SUNSET_SUN : new THREE.Color(0xff8a4a), low);
    u.uNight.value = 1 - d;
    u.uLow.value = low;
    this.lowSun = low;
    this.zenith.copy(zen); this.horizon.copy(hor); this.sunColor.copy(u.uSunColor.value as THREE.Color);
    skyColor.copy(hor);
    fog.color.copy(hor);
    this.dome.position.copy(cam);
    (this.stars.material as THREE.PointsMaterial).opacity = 1 - d;
    this.stars.visible = d < 0.95;
    this.stars.position.copy(cam);
    if (this.cloudList.length) {
      // Drift with the wind; wrap around the player so the sky is never empty.
      const ox = cam.x, oz = cam.z;
      for (const c of this.cloudList) {
        c.x += dt * 1.2;
        if (c.x - ox > 210) c.x -= 420; else if (c.x - ox < -210) c.x += 420;
        if (c.z - oz > 210) c.z -= 420; else if (c.z - oz < -210) c.z += 420;
      }
      this.writeClouds();
    }
    if (this.cloudMat) {
      this.cloudMat.emissiveIntensity = 0.1 + d * 0.3; this.cloudMat.opacity = 0.55 + d * 0.37;
      // Shader pack: clouds pick up the sunset and the night sky instead of staying grey.
      if (this.fx) this.cloudMat.emissive.set(0x9aa4b8).lerp(hor, 0.5).lerp(this.sunColor, low * 0.55);
      else this.cloudMat.emissive.set(0x9aa4b8);
    }
    if (this.highClouds) {
      this.highClouds.position.set(cam.x, 150, cam.z);
      this.highClouds.rotation.y += dt * 0.004;
      const hm = (this.highClouds.children[0] as THREE.InstancedMesh | undefined)?.material as THREE.MeshBasicMaterial | undefined;
      if (hm) { hm.color.copy(hor).lerp(new THREE.Color(0xffffff), d * 0.6).lerp(this.sunColor, low * 0.6); hm.opacity = 0.25 + d * 0.3; }
    }
  }
}
