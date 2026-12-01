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
  /** Ultra Pro Max painted sky (block clouds hidden). */
  art = false;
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
      // Sky bodies (shader pack): a giant planet (optionally ringed), a small second moon and a nebula band.
      uBody: { value: 0 }, uBodyDir: { value: new THREE.Vector3(0.6, 0.45, -0.66).normalize() }, uBodyCol: { value: new THREE.Color(0xd8a070) },
      uBodyCol2: { value: new THREE.Color(0x8a5a3a) }, uBodySize: { value: 0.09 }, uRing: { value: 1 },
      uMoon2Dir: { value: new THREE.Vector3(-0.5, 0.6, 0.62).normalize() }, uNebAxis: { value: new THREE.Vector3(0.3, 0.2, 0.93).normalize() },
      uNebA: { value: new THREE.Color(0x6a2a8a) }, uNebB: { value: new THREE.Color(0x1a5a8a) },
      // Ultra Pro Max: painted golden-hour cloud banks and bigger sky bodies.
      uArt: { value: 0 }, uT: { value: 0 }, uBodyScale: { value: 1 },
    };
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(800, 24, 12),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunVis;
          uniform float uFx; uniform float uNight; uniform float uLow;
          uniform float uBody; uniform vec3 uBodyDir; uniform vec3 uBodyCol; uniform vec3 uBodyCol2; uniform float uBodySize; uniform float uRing;
          uniform vec3 uMoon2Dir; uniform vec3 uNebAxis; uniform vec3 uNebA; uniform vec3 uNebB;
          uniform float uArt; uniform float uT; uniform float uBodyScale;
          varying vec3 vDir;
          float sh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float sn(vec3 p) {
            vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(sh(i), sh(i + vec3(1,0,0)), f.x), mix(sh(i + vec3(0,1,0)), sh(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(sh(i + vec3(0,0,1)), sh(i + vec3(1,0,1)), f.x), mix(sh(i + vec3(0,1,1)), sh(i + vec3(1,1,1)), f.x), f.y), f.z);
          }
          // Tangent-plane coordinates of direction d around a body at direction c, in units of its angular radius.
          vec2 local(vec3 d, vec3 c, float r) {
            vec3 t = normalize(cross(c, vec3(0.0, 1.0, 0.0)));
            vec3 b = cross(t, c);
            vec3 q = d / max(dot(d, c), 1e-3) - c;
            return vec2(dot(q, t), dot(q, b)) / r;
          }
          // Returns colour (rgb) and coverage (a) of a lit sphere with optional bands and a tilted ring.
          vec4 body(vec3 d, vec3 c, float r, vec3 c1, vec3 c2, float ring, vec3 sunD, float bands) {
            if (dot(d, c) < 0.5) return vec4(0.0);
            vec2 uv = local(d, c, r);
            float r2 = dot(uv, uv);
            vec3 tt = normalize(cross(c, vec3(0.0, 1.0, 0.0))), bb = cross(tt, c);
            vec3 sl = normalize(vec3(dot(sunD, tt), dot(sunD, bb), dot(sunD, c) * -1.0 + 0.35));
            vec4 res = vec4(0.0);
            // Ring behind the planet first (top half), then the planet, then the front of the ring.
            vec2 ru = vec2(uv.x * 0.94 + uv.y * 0.34, (uv.y * 0.94 - uv.x * 0.34) / 0.28);
            float rr = length(ru);
            float ringA = ring * smoothstep(1.35, 1.45, rr) * smoothstep(2.35, 2.2, rr) * (0.55 + 0.45 * sin(rr * 26.0)) * (1.0 - smoothstep(1.86, 1.9, rr) * smoothstep(1.98, 1.94, rr));
            vec3 ringC = mix(c1, vec3(0.95, 0.9, 0.8), 0.5);
            if (ringA > 0.0 && ru.y > 0.0) res = vec4(ringC, ringA * 0.8);
            if (r2 < 1.0) {
              vec3 n = vec3(uv, sqrt(1.0 - r2));
              float lit = clamp(dot(n, sl) * 0.9 + 0.15, 0.04, 1.0);
              float bnd = sin(uv.y * 9.0 + sn(vec3(uv * 3.0, 1.0)) * 2.5) * 0.5 + 0.5;
              vec3 pc = mix(c1, c2, bands * bnd + (1.0 - bands) * sn(vec3(uv * 5.0, 3.0)) * 0.8);
              pc *= lit;
              pc += vec3(0.45, 0.6, 1.0) * pow(1.0 - n.z, 3.0) * 0.35 * lit; // thin atmosphere rim
              float edge = smoothstep(1.0, 0.96, r2);
              res = vec4(mix(res.rgb, pc, edge), max(res.a, edge));
            }
            if (ringA > 0.0 && ru.y <= 0.0) res = vec4(mix(res.rgb, ringC, ringA * 0.8), max(res.a, ringA * 0.8));
            return res;
          }
          void main(){
            vec3 d = normalize(vDir);
            float h = clamp(d.y, 0.0, 1.0);
            vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
            if (d.y < 0.0) col = uHorizon * (1.0 + d.y * 0.4);
            vec3 sd = normalize(uSunDir);
            float s = max(dot(d, sd), 0.0);
            // Ultra Pro Max keeps the sun a crisp disc with a tight halo instead of a washed-out glare.
            col += uSunColor * (pow(s, 900.0) * 3.0 + (pow(s, 24.0) * 0.35 + pow(s, 4.0) * 0.12) * (1.0 - 0.7 * uArt)) * uSunVis;
            if (uArt > 0.5) {
              // Deep, saturated blue toward the zenith and a warm band low on the horizon (painted-sky look).
              col = mix(col, col * vec3(0.5, 0.72, 1.18), pow(h, 0.7) * 0.65 * (1.0 - uNight));
              col += vec3(0.3, 0.1, 0.0) * exp(-abs(d.y) * 7.0) * 0.4 * (1.0 - uNight);
            }
            if (uFx > 0.5) {
              // Shader-pack sky: bright haze around the sun, a glowing sunset band on the horizon,
              // deeper zenith, a moon with a halo and faint airglow at night.
              float band = exp(-abs(d.y) * 9.0);
              float az = pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(sd.x, 0.0, sd.z))), 0.0), 3.0);
              col += uSunColor * band * uLow * (0.1 + 0.75 * az);
              col += uSunColor * pow(s, 2.0) * 0.08 * uSunVis * (1.0 - h) * (1.0 - 0.8 * uArt);
              col += uSunColor * (pow(s, 3.0) * 0.22 + pow(s, 16.0) * 0.5) * uLow * (1.0 - 0.5 * uArt);
              col *= mix(1.0, 0.85, pow(h, 1.5) * (1.0 - uNight));
              vec3 md = -sd;
              float m = max(dot(d, md), 0.0);
              col += vec3(0.85, 0.9, 1.0) * (smoothstep(0.9993, 0.9996, m) * 1.4 + pow(m, 60.0) * 0.12) * uNight * step(0.0, md.y + 0.05);
              col += vec3(0.08, 0.12, 0.22) * band * uNight * 0.6;
              if (uBody > 0.5 && d.y > -0.02) {
                // Nebula band: soft clouds of colour along a great circle, only visible at night.
                if (uNight > 0.05) {
                  float k = dot(d, uNebAxis);
                  float bandN = exp(-k * k * 18.0);
                  if (bandN > 0.02) {
                    vec3 p = d * 5.0;
                    float n1 = sn(p) * 0.55 + sn(p * 2.3 + 7.0) * 0.3 + sn(p * 5.1 + 3.0) * 0.15;
                    float n2 = sn(p * 1.7 + 11.0);
                    col += mix(uNebA, uNebB, n2) * bandN * smoothstep(0.35, 0.8, n1) * uNight * 0.55;
                  }
                }
                vec4 g = body(d, uBodyDir, uBodySize * uBodyScale, uBodyCol, uBodyCol2, uRing, sd, 1.0);
                // By day bodies add light like a pale daytime moon (the dark side vanishes into the blue);
                // at night they cover the stars and nebula.
                vec3 dayC = col + g.rgb * g.a * 0.75, nightC = mix(col, g.rgb, g.a);
                col = mix(dayC, nightC, uNight);
                vec4 m2 = body(d, uMoon2Dir, 0.022 * uBodyScale, vec3(0.78, 0.76, 0.72), vec3(0.45, 0.44, 0.42), 0.0, sd, 0.0);
                col = mix(col + m2.rgb * m2.a * 0.6, mix(col, m2.rgb, m2.a), uNight);
              }
            }
            if (uArt > 0.5 && uFx > 0.5 && d.y > 0.0) {
              // Painted cloud banks: fbm on a curved sky plane, lit gold from the sun side at sunrise/sunset,
              // with lavender shadowed bellies, fading toward the zenith and into the horizon haze.
              vec2 cp = d.xz / (d.y + 0.14) * 1.5 + vec2(uT * 0.006, uT * 0.0025);
              float n = sn(vec3(cp, 0.0)) * 0.5 + sn(vec3(cp * 2.03, 1.7)) * 0.25 + sn(vec3(cp * 4.1, 3.3)) * 0.15 + sn(vec3(cp * 8.3, 5.1)) * 0.1;
              float cov = smoothstep(0.44, 0.7, n) * smoothstep(0.0, 0.1, d.y) * (1.0 - 0.7 * smoothstep(0.45, 0.95, d.y));
              if (cov > 0.002) {
                float th = smoothstep(0.52, 0.85, n);
                float toward = pow(max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(sd.x, 0.0, sd.z) + 1e-4)), 0.0), 2.0);
                vec3 lit = mix(vec3(1.02, 1.0, 0.97), uSunColor * vec3(1.3, 0.92, 0.7), uLow * 0.9) * (1.0 + toward * (0.25 + uLow * 0.9));
                vec3 shade = mix(vec3(0.62, 0.67, 0.78), vec3(0.45, 0.27, 0.45), uLow);
                vec3 cc = mix(lit, shade, th * 0.7);
                cc = mix(cc, vec3(0.07, 0.09, 0.17), uNight * 0.88);
                col = mix(col, cc, cov * 0.94);
              }
            }
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
          }`,
      }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.dome.userData.noAO = true; // far backdrop: no ambient occlusion
    const n = withStars ? 1400 : 0;
    const p = new Float32Array(n * 3);
    const sc = new Float32Array(n * 3);
    const tints = [[1, 1, 1], [0.75, 0.85, 1], [1, 0.9, 0.7], [1, 0.75, 0.6], [0.85, 0.9, 1]];
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection();
      v.y = Math.abs(v.y);
      v.multiplyScalar(400);
      p.set([v.x, v.y, v.z], i * 3);
      // Most stars are faint; a few are bright. Colour from a small palette of star temperatures.
      const b = 0.35 + 0.65 * Math.pow(Math.random(), 3);
      const t = tints[(Math.random() * tints.length) | 0];
      sc.set([t[0] * b, t[1] * b, t[2] * b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, vertexColors: true, size: 1.7, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }));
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
  setFx(sky: boolean, enhancedClouds: boolean, art = false) {
    this.fx = sky && !this.space;
    this.uniforms.uFx.value = this.fx ? 1 : 0;
    this.art = art && this.fx;
    this.uniforms.uArt.value = this.art ? 1 : 0;
    this.uniforms.uBodyScale.value = this.art ? 1.9 : 1;
    this.clouds.visible = !this.art;
    if (this.highClouds) this.highClouds.visible = !this.art;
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

  /**
   * Per-planet sky bodies: each world has its own neighbour in the sky (all original designs).
   * Only drawn with the shader pack's sky effect.
   */
  setBodies(planet: string) {
    const u = this.uniforms;
    const B: Record<string, [number, number, number, number, number, number, number, number]> = {
      // body colour 1, colour 2, angular size, ring, nebula A, nebula B, body dir azimuth (rad), elevation (rad)
      verdania: [0xd8a070, 0x8a5a3a, 0.09, 1, 0x6a2a8a, 0x1a5a8a, 0.9, 0.42],
      rubra: [0x8ab0d8, 0x3a5a8a, 0.13, 0, 0x8a2a3a, 0x8a5a1a, -1.8, 0.35],
      glacius: [0xe0c890, 0xa07040, 0.16, 1, 0x2a6a8a, 0x5a2a8a, 2.6, 0.3],
      pyra: [0x9a8a80, 0x5a4a44, 0.12, 0, 0x8a2a1a, 0x6a3a1a, 2.0, 0.5],
      thalassa: [0xf0e0c0, 0xc0a070, 0.1, 1, 0x2a6aaa, 0x6a2a9a, -2.4, 0.38],
      umbra: [0x7ad0a0, 0x2a6a5a, 0.07, 1, 0x3a8a5a, 0x6a1a6a, -0.4, 0.55],
    };
    const b = B[planet];
    u.uBody.value = b && !this.space ? 1 : 0;
    if (!b) return;
    (u.uBodyCol.value as THREE.Color).setHex(b[0]);
    (u.uBodyCol2.value as THREE.Color).setHex(b[1]);
    u.uBodySize.value = b[2];
    u.uRing.value = b[3];
    (u.uNebA.value as THREE.Color).setHex(b[4]);
    (u.uNebB.value as THREE.Color).setHex(b[5]);
    (u.uBodyDir.value as THREE.Vector3).set(Math.cos(b[7]) * Math.sin(b[6]), Math.sin(b[7]), -Math.cos(b[7]) * Math.cos(b[6])).normalize();
    (u.uMoon2Dir.value as THREE.Vector3).set(-Math.sin(b[6] + 2.2) * 0.8, 0.55, Math.cos(b[6] + 2.2) * 0.8).normalize();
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
    this.uniforms.uT.value = ((this.uniforms.uT.value as number) + dt) % 20000;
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
