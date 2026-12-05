import * as THREE from 'three';
import {
  Block, PLANETS, PLAYER, RECIPES, blockDef, itemDef, itemForBlock,
  type InventorySnapshot, type PlayerState, type ServerMessage, type TradeItem, type SquadOpView,
} from '@galactic/shared';
import {
  OFFHAND_SLOT, CREATURE_KINDS, CREATURE_SPEC, MACHINE_KINDS, creatureFlags, droidHarvest, TAME_FOOD, pelletDirs, CreatureSim, Inventory, MELEE_RANGE, World, breakTime, isRanged, meleeCooldown, meleeDamage, craft, eat, fallDamage, growCrops, moveBody, newVitals, raycastVoxels,
  tickVitals, tryBreak, tryPlace, buildOutpost, missionEvent, newMissionState, acceptMission, completeMission, buyItem, sellItem,
  missionDef, type MissionState, type ObjectiveType, planetSeed, travelSave, JUMP_FUEL, STATION_DECK,
  ABILITIES, SUITS, XP_REWARDS, absorbDamage, addXp, autoJumpWanted, blinkTarget, castAbility, damageMultiplier, mantleTarget, newCombatState,
  newParkour, newProgression, rankUpAbility, rareDrop, sideWall, suitLook, tickCombat, unlockSuit, upgradeWeapon, wallAhead,
  weaponBonus, type CombatState, type ParkourState, type Progression, type SuitId, type AbilityId,
  OP_INFO, activateOperation, buildArena, buildBeacon, buildCitadel, buildFortress, buildResearchComplex, buildReactor, freeCaptive, garrison, opObjective,
  opReactorHit, opReward, planOperation, tickOperation, type OpState, type OpType, type CreatureKind, type ActorState, type Body, type GameMode, type RayHit, type Vitals, type WorldSave,
} from '@galactic/game-core';
import { ChunkManager } from './chunks';
import { Avatar, makeNameTag } from './avatar';
import { AudioFx, type Sfx } from './audio';
import { extrudedItem } from './itemSprites';
import { CreatureView } from './creatures';
import { Particles, Sky, Weather } from './effects';
import { applyVoxelMaterial, newVoxelUniforms } from './lighting';
import { EFFECT_INFO, atLeast, postWanted, resolveFeatures, type ShaderEffect, type ShaderFeatures, type ShaderSettings } from './shaders/config';
import { installGrading } from './shaders/glsl';
import { updateEnvironment } from './shaders/env';
import { ShaderGovernor } from './shaders/governor';
import { surfaceTextureArray } from './shaders/surface';
import type { PostFX } from './shaders/post';
import { SkyTraffic } from './skyTraffic';
import { PlanarReflection } from './shaders/reflection';
const tmpV2D = new THREE.Vector2();
import { blockTextureArray, setTextureDetail, textureDetail } from './blockTextures';
import type { TextureDetail } from './textureDetail';
import { LodManager } from './lod';
import { SHIP, buildShipMesh } from './ship';
import { Vfx } from './vfx';
import { buildViewModel, disposeViewModel, poseViewModel } from './viewmodel';
import { SEA_LEVEL, WORLD_HEIGHT, type PlanetId } from '@galactic/shared';
import { GamepadInput, InputState, attachKeyboardMouse } from './input';
import { DynamicResolution, PRESETS, type QualityPreset } from './quality';
import type { NetClient } from './net';

// Stylised vertex-colour pipeline: colours are authored in sRGB and used as-is.
THREE.ColorManagement.enabled = false;

export interface Settings {
  quality: QualityPreset;
  sensitivity: number;
  volume: number;
  fov: number;
  autoJump: boolean;
  fpsCap30: boolean;
  showStats: boolean;
  /** Block texture resolution: 'classic' 16×16, 'sharp' 24×24, 'hd' 576×576 (PCs only). Applies when a world opens. */
  textureDetail?: TextureDetail;
  /** Minimap and compass in the corner of the HUD. */
  showMinimap?: boolean;
  invertY: boolean;
  touchControls: 'auto' | 'on' | 'off';
  name: string;
  serverUrl: string;
  uiScale: number;
  distantTerrain: boolean;
  /** Shader pack level + per-effect switches (separate from the quality preset). */
  shaders: ShaderSettings;
}

export interface ChatLine { from: string; text: string; at: number }

export interface Hud {
  loading: boolean;
  loadingProgress: number;
  vitals: Vitals;
  mode: GameMode;
  inventory: InventorySnapshot;
  selected: number;
  camera: 'first' | 'third';
  flying: boolean;
  fps: number;
  renderScale: number;
  pos: [number, number, number];
  target: string | null;
  breakProgress: number;
  toasts: { id: number; text: string; kind: 'info' | 'warn' | 'good' }[];
  dead: boolean;
  nearStation: boolean;
  /** Near a Crafting Table (3×3 grid). */
  nearBench: boolean;
  /** Looking through a sniper scope. */
  scoped: boolean;
  timeLabel: string;
  weather: string;
  stats: { chunks: number; triangles: number; drawCalls: number; lodTiles: number };
  online: { status: string; players: number } | null;
  chat: ChatLine[];
  underwater: boolean;
  piloting: { speed: number; altitude: number } | null;
  op: { name: string; icon: string; text: string; status: string; distance: number | null; marker: { x: number; y: number; edge: boolean } | null; owner?: string } | null;
  cinematic: { title: string; subtitle: string; k: number } | null;
  /** Shader pack level actually running, and effects the governor turned off this session. */
  shaderLevel?: string;
  shaderReduced?: string[];
  boss: { name: string; hp: number; max: number } | null;
  exo: {
    suit: SuitId; energy: number; maxEnergy: number; shield: number; maxShield: number; overshield: number; veiled: boolean;
    abilities: { id: AbilityId; name: string; cooldown: number; maxCooldown: number; cost: number; rank: number }[];
    rank: number; xp: number; xpNext: number; points: number;
  };
  /** Multiplayer: other players present, and trade offers waiting for my answer. */
  players: { id: string; name: string }[];
  tradeOffers: { id: number; from: string; give: TradeItem[]; want: TradeItem[] }[];
}

interface RemotePlayer { name: string; avatar: Avatar; tag: THREE.Sprite; target: THREE.Vector3; yaw: number; pitch: number; lastPos: THREE.Vector3 }

export interface GameOptions {
  save: WorldSave;
  settings: Settings;
  touch: boolean;
  net?: { client: NetClient; welcome: Extract<ServerMessage, { t: 'welcome' }> };
  onSave?: (save: WorldSave) => void;
  onFatal?: (message: string) => void;
  /** Single-player: the player jumped to another planet; the app restarts the engine with this save. */
  onTravel?: (save: WorldSave) => void;
}

const tmpV = new THREE.Vector3();
/** Friendly names for creatures and companions. */
const CREATURE_LABEL: Partial<Record<CreatureKind, string>> = {
  grazer: 'Grazer', vulpin: 'Vulpin', rollo: 'Rollo scout droid', tinker: 'Tinker repair droid', sentry: 'Sentry security droid', scuttler: 'Scuttler',
  medic: 'Mender medical droid', porter: 'Porter worker droid', sentinel: 'Village sentinel', glider: 'Glider', trooper: 'Combat droid', juggernaut: 'Juggernaut',
  minnow: 'Minnow', glowfin: 'Glowfin', snapper: 'Snapper', hopper: 'Hopper', shellback: 'Shellback',
};
const DROIDS = new Set<CreatureKind>(['rollo', 'tinker', 'sentry', 'medic', 'porter']);
const tmpV2 = new THREE.Vector3();

export class Game {
  readonly input = new InputState();
  readonly gamepad = new GamepadInput();
  readonly audio = new AudioFx();
  readonly world: World;
  readonly inventory = new Inventory();
  hud: Hud;
  hudVersion = 0;
  paused = false;
  uiOpen = false;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private chunks: ChunkManager;
  private lod: LodManager;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private sky: Sky;
  private weather: Weather | null = null;
  private particles: Particles;
  /** Local simulation (single-player only); the server simulates in multiplayer. */
  private creatureSim: CreatureSim | null = null;
  private creatures = new CreatureView();

  /** Death: the view plays the fall/power-down animation; add dust puffs or sparks. */
  private creatureDeathFx(id: number, kind: CreatureKind, x: number, y: number, z: number) {
    const h = CREATURE_SPEC[kind].h;
    this.creatures.kill(id);
    if (MACHINE_KINDS.has(kind)) { this.vfx.burst(x, y + h * 0.6, z, 1, 0xffc060, 0.3); this.particles.burst(Math.floor(x), Math.floor(y + h * 0.5), Math.floor(z), 0x8a93a8, 10); }
    else this.particles.burst(Math.floor(x), Math.floor(y + h * 0.5), Math.floor(z), 0xd8d0c0, 8);
  }
  private tracers: { line: THREE.Line; life: number }[] = [];
  /** Missions, credits (single-player). */
  missions: MissionState;
  private npc: { avatar: Avatar; pos: THREE.Vector3 } | null = null;
  private npcGreeted = false;
  static readonly NPC_NAME = 'Quartermaster Vex';
  private isStation = false;
  /** Starship state (single-player). */
  private ship: { group: THREE.Group; flames: THREE.Mesh[]; body: Body; yaw: number } | null = null;
  piloting = false;
  private orbitShown = false;
  private avatar: Avatar;
  private highlight: THREE.LineSegments;
  private crack: THREE.Mesh;
  private held = new THREE.Group();
  private heldItem: string | null | undefined = undefined;
  /** Left hand (offhand) model and its swing timer. */
  private heldOff = new THREE.Group();
  private heldOffItem: string | null | undefined = undefined;
  private offSwingT = 0;
  /** Weapon animation state: length of the current attack, alternating slash side, equip raise. */
  private swingDur = 0.25;
  private swingAlt = false;
  private equipT = 1;
  /** Aiming down the sniper scope. */
  scoped = false;
  /** Thrown kunai / arrows in flight (visual only; hits are resolved instantly). */
  private missiles: { mesh: THREE.Object3D; from: THREE.Vector3; dir: THREE.Vector3; dist: number; t: number; speed: number }[] = [];
  /** Exosuit combat state, parkour state and progression. */
  combat: CombatState;
  progression: Progression;
  private parkour: ParkourState = newParkour();
  readonly vfx = new Vfx();
  private pendingSlam = false;
  private shake = 0;
  private arcShots = 0;
  /** Active operation (single-player). */
  op: OpState | null = null;
  private opBuilt = new Set<string>();
  private opPrevAlive = 0;
  private opCaptive: { avatar: Avatar; body: Body } | null = null;
  private opEndT = 0;
  /** Multiplayer: squad operation state from the server. */
  mpOp: SquadOpView | null = null;
  /** Cinematic boss intro (letterbox + orbiting camera + title card). */
  private cinematic: { t: number; dur: number; target: () => THREE.Vector3 | null; title: string; subtitle: string } | null = null;
  private bossSeen = new Set<number>();
  private bossMax = 0;
  private dynRes: DynamicResolution;
  private listeners = new Set<() => void>();
  private detachInput: () => void;
  private raf = 0;
  private lastT = 0;
  private hudT = 0;
  private saveT = 0;
  private cropT = 0;
  private netT = 0;
  private stepT = 0;
  private swingT = 0;
  private useCd = 0;
  private attackCd = 0;
  private toastId = 1;
  private disposed = false;

  private body: Body;
  private yaw = 0;
  private pitch = 0;
  private vitals: Vitals;
  private vitalsAcc = { regen: 0, starve: 0 };
  private mode: GameMode;
  private flying = false;
  private lastJumpPress = 0;
  private cameraMode: 'first' | 'third' = 'first';
  private target: RayHit | null = null;
  private breakKey = '';
  private breakProgress = 0;
  private spawn: { x: number; y: number; z: number };
  private save: WorldSave;
  private playTime: number;
  private crops: Record<string, number>;
  private gravityScale: number;
  private remotes = new Map<string, RemotePlayer>();
  private myId: string | null = null;
  private wasInWater = false;
  private autoJumpCd = 0;
  private muzzle = { t: 0, color: 0xffffff };
  private lightUniforms = newVoxelUniforms();
  /** Shader pack: which effects are running, the governor that can switch heavy ones off, and the voxel materials. */
  fx: ShaderFeatures;
  private governor = new ShaderGovernor();
  private govT = 0;
  private shaderFailed = false;
  private voxelMats: THREE.Material[] = [];
  private shaderKey = '';
  private planetSun = new THREE.Color();
  /** Post-processing chain (Fancy/Ultra) and whether it failed on this device. */
  private post: PostFX | null = null;
  private postKey = '';
  private postFailed = false;
  private shadowKey = '';
  private lastFogWeather = 0;

  constructor(private canvas: HTMLCanvasElement, private opts: GameOptions) {
    const { save, settings } = opts;
    this.save = save;
    const q = PRESETS[settings.quality];
    const planet = PLANETS[opts.net ? opts.net.welcome.planet : save.planet];
    this.gravityScale = planet.gravityScale;
    this.mode = opts.net ? 'survival' : save.mode;
    this.playTime = save.playTime;
    this.crops = { ...save.crops };

    installGrading();
    this.fx = this.computeFx(settings);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'default', stencil: false });
    // Never let a shader break the game: if any program fails to compile, fall back to shaders Off.
    this.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      console.error('[shaders] compile error — falling back to Off', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs));
      this.shaderFailed = true;
    };
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.maxPixelRatio));
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.dynRes = new DynamicResolution(settings.fpsCap30 ? 30 : q.targetFps, 0.5, 1);

    this.camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.08, 1000);
    const skyColor = new THREE.Color(planet.sky);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.Fog(planet.fog, 1, 2);

    // Ambient light picks up the planet's sky colour (warm Rubra, violet Umbra…).
    this.planetSun = new THREE.Color(planet.sunColor);
    this.hemi = new THREE.HemisphereLight(new THREE.Color(0xffffff).lerp(new THREE.Color(planet.sky), 0.28), 0x8a8070, 1.6);
    this.sun = new THREE.DirectionalLight(planet.sunColor, 1.6);
    if (q.shadows) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      const s = this.sun.shadow.camera;
      s.left = s.bottom = -40; s.right = s.top = 40; s.near = 1; s.far = 200;
      this.sun.shadow.bias = -0.0008;
      this.sun.shadow.normalBias = 0.05;
    }
    this.scene.add(this.hemi, this.sun, this.sun.target);

    // Texture detail (Classic 16 / Sharp 24 / HD 576). HD needs ~110 MB of GPU memory, so never on tablets/phones.
    const td = settings.textureDetail ?? 'classic';
    setTextureDetail(td === 'hd' && opts.touch ? 'sharp' : td);
    const atlas = blockTextureArray();
    if (textureDetail() === 'hd') atlas.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const materials = {
      opaque: new THREE.MeshLambertMaterial({ vertexColors: true }),
      translucent: new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 1, depthWrite: false }),
      emissive: new THREE.MeshBasicMaterial({ vertexColors: true }),
    };
    applyVoxelMaterial(materials.opaque, atlas, this.lightUniforms, 'opaque', () => this.fx);
    applyVoxelMaterial(materials.translucent, atlas, this.lightUniforms, 'translucent', () => this.fx);
    applyVoxelMaterial(materials.emissive, atlas, this.lightUniforms, 'emissive', () => this.fx);
    this.voxelMats = [materials.opaque, materials.translucent, materials.emissive];

    this.world = new World(opts.net ? opts.net.welcome.seed : planetSeed(save), planet.id);
    if (opts.net) {
      for (const [x, y, z, id] of opts.net.welcome.edits) this.applyRemoteEditToEdits(x, y, z, id);
      this.inventory.load(opts.net.welcome.inventory);
      this.myId = opts.net.welcome.id;
    } else {
      this.world.importEdits(save.edits);
      this.inventory.load(save.player.inventory);
      this.inventory.selected = save.player.selected ?? 0;
    }
    this.chunks = new ChunkManager(this.world, materials, q.renderDistance, Math.min(q.workers, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)), q.shadows);
    this.scene.add(this.chunks.group);
    this.isStation = planet.kind === 'station';
    this.lod = new LodManager(this.chunks, settings.distantTerrain === false || this.isStation ? 0 : q.lodRadius, q.lodStep);
    this.scene.add(this.lod.group);
    this.applyFog();

    this.sky = new Sky(skyColor.clone(), new THREE.Color(planet.fog), q.clouds, q.stars, planet.kind === 'station');
    this.sky.setBodies(opts.net ? opts.net.welcome.planet : save.planet);
    if (opts.net) this.sky.time = opts.net.welcome.time ?? this.sky.time;
    this.scene.add(this.sky.dome, this.sky.stars, this.sky.clouds);
    this.sky.setFar(this.camera.far);
    this.lod.setFx(this.lightUniforms, () => this.fx);
    this.voxelMats.push(this.lod.material);
    this.applyShaders();
    if (q.weather && (planet.id === 'verdania' || planet.id === 'glacius')) {
      this.weather = new Weather(q.particles * 6, planet.id === 'glacius');
      this.scene.add(this.weather.points);
    }
    this.particles = new Particles(q.particles * 2);
    this.scene.add(this.particles.points);
    if (!opts.net && q.creatures > 0) this.creatureSim = new CreatureSim(this.world, planet.id, q.creatures);
    if (!opts.net && !this.creatureSim) this.creatureSim = new CreatureSim(this.world, planet.id, 0); // companions still need a sim
    if (this.creatureSim && !opts.net) {
      const [px, py, pz] = save.player.pos;
      for (const c of save.companions ?? []) {
        if (!(c.kind in CREATURE_SPEC)) continue;
        const k = this.creatureSim.spawnCompanion(c.kind as CreatureKind, 'me', px + 1, py + 0.5, pz + 1, c.health);
        k.sit = !!c.sit;
      }
    }
    this.scene.add(this.creatures.group);
    this.creatures.onSound = (kind, ev, dist) => this.audio.creature(kind, ev, dist);

    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004));
    this.highlight = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6 }));
    this.highlight.visible = false;
    this.crack = new THREE.Mesh(new THREE.BoxGeometry(1.01, 1.01, 1.01), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
    this.crack.visible = false;
    this.scene.add(this.highlight, this.crack);

    this.held.position.set(0.36, -0.32, -0.55);
    this.camera.add(this.held);
    this.camera.add(this.heldOff);
    this.scene.add(this.vfx.group);
    // Exosuit progression: single-player keeps it in the save; multiplayer uses a free loadout (all suits).
    this.progression = opts.net ? { ...newProgression(), suits: ['striker', 'nightveil', 'bulwark', 'aegis'] } : structuredClone(save.progression ?? newProgression());
    if (opts.net) { try { const l = JSON.parse(localStorage.getItem('galactic.mpSuit') ?? 'null'); if (l && SUITS[l.suit as SuitId]) { this.progression.activeSuit = l.suit; if (l.look) this.progression.looks[l.suit as SuitId] = l.look; } } catch { /* ignore */ } }
    this.combat = newCombatState(this.progression.activeSuit);
    this.avatar = this.makeAvatar();
    this.scene.add(this.camera);
    this.avatar.root.visible = false;
    this.scene.add(this.avatar.root);

    // Player state
    this.vitals = opts.net ? newVitals() : { ...save.player.vitals };
    this.missions = opts.net ? newMissionState() : structuredClone(save.missions ?? newMissionState());
    Object.assign(this.kills, opts.net ? {} : save.kills ?? {});
    const p = opts.net ? undefined : save.player.pos;
    const hasPos = p && p.every((n) => Number.isFinite(n));
    this.spawn = opts.net ? { ...opts.net.welcome.players.find((pl) => pl.id === this.myId)!.pos } : this.world.generator.findSpawnColumn();
    const start = hasPos ? { x: p![0], y: p![1], z: p![2] } : this.spawn;
    this.body = { x: start.x, y: start.y, z: start.z, vx: 0, vy: 0, vz: 0, onGround: false };
    this.yaw = opts.net ? 0 : save.player.yaw;
    this.pitch = opts.net ? 0 : save.player.pitch;
    if (opts.net) for (const pl of opts.net.welcome.players) if (pl.id !== this.myId) this.addRemote(pl);

    this.hud = {
      loading: true, loadingProgress: 0, vitals: { ...this.vitals }, mode: this.mode, inventory: this.inventory.snapshot(),
      selected: this.inventory.selected, camera: 'first', flying: false, fps: 0, renderScale: 1, pos: [0, 0, 0], target: null,
      breakProgress: 0, toasts: [], dead: false, nearStation: false, nearBench: false, scoped: false, shaderLevel: this.fx.level, shaderReduced: [], timeLabel: '', weather: 'Clear',
      stats: { chunks: 0, triangles: 0, drawCalls: 0, lodTiles: 0 }, online: opts.net ? { status: 'connected', players: this.remotes.size + 1 } : null,
      chat: [], underwater: false, piloting: null, op: null, cinematic: null, boss: null, exo: null as unknown as Hud['exo'], players: [], tradeOffers: [],
    };
    this.hud.exo = this.exoHud();

    this.detachInput = attachKeyboardMouse(canvas, this.input, {
      onAction: (a) => this.action(a),
      isPlaying: () => !this.paused && !this.uiOpen && !this.hud.dead,
      sensitivity: () => this.opts.settings.sensitivity,
    });
    if (opts.net) { this.bindNet(opts.net.client); this.saveMpLoadout(); }

    canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onPageHide);
    this.onResize();
    this.audio.setVolume(settings.volume);
    if (new URLSearchParams(location.search).has('debug')) (window as unknown as { __game: Game }).__game = this;
  }

  // ───────────────────────── lifecycle ─────────────────────────

  start() {
    this.lastT = performance.now();
    const loop = (t: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const capped = this.opts.settings.fpsCap30 || this.paused;
      const minFrame = this.paused ? 250 : capped ? 1000 / 31 : 0;
      if (t - this.lastT < minFrame) return;
      const dt = Math.min(0.1, (t - this.lastT) / 1000);
      this.lastT = t;
      try {
        this.frame(dt);
      } catch (e) {
        console.error(e);
        this.opts.onFatal?.(e instanceof Error ? e.message : String(e));
        this.dispose();
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.detachInput();
    this.post?.dispose();
    this.post = null;
    this.setTraffic(false);
    this.reflection?.dispose();
    // The network client is owned by the App session (closed on quit), not by the engine.
    this.opts.net && (this.opts.net.client.onMessage = this.opts.net.client.onStatus = undefined);
    this.chunks.dispose();
    this.lod.dispose();
    this.creatures.dispose();
    this.avatar.dispose();
    this.npc?.avatar.dispose();
    this.vfx.dispose();
    this.opCaptive?.avatar.dispose();
    this.mpCaptive?.dispose();
    this.ship?.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    for (const r of this.remotes.values()) r.avatar.dispose();
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pagehide', this.onPageHide);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.renderer.dispose();
    this.audio.suspend();
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit() {
    this.hudVersion++;
    for (const l of this.listeners) l();
  }

  private onResize = () => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post?.setSize(w, h);
  };

  private onVisibility = () => {
    if (document.hidden) {
      this.saveNow();
      if (!this.opts.net && !this.paused) this.uiAction?.('pause-open');
      this.input.reset();
    }
  };

  private onPageHide = () => this.saveNow();

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.saveNow();
    this.opts.onFatal?.('The graphics device was reset (this can happen on low-memory devices). Your world was saved — please reopen it, and consider the Low graphics preset.');
  };

  setPaused(p: boolean) {
    if (this.opts.net && p) { this.paused = false; this.uiOpen = true; this.emit(); return; }
    this.paused = p;
    if (p) { this.input.reset(); this.saveNow(); if (document.pointerLockElement === this.canvas) document.exitPointerLock(); }
    this.emit();
  }

  setUiOpen(open: boolean) {
    this.uiOpen = open;
    if (open) { this.input.reset(); if (document.pointerLockElement === this.canvas) document.exitPointerLock(); }
    this.emit();
  }

  requestLock() {
    if (!this.opts.touch) this.canvas.requestPointerLock?.();
    this.audio.unlock();
  }

  updateSettings(s: Settings) {
    const q = PRESETS[s.quality];
    this.opts.settings = s;
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    this.audio.setVolume(s.volume);
    this.chunks.setRadius(q.renderDistance);
    this.lod.setRadius(s.distantTerrain === false || this.isStation ? 0 : q.lodRadius, q.lodStep);
    this.applyFog();
    this.dynRes.target = s.fpsCap30 ? 30 : q.targetFps;
    this.dynRes.max = 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.maxPixelRatio) * this.dynRes.scale);
    if (this.creatureSim) this.creatureSim.max = q.creatures;
    this.governor.reset();
    this.applyShaders();
  }

  // ───────────────────────── shader pack ─────────────────────────

  private computeFx(s: Settings): ShaderFeatures {
    const level = this.shaderFailed ? 'off' : s.shaders?.level ?? 'lite';
    return resolveFeatures({ level, toggles: s.shaders?.toggles ?? {} }, !!this.opts?.touch, this.governor.disabled);
  }

  /** Minimap / compass input: player position and heading plus nearby creatures and other players. */
  mapInfo() {
    const marks: { x: number; z: number; k: 'foe' | 'pet' | 'animal' | 'player' }[] = [];
    for (const c of this.creatures.states) {
      const pet = ((c.flags ?? 0) & 16) !== 0;
      marks.push({ x: c.x, z: c.z, k: pet ? 'pet' : CREATURE_SPEC[c.kind]?.hostile ? 'foe' : 'animal' });
    }
    for (const r of this.remotes.values()) marks.push({ x: r.target.x, z: r.target.z, k: 'player' });
    return { x: this.body.x, z: this.body.z, yaw: this.yaw, marks };
  }

  private traffic: SkyTraffic | null = null;
  private setTraffic(on: boolean) {
    if (on && !this.traffic) {
      this.traffic = new SkyTraffic(this.world.seed);
      this.traffic.setReach(this.camera.far);
      this.scene.add(this.traffic.group);
    } else if (!on && this.traffic) {
      this.scene.remove(this.traffic.group);
      this.traffic.dispose();
      this.traffic = null;
    }
  }

  /** Recompute the running effects and update everything that depends on them (only when they change). */
  applyShaders() {
    this.fx = this.computeFx(this.opts.settings);
    const key = `${this.fx.level}|${Object.entries(this.fx.on).filter(([, v]) => v).map(([k]) => k).join(',')}`;
    if (key === this.shaderKey) return;
    this.shaderKey = key;
    this.renderer.toneMapping = this.fx.on.grading ? THREE.CustomToneMapping : THREE.NoToneMapping;
    this.sky.setFx(this.fx.on.sky, this.fx.on.clouds, this.fx.on.skyart);
    if (!this.fx.on.reflect && this.reflection) { this.reflection.dispose(); this.reflection = null; this.lightUniforms.uReflTex.value = null; }
    this.setTraffic(this.fx.on.traffic && !this.isStation);
    // Ultra: generate the surface maps once, the first time they are needed.
    if (this.fx.on.detail && !this.lightUniforms.uSurface.value) {
      try { this.lightUniforms.uSurface.value = surfaceTextureArray(); } catch (e) { console.error('[shaders] surface maps failed', e); this.governor.disabled.add('detail'); this.fx = this.computeFx(this.opts.settings); }
    }
    this.setupShadows();
    for (const m of this.voxelMats) m.needsUpdate = true;
    this.setupPost();
    if (this.hud) { this.hud.shaderLevel = this.fx.level; this.emit(); } // hud doesn't exist yet during construction
  }

  /**
   * Shadows: with shaders Off the quality preset decides (as before); otherwise the shader level does —
   * soft PCF shadows on Fancy, a bigger, sharper map covering more ground on Ultra.
   */
  private setupShadows() {
    const q = PRESETS[this.opts.settings.quality];
    const touch = !!this.opts.touch;
    const level = this.fx.level;
    const on = level === 'off' ? q.shadows : this.fx.on.shadows;
    const hi = atLeast(level, 'ultra');
    const size = hi ? (touch ? 2048 : 4096) : level === 'fancy' ? (touch ? 1024 : 2048) : Math.max(1024, q.shadowMapSize);
    const half = hi ? 56 : 40;
    const key = `${on}|${size}|${half}`;
    if (key === this.shadowKey) return;
    this.shadowKey = key;
    this.renderer.shadowMap.enabled = on;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const sh = this.sun.shadow;
    this.sun.castShadow = on;
    if (on) {
      if (sh.mapSize.x !== size) { sh.map?.dispose(); sh.map = null; sh.mapSize.set(size, size); }
      const c = sh.camera;
      c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = 200;
      c.updateProjectionMatrix();
      sh.bias = -0.0006;
      sh.normalBias = hi ? 0.035 : 0.05;
      sh.radius = level === 'off' ? 1 : hi ? 2 : 3; // softer edges
    }
    this.chunks.setShadows(on);
    // Every lit material must be recompiled for the change.
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) for (const mm of Array.isArray(m) ? m : [m]) mm.needsUpdate = true;
    });
  }

  /** (Re)build the post-processing chain when the effects that need it change. Never throws. */
  private setupPost() {
    const want = !this.postFailed && postWanted(this.fx);
    const key = want ? `${this.fx.level}|${this.fx.on.bloom}|${this.fx.on.aa}|${this.fx.on.godrays}|${this.fx.on.ao}|${this.fx.on.lens}` : '';
    if (key === this.postKey) return;
    this.postKey = key;
    this.post?.dispose();
    this.post = null;
    if (!want) return;
    // Loaded on demand, so Off/Lite players never download the post-processing code.
    const fx = this.fx;
    import('./shaders/post').then(({ PostFX: P }) => {
      if (this.disposed || this.postKey !== key) return; // settings changed meanwhile
      try {
        this.post = new P(this.renderer, this.scene, this.camera, fx, !!this.opts.touch);
      } catch (e) {
        console.error('[shaders] post-processing unavailable', e);
        this.postFailed = true;
        this.post = null;
      }
    }).catch((e) => { console.error('[shaders] could not load post-processing', e); this.postFailed = true; });
  }

  private reflection: PlanarReflection | null = null;
  /** Ultra Pro Max: render the mirror image for sea-level water before the main frame. */
  private updateReflection() {
    const u = this.lightUniforms;
    const want = this.fx.on.reflect && this.fx.on.water && !this.isStation && !this.hud.underwater && PLANETS[this.world.planet].liquid === Block.Water;
    if (!want) { u.uReflTex.value = null; return; }
    if (!this.reflection) {
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      const ext = this.renderer.extensions;
      this.reflection = new PlanarReflection(size.x, size.y, ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'), this.opts.touch ? 0.35 : 0.75);
    }
    const size = this.renderer.getDrawingBufferSize(tmpV2D);
    if (this.reflection.target.width !== Math.max(1, Math.round(size.x * (this.opts.touch ? 0.35 : 0.75)))) this.reflection.setSize(size.x, size.y);
    const planeY = SEA_LEVEL + 1;
    // Hide what must not be mirrored: the first-person hands/items and the water itself (shader discards it).
    const hv = this.held.visible, ov = this.heldOff.visible;
    this.held.visible = this.heldOff.visible = false;
    u.uReflPass.value = 1;
    u.uReflY.value = planeY;
    let ok: boolean;
    try { ok = this.reflection.update(this.renderer, this.scene, this.camera, planeY); } finally {
      u.uReflPass.value = 0;
      this.held.visible = hv; this.heldOff.visible = ov;
    }
    u.uReflTex.value = ok ? this.reflection.target.texture : null;
    u.uReflMat.value.copy(this.reflection.matrix);
  }

  /** Draw the frame: through the post chain when there is one, directly otherwise (and as a fallback). */
  private renderFrame(dt: number) {
    try { this.updateReflection(); } catch (e) {
      console.error('[shaders] water reflection failed — switched off', e);
      this.governor.disabled.add('reflect'); this.reflection?.dispose(); this.reflection = null; this.applyShaders();
    }
    if (this.post) {
      try {
        if (this.fx.on.godrays) this.updateGodrays();
        this.post.render(dt);
        return;
      } catch (e) {
        console.error('[shaders] post-processing failed — rendering without it', e);
        this.post.dispose();
        this.post = null;
        this.postFailed = true;
        this.toast('Bloom/anti-aliasing failed on this device and were switched off', 'warn');
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  private godV = new THREE.Vector3();
  private godUv = new THREE.Vector2();
  private updateGodrays() {
    const sd = this.sky.sunDirection(this.godV);
    const d = this.sky.daylight;
    if (sd.y < -0.02 || d < 0.05 || this.isStation) { this.post!.setSun(null, 0, this.sky.sunColor); return; }
    const camDir = this.camera.getWorldDirection(tmpV2.set(0, 0, 0));
    const facing = camDir.dot(sd);
    const p = this.godV.copy(this.camera.position).addScaledVector(sd, 200).project(this.camera);
    if (facing <= 0.1 || p.z > 1) { this.post!.setSun(null, 0, this.sky.sunColor); return; }
    this.godUv.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
    const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
    const strength = (this.fx.level === 'max' ? 0.45 : this.fx.level === 'cinematic' ? 0.75 : 0.55) * Math.min(1, d * 1.5) * THREE.MathUtils.clamp(1.6 - edge, 0, 1) * (this.weather?.raining ? 0.3 : 1);
    this.post!.setSun(this.godUv, strength, this.sky.sunColor);
  }

  /** Called about once a second: let the governor switch off heavy effects if we can't hold the frame rate. */
  private governShaders(dt: number) {
    if (this.shaderFailed && this.fx.level !== 'off') {
      this.applyShaders();
      this.toast('A graphics effect failed on this device — shaders switched off', 'warn');
      return;
    }
    this.govT += dt;
    if (this.govT < 1) return;
    const step = this.govT;
    this.govT = 0;
    const off = this.governor.check(this.dynRes.fps, this.dynRes.target, this.dynRes.scale <= this.dynRes.min + 0.01, this.fx, step);
    if (off) {
      this.applyShaders();
      this.toast(`Graphics: turned off ${EFFECT_INFO[off].label.toLowerCase()} to keep the game smooth`);
      this.hud.shaderReduced = [...this.governor.disabled] as ShaderEffect[];
    }
  }

  /** Fog hides the far edge: the detailed area without LOD, or the LOD ring when enabled. */
  private applyFog(weather = 0) {
    const q = PRESETS[this.opts.settings.quality];
    const detail = q.renderDistance * 16;
    const fog = this.scene.fog as THREE.Fog;
    const far = this.lod.radius > 0 ? this.lod.radius * 0.95 : detail * 0.95;
    const near = this.lod.radius > 0 ? detail * 0.7 : detail * 0.55;
    fog.far = far * (1 - weather * 0.55);
    fog.near = near * (1 - weather * 0.6);
    this.camera.far = Math.max(300, far + 50);
    this.camera.updateProjectionMatrix();
    this.sky?.setFar(this.camera.far);
    this.traffic?.setReach(this.camera.far);
  }

  // ───────────────────────── actions from UI / keys ─────────────────────────

  action(a: string) {
    if (a.startsWith('slot')) { this.selectSlot(Number(a.slice(4))); return; }
    switch (a) {
      case 'camera': this.cameraMode = this.cameraMode === 'first' ? 'third' : 'first'; this.hud.camera = this.cameraMode; this.emit(); break;
      case 'fly': if (this.mode === 'creative') { this.flying = !this.flying; this.toast(this.flying ? 'Flight on' : 'Flight off'); } break;
      case 'swaphands': this.swapHands(); break;
      case 'jump': this.input.pressed.add('jump'); break;
      case 'ability0': this.useAbility(0); break;
      case 'ability1': this.useAbility(1); break;
      case 'ability2': this.useAbility(2); break;
      case 'slide': this.input.pressed.add('slide'); break;
      case 'unlocked': if (!this.uiOpen && !this.paused && !this.hud.dead) this.uiAction?.('pause'); break;
      default: this.uiAction?.(a);
    }
  }

  /** Set by the React layer for UI-level actions (inventory, pause, chat, help). */
  uiAction?: (a: string) => void;

  selectSlot(i: number) {
    this.inventory.selected = ((i % 9) + 9) % 9;
    this.hud.selected = this.inventory.selected;
    this.audio.play('click');
    this.emit();
  }

  swapSlots(a: number, b: number) {
    this.inventory.swap(a, b);
    this.opts.net?.client.send({ t: 'swap', a, b });
    this.syncInventory();
  }

  /** Swap the item in your right hand with your left hand (offhand). */
  swapHands() {
    if (this.hud.dead || this.piloting) return;
    this.swapSlots(this.inventory.selected, OFFHAND_SLOT);
    const off = this.inventory.offhand;
    this.toast(off ? `Left hand: ${itemDef(off.item)?.name} — use/place uses it when your right hand can't` : 'Left hand empty');
    this.audio.play('click');
  }

  craftRecipe(id: string) {
    const r = RECIPES.find((x) => x.id === id);
    if (!r) return;
    if (this.opts.net) {
      // Server is authoritative: it validates and replies with the new inventory.
      this.opts.net.client.send({ t: 'craft', recipe: id, seq: this.opts.net.client.seq++ });
      this.audio.play('craft');
      return;
    }
    if (craft(this.inventory, r, { station: this.isNearStation(), bench: this.isNearStation(Block.Workbench) })) {
      this.audio.play('craft');
      this.event('craft', r.output.item, 1);
      this.toast(`Crafted ${r.output.count}× ${itemDef(r.output.item)?.name}`, 'good');
      this.syncInventory();
    } else this.toast('Missing materials' + (r.station && !this.isNearStation() ? ' (needs a Fabricator nearby)' : r.bench ? ' (needs a Crafting Table nearby)' : ''), 'warn');
  }

  /** Switch between Survival and Creative (single-player only; the server decides in multiplayer). */
  setMode(mode: GameMode) {
    if (this.opts.net || mode === this.mode) return;
    this.mode = mode;
    if (mode === 'survival') {
      this.flying = false;
      this.vitals.health = Math.max(this.vitals.health, 1);
    } else {
      this.vitals = newVitals();
      if (this.hud.dead) { this.hud.dead = false; }
    }
    this.toast(mode === 'creative' ? 'Creative mode — unlimited blocks, instant breaking, double-jump to fly' : 'Survival mode — health, hunger and crafting matter again', 'good');
    this.refreshHud();
    this.saveNow();
  }

  /** Creative mode: spawn any item into the selected slot. */
  creativeGive(item: string) {
    if (this.mode !== 'creative') return;
    const def = itemDef(item);
    if (!def) return;
    this.inventory.slots[this.inventory.selected] = { item, count: def.stack };
    this.syncInventory();
  }

  respawn() {
    if (this.opts.net) {
      this.opts.net.client.send({ t: 'respawn' });
      this.hud.dead = false;
      this.emit();
      return;
    }
    this.vitals = newVitals();
    this.body.x = this.spawn.x; this.body.y = this.spawn.y + 1; this.body.z = this.spawn.z;
    this.body.vx = this.body.vy = this.body.vz = 0;
    this.hud.dead = false;
    this.emit();
  }

  private toast(text: string, kind: 'info' | 'warn' | 'good' = 'info') {
    const id = this.toastId++;
    this.hud.toasts = [...this.hud.toasts.slice(-3), { id, text, kind }];
    this.emit();
    setTimeout(() => {
      this.hud.toasts = this.hud.toasts.filter((t) => t.id !== id);
      this.emit();
    }, 2600);
  }

  private syncInventory() {
    this.hud.inventory = this.inventory.snapshot();
    this.hud.selected = this.inventory.selected;
    this.emit();
  }

  sendTrade(to: string, give: TradeItem[], want: TradeItem[]) {
    this.opts.net?.client.send({ t: 'trade_offer', to, give, want });
  }

  respondTrade(id: number, accept: boolean) {
    this.opts.net?.client.send({ t: 'trade_respond', id, accept });
    this.hud.tradeOffers = this.hud.tradeOffers.filter((o) => o.id !== id);
    this.emit();
  }

  sendChat(text: string) {
    this.opts.net?.client.send({ t: 'chat', text });
  }

  // ───────────────────────── persistence ─────────────────────────

  buildSave(): WorldSave {
    return {
      ...this.save,
      mode: this.mode,
      updatedAt: Date.now(),
      playTime: this.playTime,
      player: {
        pos: [this.body.x, this.body.y, this.body.z], yaw: this.yaw, pitch: this.pitch, vitals: { ...this.vitals },
        inventory: this.inventory.snapshot(), selected: this.inventory.selected,
      },
      edits: this.world.exportEdits(),
      crops: { ...this.crops },
      missions: structuredClone(this.missions),
      progression: structuredClone(this.progression),
      ship: this.ship ? { pos: [this.ship.body.x, this.ship.body.y, this.ship.body.z], yaw: this.ship.yaw, boarded: this.piloting } : this.save.ship,
      kills: { ...this.kills },
      companions: this.creatureSim?.companionsOf('me').map((c) => ({ kind: c.kind, health: Math.round(c.health), sit: c.sit })) ?? [],
    };
  }

  saveNow() {
    if (this.opts.net || this.hud.loading || this.disposed) return;
    this.opts.onSave?.(this.buildSave());
  }

  // ───────────────────────── multiplayer ─────────────────────────

  private applyRemoteEditToEdits(x: number, y: number, z: number, id: number) {
    // Before chunks exist, record edits so they apply when chunks stream in.
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    const key = `${cx},${cz}`;
    let m = this.world.edits.get(key);
    if (!m) this.world.edits.set(key, (m = new Map()));
    const lx = ((x % 16) + 16) % 16, lz = ((z % 16) + 16) % 16;
    m.set(lx + lz * 16 + y * 256, id);
  }

  private bindNet(client: NetClient) {
    client.onStatus = (s, detail) => {
      if (this.hud.online) this.hud.online = { ...this.hud.online, status: s };
      if (s === 'disconnected') this.toast('Connection lost — reconnecting…', 'warn');
      if (s === 'error') this.opts.onFatal?.(detail ?? 'Disconnected from server');
      this.emit();
    };
    client.onMessage = (m) => {
      switch (m.t) {
        case 'welcome':
          // Reconnected: resync state from the authoritative server.
          this.myId = m.id;
          for (const [x, y, z, id] of m.edits) {
            if (this.world.getBlock(x, y, z) === -1) this.applyRemoteEditToEdits(x, y, z, id);
            else if (this.world.getBlock(x, y, z) !== id) this.world.setBlock(x, y, z, id);
          }
          this.inventory.load(m.inventory);
          this.syncInventory();
          this.sky.time = m.time;
          this.saveMpLoadout();
          this.toast('Reconnected', 'good');
          break;
        case 'player_join': if (m.player.id !== this.myId) this.addRemote(m.player); break;
        case 'player_leave': this.removeRemote(m.id); break;
        case 'players':
          for (const pl of m.players) {
            if (pl.id === this.myId) continue;
            const r = this.remotes.get(pl.id) ?? this.addRemote(pl);
            r.target.set(pl.pos.x, pl.pos.y, pl.pos.z);
            r.yaw = pl.yaw; r.pitch = pl.pitch;
          }
          for (const id of [...this.remotes.keys()]) if (!m.players.some((p) => p.id === id)) this.removeRemote(id);
          if (this.hud.online) this.hud.online.players = m.players.length;
          break;
        case 'block':
          if (this.world.getBlock(m.x, m.y, m.z) === -1) this.applyRemoteEditToEdits(m.x, m.y, m.z, m.block);
          else if (this.world.getBlock(m.x, m.y, m.z) !== m.block) {
            const before = this.world.getBlock(m.x, m.y, m.z);
            this.world.setBlock(m.x, m.y, m.z, m.block);
            if (m.block === 0 && before > 0) this.particles.burst(m.x, m.y, m.z, blockDef(before).side, 8);
          }
          break;
        case 'reject':
          if (m.x !== undefined && m.block !== undefined && this.world.getBlock(m.x, m.y!, m.z!) !== -1) this.world.setBlock(m.x, m.y!, m.z!, m.block);
          if (m.reason !== 'too fast') this.toast(`Server: ${m.reason}`, 'warn');
          break;
        case 'inventory': this.inventory.load(m.inventory); this.syncInventory(); break;
        case 'correct': this.body.x = m.pos.x; this.body.y = m.pos.y; this.body.z = m.pos.z; this.body.vx = this.body.vy = this.body.vz = 0; break;
        case 'chat':
          this.hud.chat = [...this.hud.chat.slice(-30), { from: m.from, text: m.text, at: Date.now() }];
          this.emit();
          break;
        case 'error': this.toast(m.message, 'warn'); break;
        case 'trade_offer':
          this.hud.tradeOffers = [...this.hud.tradeOffers.filter((o) => o.id !== m.id), { id: m.id, from: m.from.name, give: m.give, want: m.want }];
          this.audio.play('quest');
          this.toast(`${m.from.name} sent you a trade offer`, 'good');
          this.uiAction?.('trade-incoming');
          break;
        case 'trade_result':
          this.hud.tradeOffers = this.hud.tradeOffers.filter((o) => o.id !== m.id);
          if (m.status === 'sent') this.toast('Trade offer sent');
          else if (m.status === 'accepted') { this.toast('Trade completed!', 'good'); this.audio.play('craft'); }
          else this.toast(`Trade ${m.status}${m.reason ? `: ${m.reason}` : ''}`, 'warn');
          this.emit();
          break;
        case 'fx': {
          const c = m.color;
          if (m.ability === 'pulse' || m.ability === 'slam') { this.vfx.ring(m.pos.x, m.pos.y - 1, m.pos.z, m.radius, c); this.vfx.burst(m.pos.x, m.pos.y, m.pos.z, m.radius * 0.5, c); }
          else if (m.ability === 'restore') this.vfx.ring(m.pos.x, m.pos.y - 1, m.pos.z, m.radius, 0x40e0a0, 0.7);
          else this.vfx.burst(m.pos.x, m.pos.y, m.pos.z, 1.4, c);
          if (m.ability === 'restore' && Math.hypot(m.pos.x - this.body.x, m.pos.z - this.body.z) <= m.radius) this.toast('An ally restored your shields', 'good');
          break;
        }
        case 'look': {
          const r = this.remotes.get(m.id);
          if (!r || !SUITS[m.suit as SuitId]) break;
          const pos = r.avatar.root.position.clone();
          this.scene.remove(r.avatar.root);
          r.avatar.dispose();
          r.avatar = new Avatar(m.look.primary, m.look.accent, { helmet: m.look.helmet, suit: m.suit });
          r.avatar.root.add(r.tag);
          r.avatar.root.position.copy(pos);
          this.scene.add(r.avatar.root);
          break;
        }
        case 'op': {
          const prevStatus = this.mpOp?.status;
          this.mpOp = m.op;
          if (m.op && m.op.status === 'success' && prevStatus !== 'success') this.audio.play('quest');
          this.emit();
          break;
        }
        case 'blocks':
          for (const [x, y, z, id] of m.list) {
            if (this.world.getBlock(x, y, z) === -1) this.applyRemoteEditToEdits(x, y, z, id);
            else this.world.setBlock(x, y, z, id);
          }
          break;
        case 'progress': {
          const local = this.progression;
          const srv = m.progression as Progression;
          // Server owns XP/ranks/upgrades; suit choice and looks stay local (all suits are free online).
          this.progression = { ...srv, suits: local.suits, activeSuit: local.activeSuit, looks: local.looks };
          this.mpCredits = m.credits;
          if (m.gained?.ranks) { this.audio.play('quest'); this.toast(`Explorer Rank ${srv.rank}! +${m.gained.ranks} ability point (Suit Bay: G)`, 'good'); }
          this.emit();
          break;
        }
        case 'exo':
          this.combat.energy = m.energy; this.combat.shield = m.shield; this.combat.overshield = m.overshield; this.combat.veilT = m.veil;
          break;
        case 'creatures':
          this.creatures.set(m.list.map(([id, k, x, y, z, yaw, flags, hp, variant]) => ({ id, kind: CREATURE_KINDS[k] ?? 'grazer', x, y, z, yaw, hurt: (flags & 1) === 1, flags, hp, variant })));
          this.vfx.syncBolts((m.proj ?? []).map(([id, x, y, z, color]) => ({ id, x, y, z, color })));
          break;
        case 'cfx':
          for (const f of m.fx) {
            if (f.k === 'death' && f.id !== undefined) this.creatureDeathFx(f.id, CREATURE_KINDS[f.kind ?? 0] ?? 'grazer', f.x, f.y, f.z);
            else if (f.k === 'block') this.vfx.burst(f.x, f.y, f.z, 0.5, 0xffd080, 0.15);
            else if (f.k === 'repair') this.vfx.burst(f.x, f.y, f.z, 0.6, 0x9aff6a, 0.25);
          }
          break;
        case 'vitals': {
          const prev = this.vitals.health;
          this.vitals.health = m.health;
          this.vitals.hunger = m.hunger;
          if (m.health < prev) this.audio.play('hurt');
          if (m.dead && !this.hud.dead) this.die();
          this.refreshHud();
          break;
        }
        case 'env': this.sky.time = m.time; break;
        case 'shot': {
          const o = new THREE.Vector3(m.origin.x, m.origin.y, m.origin.z);
          this.shotVisual(o, new THREE.Vector3(m.dir.x, m.dir.y, m.dir.z), m.dist, m.item ?? 'blaster');
          if (m.from !== this.myId) this.audio.play(this.shotSound(m.item ?? 'blaster'));
          break;
        }
        case 'zap': {
          const f = new THREE.Vector3(m.from.x, m.from.y, m.from.z), t = new THREE.Vector3(m.to.x, m.to.y, m.to.z);
          const d = t.clone().sub(f);
          this.addTracer(f, d.clone().normalize(), d.length(), m.color);
          break;
        }
        case 'heal_fx': this.vfx.burst(m.pos.x, m.pos.y, m.pos.z, 0.7, 0x7cf0a0, 0.3); break;
      }
    };
  }

  private addRemote(pl: PlayerState): RemotePlayer {
    const hue = [...pl.name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
    const avatar = new Avatar(0xe8ecf2, new THREE.Color().setHSL(hue / 360, 0.8, 0.55).getHex());
    const tag = makeNameTag(pl.name);
    avatar.root.add(tag);
    avatar.root.position.set(pl.pos.x, pl.pos.y, pl.pos.z);
    this.scene.add(avatar.root);
    const r: RemotePlayer = { name: pl.name, avatar, tag, target: new THREE.Vector3(pl.pos.x, pl.pos.y, pl.pos.z), yaw: pl.yaw, pitch: pl.pitch, lastPos: new THREE.Vector3(pl.pos.x, pl.pos.y, pl.pos.z) };
    this.remotes.set(pl.id, r);
    return r;
  }

  private removeRemote(id: string) {
    const r = this.remotes.get(id);
    if (!r) return;
    this.scene.remove(r.avatar.root);
    r.avatar.dispose();
    (r.tag.material as THREE.SpriteMaterial).map?.dispose();
    this.remotes.delete(id);
  }

  // ───────────────────────── simulation ─────────────────────────

  private actor(): ActorState {
    return {
      eye: { x: this.body.x, y: this.body.y + PLAYER.eyeHeight, z: this.body.z },
      feet: { x: this.body.x, y: this.body.y, z: this.body.z },
      mode: this.mode,
      inventory: this.inventory,
    };
  }

  private isNearStation(block: Block = Block.CraftingTable): boolean {
    const bx = Math.floor(this.body.x), by = Math.floor(this.body.y), bz = Math.floor(this.body.z);
    for (let y = by - 2; y <= by + 3; y++)
      for (let z = bz - 4; z <= bz + 4; z++)
        for (let x = bx - 4; x <= bx + 4; x++) if (this.world.getBlock(x, y, z) === block) return true;
    return false;
  }

  private frame(dt: number) {
    this.gamepad.poll(dt, this.input, (a) => {
      if (a === 'gamepad-connected') { this.toast('Controller connected — Start: pause · Back: Suit Bay · see How to play', 'good'); return; }
      if (a === 'pause' || a === 'close') { this.uiAction?.(a === 'pause' && this.uiOpen ? 'close' : a); return; }
      if (this.cinematic) { this.skipCinematic(); return; }
      this.action(a);
    }, { uiOpen: this.uiOpen || this.paused || this.hud.dead, flying: this.flying || this.piloting, sensitivity: this.opts.settings.sensitivity });
    const ready = this.chunks.isReadyAround(this.body.x, this.body.z);
    if (this.hud.loading) {
      this.chunks.update(this.body.x, this.body.z, 8);
      const want = (2 * PRESETS[this.opts.settings.quality].renderDistance + 3) ** 2;
      this.hud.loadingProgress = Math.min(1, this.chunks.loadedCount / Math.min(want, 49));
      if (ready) {
        this.hud.loading = false;
        // If spawning inside terrain (or a stale saved position), lift to the surface.
        this.settleBody();
        if (!this.opts.net) { this.setupOutpost(); this.setupShip(); }
      }
      this.updateCamera(dt);
      this.renderFrame(dt);
      this.hudT += dt;
      if (this.hudT > 0.2) { this.hudT = 0; this.emit(); }
      return;
    }

    const playing = !this.paused && !this.hud.dead && !this.cinematic;
    if (this.cinematic && (this.input.take('attack') || this.input.take('use') || this.input.take('jump'))) this.skipCinematic();
    if (playing) {
      this.playTime += dt * 1000;
      this.updateLook();
      this.updateMovement(dt);
      if (!this.uiOpen) this.updateInteraction(dt);
      this.updateVitals(dt);
    }
    if (!this.paused || this.opts.net) {
      tickCombat(this.combat, dt);
      this.vfx.update(dt);
      this.updateCreatures(dt);
      this.tickOps(dt);
      this.checkBossIntro();
      this.updateMpCaptive(dt);
      this.updateNpc(dt);
      this.syncShipMesh(dt);
      this.updateTracers(dt);
      this.updateMissiles(dt);
      this.sky.update(dt, this.camera.position, this.scene.background as THREE.Color, this.scene.fog as THREE.Fog);
      this.weather?.update(dt, this.camera.position);
      this.traffic?.update(dt, this.camera.position, this.sky.daylight);
      this.particles.update(dt);
      this.updateRemotes(dt);
    }
    this.updateLighting();
    this.chunks.update(this.body.x, this.body.z, PRESETS[this.opts.settings.quality].meshBudgetMs);
    this.lod.update(this.body.x, this.body.z);
    this.updateCamera(dt);

    // Crops
    this.cropT += dt;
    if (this.cropT > 5 && !this.opts.net) {
      this.cropT = 0;
      if (growCrops(this.world, this.crops, this.playTime).length) this.toast('Your crops have grown', 'good');
    }
    // Networking (10 Hz movement updates)
    this.netT += dt;
    if (this.opts.net && this.netT > 0.1) {
      this.netT = 0;
      this.opts.net.client.send({ t: 'move', pos: { x: this.body.x, y: this.body.y, z: this.body.z }, yaw: this.yaw, pitch: this.pitch, seq: this.opts.net.client.seq++ });
    }
    // Autosave
    this.saveT += dt;
    if (this.saveT > 30) { this.saveT = 0; this.saveNow(); }

    this.governShaders(dt);
    // Dynamic resolution
    if (this.dynRes.update(dt)) {
      const q = PRESETS[this.opts.settings.quality];
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.maxPixelRatio) * this.dynRes.scale);
      this.onResize();
    }

    this.renderFrame(dt);

    this.hudT += dt;
    if (this.hudT > 0.12) { this.hudT = 0; this.refreshHud(); }
  }

  /** First load of a new world: stamp the outpost near spawn. Always: place Vex. */
  private setupOutpost() {
    let pos = this.save.outpostPos ?? null;
    if (!this.save.outpostBuilt) {
      const p = buildOutpost(this.world, Math.floor(this.spawn.x) + 7, Math.floor(this.spawn.z) + 7);
      pos = [p.x, p.y, p.z];
      this.save.outpostBuilt = true;
      this.save.outpostPos = pos;
      this.toast('A supply outpost is nearby — talk to Quartermaster Vex', 'good');
    }
    if (!pos && this.isStation) pos = [0.5, STATION_DECK, -2.5];
    if (!pos) {
      const x = Math.floor(this.spawn.x) + 2, z = Math.floor(this.spawn.z) + 2;
      pos = [x + 0.5, this.world.surfaceY(x, z), z + 0.5];
    }
    const avatar = new Avatar(0x3a4458, 0xffb020);
    avatar.root.add(makeNameTag(Game.NPC_NAME));
    avatar.root.position.set(pos[0], pos[1], pos[2]);
    this.scene.add(avatar.root);
    this.npc = { avatar, pos: new THREE.Vector3(pos[0], pos[1], pos[2]) };
  }

  private updateNpc(dt: number) {
    if (!this.npc) return;
    const { avatar, pos } = this.npc;
    const dx = this.body.x - pos.x, dz = this.body.z - pos.z;
    const dist = Math.hypot(dx, dz);
    const near = dist < 10;
    const want = near ? Math.atan2(-dx, -dz) : avatar.root.rotation.y;
    let d = want - avatar.root.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    // Vex turns slowly toward you with his body and quickly with his head, and waves when you arrive.
    avatar.root.rotation.y += d * Math.min(1, dt * 2);
    avatar.headYaw = near ? Math.max(-0.9, Math.min(0.9, d)) : 0;
    if (dist < 6 && !this.npcGreeted) { this.npcGreeted = true; avatar.wave = 1.6; }
    if (dist > 14) this.npcGreeted = false;
    avatar.animate(dt, 0, near ? Math.atan2(this.body.y - pos.y, Math.max(1, dist)) * -0.5 : 0, false);
  }

  private npcRay(origin: THREE.Vector3, dir: THREE.Vector3, max: number): number | null {
    if (!this.npc) return null;
    const p = this.npc.pos;
    const box = new THREE.Box3(new THREE.Vector3(p.x - 0.4, p.y, p.z - 0.4), new THREE.Vector3(p.x + 0.4, p.y + 1.9, p.z + 0.4));
    const hit = new THREE.Ray(origin, dir).intersectBox(box, new THREE.Vector3());
    const d = hit ? hit.distanceTo(origin) : Infinity;
    return d <= max ? d : null;
  }

  // ───────────────────────── missions & trading ─────────────────────────

  private event(type: ObjectiveType, id: string, count = 1) {
    if (this.opts.net) return;
    const before = JSON.stringify(this.missions.active);
    const changed = missionEvent(this.missions, type, id, count);
    if (!changed.length || before === JSON.stringify(this.missions.active)) return;
    for (const mid of new Set(changed)) {
      const a = this.missions.active.find((m) => m.id === mid)!;
      const def = missionDef(mid)!;
      def.objectives.forEach((o, i) => {
        if (o.type === type && o.id === id && a.progress[i] === o.count) { this.toast(`✓ ${o.label}`, 'good'); this.audio.play('quest'); }
      });
    }
    this.emit();
  }

  acceptMission(id: string) {
    if (!acceptMission(this.missions, id)) { this.toast('You can run up to 3 missions at a time', 'warn'); return; }
    const def = missionDef(id)!;
    this.audio.play('quest');
    this.toast(`Mission accepted: ${def.title}`, 'good');
    if (def.boss && this.creatureSim && this.npc) {
      const a = Math.random() * Math.PI * 2;
      const x = Math.floor(this.npc.pos.x + Math.cos(a) * 24), z = Math.floor(this.npc.pos.z + Math.sin(a) * 24);
      const y = this.world.surfaceY(x, z);
      if (y > 0) { const b = this.creatureSim.spawnAt('warden', x + 0.5, y + 0.1, z + 0.5); b.ai = 'chase'; b.target = 'me'; b.lastSeen = { x: this.body.x, z: this.body.z }; b.introT = 3.2; this.bossMax = b.health; }
      this.toast('The ground trembles… the Crystal Warden approaches!', 'warn');
    }
    this.emit();
  }

  completeMission(id: string) {
    const r = completeMission(this.missions, id, this.inventory);
    if (r === 'full') { this.toast('Make room in your inventory for the reward first', 'warn'); return; }
    if (!r) return;
    const def = missionDef(id)!;
    this.audio.play('quest');
    this.toast(`Mission complete: ${def.title} (+${def.reward.credits} credits)`, 'good');
    this.syncInventory();
  }

  trade(kind: 'buy' | 'sell', item: string, count = 1) {
    const err = kind === 'buy' ? buyItem(this.missions, this.inventory, item, count) : sellItem(this.missions, this.inventory, item, count);
    if (err) this.toast(err, 'warn');
    else { this.audio.play('craft'); this.syncInventory(); }
  }

  // ───────────────────────── starship ─────────────────────────

  private setupShip() {
    const s = this.save.ship;
    if (!s) return;
    let [x, y, z] = s.pos;
    if (![x, y, z].every(Number.isFinite)) { x = this.spawn.x; z = this.spawn.z; y = WORLD_HEIGHT + 8; }
    this.spawnShip(x, y, z, s.yaw);
    if (s.boarded) {
      this.piloting = true;
      this.toast('Arrived in orbit — descend to land (ascend: jump, descend: shift / ⤓)', 'good');
    }
  }

  private spawnShip(x: number, y: number, z: number, yaw: number) {
    const { group, flames } = buildShipMesh();
    this.scene.add(group);
    this.ship = { group, flames, body: { x, y, z, vx: 0, vy: 0, vz: 0, onGround: false }, yaw };
    this.liftShipClear();
    this.syncShipMesh(0);
  }

  private syncShipMesh(dt: number) {
    if (!this.ship) return;
    const { group, body, flames } = this.ship;
    group.position.set(body.x, body.y, body.z);
    group.rotation.y = this.ship.yaw;
    const speed = Math.hypot(body.vx, body.vy, body.vz);
    const s = this.piloting ? 0.6 + Math.min(1, speed / 20) * 1.4 + Math.sin(performance.now() / 50) * 0.1 : 0.3;
    for (const f of flames) f.scale.set(1, 1, s * 1.2);
    void dt;
  }

  /** Raise the ship until its collision box is free of blocks (deploying on slopes, edits by others). */
  private liftShipClear() {
    if (!this.ship) return;
    const b = this.ship.body, hw = SHIP.width / 2;
    // Also require a block of headroom so the ship can always climb out.
    const blocked = () => {
      for (let y = Math.floor(b.y); y <= Math.floor(b.y + SHIP.height + 1); y++)
        for (let z = Math.floor(b.z - hw); z <= Math.floor(b.z + hw - 1e-4); z++)
          for (let x = Math.floor(b.x - hw); x <= Math.floor(b.x + hw - 1e-4); x++) if (this.world.solidAt(x, y, z)) return true;
      return false;
    };
    for (let i = 0; i < 40 && blocked(); i++) b.y = Math.floor(b.y) + 1;
  }

  private shipRay(origin: THREE.Vector3, dir: THREE.Vector3, max: number): number | null {
    if (!this.ship) return null;
    const b = this.ship.body, hw = SHIP.width / 2 + 0.6;
    const box = new THREE.Box3(new THREE.Vector3(b.x - hw, b.y, b.z - hw), new THREE.Vector3(b.x + hw, b.y + SHIP.height + 0.4, b.z + hw));
    const hit = new THREE.Ray(origin, dir).intersectBox(box, new THREE.Vector3());
    const d = hit ? hit.distanceTo(origin) : Infinity;
    return d <= max ? d : null;
  }

  private board() {
    if (!this.ship) return;
    this.liftShipClear();
    this.piloting = true;
    this.flying = false;
    this.cameraMode = 'third';
    this.hud.camera = 'third';
    this.audio.play('engine');
    this.toast('Piloting — move to fly, look to steer, jump/shift to climb/descend, Place to exit. Fly high to reach orbit.', 'info');
    this.emit();
  }

  private disembark() {
    if (!this.ship) return;
    const b = this.ship.body;
    if (Math.hypot(b.vx, b.vy, b.vz) > 3) { this.toast('Slow down before leaving the ship', 'warn'); return; }
    // Find a clear spot beside the ship.
    for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3]]) {
      const x = Math.floor(b.x + dx), z = Math.floor(b.z + dz);
      const y = this.world.surfaceY(x, z);
      if (y > 0 && Math.abs(y - b.y) < 6) {
        this.body.x = x + 0.5; this.body.y = y; this.body.z = z + 0.5; this.body.vx = this.body.vy = this.body.vz = 0;
        this.piloting = false;
        this.cameraMode = 'first';
        this.hud.camera = 'first';
        this.save.ship = { pos: [b.x, b.y, b.z], yaw: this.ship.yaw };
        this.emit();
        return;
      }
    }
    this.toast('Land on solid ground to get out', 'warn');
  }

  private updateShip(dt: number) {
    const ship = this.ship!;
    const b = ship.body;
    const k = this.input.keys;
    let mx = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + this.input.joy.x;
    let mz = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + this.input.joy.y;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const up = (k.has('Space') || this.input.jumpHeld ? 1 : 0) - (k.has('ShiftLeft') || k.has('ControlLeft') || this.input.descend ? 1 : 0);
    // Steer: the ship turns toward where the player is looking.
    let dy = this.yaw - ship.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    ship.yaw += dy * Math.min(1, dt * 3);
    const fx = -Math.sin(this.yaw) * Math.cos(this.pitch), fy = Math.sin(this.pitch), fz = -Math.cos(this.yaw) * Math.cos(this.pitch);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const high = b.y > WORLD_HEIGHT;
    const max = high ? SHIP.maxSpeedHigh : SHIP.maxSpeedLow;
    b.vx += (fx * mz + rx * mx) * SHIP.accel * dt;
    b.vz += (fz * mz + rz * mx) * SHIP.accel * dt;
    b.vy += (fy * mz * SHIP.accel + up * SHIP.vertical * 2) * dt;
    const drag = Math.exp(-SHIP.drag * dt);
    b.vx *= drag; b.vz *= drag; b.vy *= drag;
    const sp = Math.hypot(b.vx, b.vy, b.vz);
    if (sp > max) { b.vx *= max / sp; b.vy *= max / sp; b.vz *= max / sp; }
    moveBody(b, dt, (x, y, z) => this.world.solidAt(x, y, z), { width: SHIP.width, height: SHIP.height });
    if (b.y < 2) { b.y = 2; b.vy = 0; }
    // The pilot rides inside: chunk streaming, saving and the HUD follow the ship.
    this.body.x = b.x; this.body.y = b.y + 0.3; this.body.z = b.z;
    this.body.vx = b.vx; this.body.vy = b.vy; this.body.vz = b.vz;
    if (Math.random() < dt * 3 && sp > 2) this.audio.play('engine');
    // Leaving the atmosphere opens the star map.
    if (b.y > WORLD_HEIGHT + 22 && !this.orbitShown) {
      this.orbitShown = true;
      b.vx = b.vy = b.vz = 0;
      this.uiAction?.('starmap');
    }
    if (b.y < WORLD_HEIGHT + 10) this.orbitShown = false;
    if (this.input.take('use')) this.disembark();
    this.input.take('attack');
  }

  /** Jump to another planet/station from orbit (single-player). */
  travelTo(dest: PlanetId): string | null {
    if (this.opts.net) return 'Space travel is single-player for now';
    if (!this.ship || !this.piloting) return 'You need to be in your starship';
    if (dest === this.world.planet) { this.descendFromOrbit(); return null; }
    if (this.mode === 'survival') {
      if (this.inventory.count('energy_cell') < JUMP_FUEL) return `A jump needs ${JUMP_FUEL} Energy Cells`;
      this.inventory.remove('energy_cell', JUMP_FUEL);
    }
    const here = this.buildSave();
    const b = this.ship.body;
    const ground = this.world.surfaceY(Math.floor(b.x), Math.floor(b.z));
    const next = travelSave(here, dest, [b.x, ground > 0 ? ground : b.y, b.z]);
    this.audio.play('quest');
    this.opts.onTravel?.(next);
    return null;
  }

  descendFromOrbit() {
    if (!this.ship) return;
    this.ship.body.y = WORLD_HEIGHT + 4;
    this.ship.body.vy = -6;
  }

  // ───────────────────────── exosuits & abilities ─────────────────────────

  private makeAvatar(): Avatar {
    const look = suitLook(this.progression);
    return new Avatar(look.primary, look.accent, { helmet: look.helmet, suit: this.progression.activeSuit });
  }

  /** Rebuild the avatar after changing suit/colours. */
  private refreshAvatar() {
    this.scene.remove(this.avatar.root);
    this.avatar.dispose();
    this.avatar = this.makeAvatar();
    this.scene.add(this.avatar.root);
  }

  equipSuit(id: SuitId) {
    if (!this.progression.suits.includes(id)) return;
    this.progression.activeSuit = id;
    const energy = Math.min(this.combat.energy, SUITS[id].energy);
    this.combat = newCombatState(id);
    this.combat.energy = energy;
    this.refreshAvatar();
    this.saveMpLoadout();
    this.toast(`${SUITS[id].name} suit equipped`, 'good');
    this.emit();
  }

  buySuit(id: SuitId) {
    const err = unlockSuit(this.progression, id, this.inventory, this.missions);
    if (err) this.toast(err, 'warn');
    else { this.audio.play('quest'); this.toast(`${SUITS[id].name} suit unlocked!`, 'good'); this.syncInventory(); }
  }

  setLook(id: SuitId, look: { primary: number; accent: number; helmet: number }) {
    this.progression.looks[id] = { ...look };
    if (id === this.progression.activeSuit) this.refreshAvatar();
    this.saveMpLoadout();
    this.emit();
  }

  private saveMpLoadout() {
    if (!this.opts.net) return;
    try { localStorage.setItem('galactic.mpSuit', JSON.stringify({ suit: this.progression.activeSuit, look: this.progression.looks[this.progression.activeSuit] })); } catch { /* ignore */ }
    this.opts.net.client.send({ t: 'loadout', suit: this.progression.activeSuit, look: suitLook(this.progression) });
  }

  /** Multiplayer: credits held in the account profile on the server. */
  mpCredits = 0;

  rankAbility(id: AbilityId) {
    if (this.opts.net) { this.opts.net.client.send({ t: 'rank_ability', ability: id }); return; }
    const err = rankUpAbility(this.progression, id);
    if (err) this.toast(err, 'warn'); else { this.audio.play('quest'); this.emit(); }
  }

  upgradeWeapon(item: string) {
    if (this.opts.net) { this.opts.net.client.send({ t: 'upgrade_weapon', item }); return; }
    const err = upgradeWeapon(this.progression, item, this.inventory, this.missions);
    if (err) this.toast(err, 'warn'); else { this.audio.play('craft'); this.toast(`${itemDef(item)?.name} upgraded to Mk ${this.progression.weaponLevels[item] + 1}`, 'good'); this.syncInventory(); }
  }

  private gainXp(amount: number) {
    if (this.opts.net) return;
    const ranks = addXp(this.progression, amount);
    if (ranks > 0) { this.audio.play('quest'); this.toast(`Explorer Rank ${this.progression.rank}! +${ranks} ability point${ranks > 1 ? 's' : ''} (open the Suit Bay: G)`, 'good'); }
  }

  /** Handles kills from any source: loot, XP, energy, missions, operations. */
  private onKill(kind: string, drop: { item: string; count: number } | null) {
    this.combat.energy = Math.min(SUITS[this.combat.suit].energy, this.combat.energy + 5);
    this.gainXp(XP_REWARDS[kind] ?? 5);
    const rare = rareDrop(kind, Math.random());
    if (rare) this.inventory.add(rare.item, rare.count);
    if (drop) this.gainLoot(drop.item, drop.count, kind);
    else { this.kills[kind] = (this.kills[kind] ?? 0) + 1; this.event('kill', kind); }
    if (rare) this.toast(`Rare drop: ${rare.count}× ${itemDef(rare.item)?.name}`, 'good');
    this.opsKill?.(kind);
  }

  /** Operations hook (set by the operations controller). */
  opsKill?: (kind: string) => void;
  opsObjectiveHit?: (damage: number) => void;

  useAbility(slot: 0 | 1 | 2) {
    if (this.hud.dead || this.paused || this.piloting) return;
    const r = castAbility(this.combat, slot, this.progression.abilityRanks);
    if (!r.ok) { if (r.reason !== 'cooldown') this.toast(r.reason, 'warn'); return; }
    const feet = new THREE.Vector3(this.body.x, this.body.y, this.body.z);
    const { dir } = this.cameraRay();
    const color = suitLook(this.progression).accent;
    const net = this.opts.net;
    switch (r.ability) {
      case 'dash': {
        // Dash along the movement input, or the look direction if standing still. Works in mid-air (air dash).
        const k = this.input.keys;
        const mx = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + this.input.joy.x;
        const mz = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + this.input.joy.y;
        let dx = -Math.sin(this.yaw) * mz + Math.cos(this.yaw) * mx, dz = -Math.cos(this.yaw) * mz - Math.sin(this.yaw) * mx;
        if (Math.hypot(dx, dz) < 0.1) { dx = dir.x; dz = dir.z; }
        const l = Math.hypot(dx, dz) || 1;
        this.body.vx = (dx / l) * r.power; this.body.vz = (dz / l) * r.power;
        if (!this.body.onGround) this.body.vy = Math.max(this.body.vy, 2);
        this.vfx.streak(feet.clone().add(new THREE.Vector3(0, 1, 0)), feet.clone().add(new THREE.Vector3((dx / l) * 4, 1, (dz / l) * 4)), color, 0.3, 0.5);
        break;
      }
      case 'veil': this.vfx.burst(feet.x, feet.y + 1, feet.z, 2, 0x9a7cff); this.toast('Veiled — enemies cannot see you'); break;
      case 'barrier': this.vfx.bubble(() => new THREE.Vector3(this.body.x, this.body.y, this.body.z), color, () => this.combat.overshield > 0.5); break;
      case 'slam':
        if (!this.body.onGround) { this.pendingSlam = true; this.body.vy = -28; }
        else this.slamImpact(r.power, r.extent);
        break;
      case 'blink': {
        const eye = new THREE.Vector3(this.body.x, this.body.y + PLAYER.eyeHeight, this.body.z);
        const t = blinkTarget(eye, dir, r.extent, (x, y, z) => this.world.solidAt(x, y, z));
        if (!t) { this.combat.energy += ABILITIES.blink.cost[r.rank - 1]; this.combat.cooldowns.blink = 0; this.toast('No room to blink there', 'warn'); return; }
        this.vfx.streak(eye, new THREE.Vector3(t.x, t.y + 1, t.z), color, 0.35, 0.35);
        this.vfx.burst(t.x, t.y + 1, t.z, 1.5, color);
        this.body.x = t.x; this.body.y = t.y; this.body.z = t.z;
        this.body.vx *= 0.3; this.body.vy = Math.max(0, this.body.vy); this.body.vz *= 0.3;
        break;
      }
      case 'pulse': {
        this.vfx.ring(feet.x, feet.y, feet.z, r.extent, color);
        this.vfx.burst(feet.x, feet.y + 1, feet.z, r.extent * 0.6, color);
        this.shake = 0.25;
        if (!net) this.areaDamage(feet.x, feet.y + 1, feet.z, r.extent, r.power, 10);
        break;
      }
      case 'restore': {
        this.vfx.ring(feet.x, feet.y, feet.z, r.extent, 0x40e0a0, 0.7);
        this.vfx.burst(feet.x, feet.y + 1, feet.z, 1.8, 0x40e0a0, 0.6);
        if (!net) { this.vitals.health = Math.min(20, this.vitals.health + r.power); this.combat.shield = SUITS[this.combat.suit].shield; }
        break;
      }
    }
    this.audio.play(r.ability === 'dash' || r.ability === 'blink' ? 'engine' : 'shoot');
    if (net) net.client.send({ t: 'ability', ability: r.ability, rank: r.rank, pos: { x: this.body.x, y: this.body.y, z: this.body.z }, dir: { x: dir.x, y: dir.y, z: dir.z } });
    this.emit();
  }

  private slamImpact(power: number, radius: number) {
    const color = suitLook(this.progression).accent;
    this.vfx.ring(this.body.x, this.body.y, this.body.z, radius, color, 0.5);
    this.particles.burst(this.body.x - 0.5, this.body.y - 1, this.body.z - 0.5, 0x9a8a70, 18);
    this.shake = 0.35;
    this.audio.play('break');
    if (!this.opts.net) this.areaDamage(this.body.x, this.body.y + 0.5, this.body.z, radius, power, 12);
  }

  private areaDamage(x: number, y: number, z: number, r: number, dmg: number, knock: number) {
    if (!this.creatureSim) return;
    const mult = damageMultiplier(this.combat, false);
    for (const k of this.creatureSim.damageRadius(x, y, z, r, dmg * mult, knock)) this.onKill(k.kind, k.drop);
  }

  /** Parkour + suit movement modifiers; returns true when it handled gravity itself. */
  private parkourStep(dt: number, moving: boolean, mz: number, mx: number, sprinting: boolean, jumpPressed: boolean, jumpHeld: boolean): boolean {
    const b = this.body, pk = this.parkour, suit = SUITS[this.combat.suit];
    const solid = (x: number, y: number, z: number) => this.world.solidAt(x, y, z);
    void mx; void moving;
    if (b.onGround) {
      pk.airJumpsUsed = 0; pk.airDashUsed = false; pk.wallRunT = 0; pk.climbT = 0; pk.wallSide = 0;
      if (this.pendingSlam) { this.pendingSlam = false; const rk = this.progression.abilityRanks.slam ?? 1; this.slamImpact(ABILITIES.slam.power[rk - 1] * 1.4, ABILITIES.slam.extent[rk - 1] + 1); }
    }
    // Slide: sprint + crouch on the ground.
    if (this.input.take('slide') && b.onGround && Math.hypot(b.vx, b.vz) > 3.5) {
      pk.slideT = 0.8;
      const l = Math.hypot(b.vx, b.vz) || 1;
      b.vx = (b.vx / l) * 10.5; b.vz = (b.vz / l) * 10.5;
      this.audio.play('step');
    }
    if (pk.slideT > 0) {
      pk.slideT -= dt;
      const keep = Math.exp(-1.6 * dt);
      b.vx *= keep; b.vz *= keep;
      if (jumpPressed && b.onGround) { pk.slideT = 0; b.vy = PLAYER.jumpVelocity * 1.05; b.vx *= 1.15; b.vz *= 1.15; } // slide-jump keeps momentum
      b.vy -= PLAYER.gravity * this.gravityScale * dt;
      return true;
    }
    if (b.onGround) return false;
    // Wall run: airborne, pushing forward fast along a wall.
    const side = sideWall(b, this.yaw, solid);
    const hs = Math.hypot(b.vx, b.vz);
    if (side !== 0 && mz > 0.5 && (sprinting || hs > 4.5) && pk.wallRunT < 1.4 && b.vy < 5) {
      if (pk.wallSide !== side) { pk.wallSide = side; b.vy = Math.max(b.vy, 1.2); }
      pk.wallRunT += dt;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      b.vx += (fx * 8 * suit.speed - b.vx) * Math.min(1, dt * 6);
      b.vz += (fz * 8 * suit.speed - b.vz) * Math.min(1, dt * 6);
      b.vy -= PLAYER.gravity * 0.12 * dt;
      if (jumpPressed) {
        // Kick off the wall: up and away; refreshes air jumps so walls can be chained.
        const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
        b.vy = PLAYER.jumpVelocity;
        b.vx -= rx * side * 6; b.vz -= rz * side * 6;
        pk.wallRunT = 0; pk.wallSide = 0; pk.airJumpsUsed = 0;
        this.audio.play('step');
      }
      return true;
    }
    pk.wallSide = 0;
    // Climb / mantle: jump held against a wall.
    if (jumpHeld && mz > 0.3 && wallAhead(b, this.yaw, solid)) {
      const top = mantleTarget(b, this.yaw, solid);
      if (top !== null && b.y < top) {
        b.vy = Math.max(b.vy, Math.sqrt(2 * PLAYER.gravity * this.gravityScale * (top - b.y + 0.35)));
        b.vx += -Math.sin(this.yaw) * 1.5; b.vz += -Math.cos(this.yaw) * 1.5;
        return false;
      }
      if (pk.climbT < 0.9) { pk.climbT += dt; b.vy = 5; return true; }
    }
    // Double / triple jump.
    if (jumpPressed && this.coyote <= 0 && pk.airJumpsUsed < suit.airJumps) {
      pk.airJumpsUsed++;
      b.vy = PLAYER.jumpVelocity * 0.95;
      this.vfx.ring(b.x, b.y - 0.1, b.z, 1.4, suitLook(this.progression).accent, 0.3);
      this.audio.play('step');
      return false;
    }
    if (this.pendingSlam) { b.vy = Math.min(b.vy, -28); return true; }
    return false;
  }

  // ───────────────────────── operations ─────────────────────────

  startOperation(type: OpType, difficulty: 1 | 2 | 3) {
    if (this.opts.net) { this.opts.net.client.send({ t: 'op_start', type, difficulty }); return; }
    if (this.op && this.op.status !== 'success' && this.op.status !== 'failed') { this.toast('Finish or abandon your current operation first', 'warn'); return; }
    if (this.isStation) { this.toast('Operations take place on planets', 'warn'); return; }
    this.clearOperation();
    this.op = planOperation(type, difficulty, { x: this.body.x, y: this.body.y, z: this.body.z }, Math.random);
    this.audio.play('quest');
    this.toast(`Operation started: ${OP_INFO[type].name} — follow the marker`, 'good');
    this.emit();
  }

  abandonOperation() {
    if (this.opts.net) { this.opts.net.client.send({ t: 'op_abandon' }); return; }
    if (!this.op) return;
    this.toast('Operation abandoned', 'warn');
    this.clearOperation();
    this.emit();
  }

  private clearOperation() {
    if (this.creatureSim) {
      // Bosses leave with the operation; other leftovers become normal enemies.
      for (let i = this.creatureSim.list.length - 1; i >= 0; i--) if (this.creatureSim.list[i].ops && this.creatureSim.list[i].kind === 'warden') this.creatureSim.list.splice(i, 1);
      for (const c of this.creatureSim.list) c.ops = false;
      this.creatureSim.objective = null;
      this.creatureSim.natural = true;
    }
    if (this.opCaptive) { this.scene.remove(this.opCaptive.avatar.root); this.opCaptive.avatar.dispose(); this.opCaptive = null; }
    this.op = null;
    this.opBuilt.clear();
    this.opPrevAlive = 0;
  }

  private areaLoaded(x: number, z: number, r: number) {
    for (let dz = -r; dz <= r; dz += 8) for (let dx = -r; dx <= r; dx += 8) if (!this.world.getChunk(Math.floor((x + dx) / 16), Math.floor((z + dz) / 16))) return false;
    return true;
  }

  private spawnOps(kinds: CreatureKind[], at: { x: number; z: number }, spread: number) {
    if (!this.creatureSim) return;
    const live = this.creatureSim.list.filter((c) => c.ops).length;
    for (const kind of kinds.slice(0, Math.max(0, 14 - live))) {
      const a = Math.random() * Math.PI * 2, r = spread * (0.5 + Math.random() * 0.5);
      const x = Math.floor(at.x + Math.cos(a) * r), z = Math.floor(at.z + Math.sin(a) * r);
      const y = this.world.surfaceY(x, z);
      if (y < 0) continue;
      const c = this.creatureSim.spawnAt(kind, x + 0.5, y + (kind === 'drone' ? 4 : 0.05), z + 0.5);
      c.ops = true;
      c.ai = 'chase'; c.target = 'me'; c.lastSeen = { x: this.body.x, z: this.body.z };
      if (kind === 'warden' && this.op) { c.health *= 0.7 + 0.3 * this.op.difficulty; c.introT = 3.2; this.bossMax = c.health; }
      this.opPrevAlive++;
    }
  }

  private tickOps(dt: number) {
    const s = this.op;
    if (!s || !this.creatureSim) return;
    const me = { x: this.body.x, y: this.body.y, z: this.body.z };
    if (s.status === 'success' || s.status === 'failed') {
      this.opEndT -= dt;
      if (this.opEndT <= 0) { this.clearOperation(); this.emit(); }
      return;
    }
    // Build the site once its chunks are loaded and the player is close.
    if (s.status === 'travel' && s.type !== 'exploration' && Math.hypot(me.x - s.site.x, me.z - s.site.z) < 60 && this.areaLoaded(s.site.x, s.site.z, s.type === 'assault' && s.difficulty === 3 ? 24 : 12)) {
      const g = garrison(s, Math.random);
      if (s.type === 'assault') {
        if (s.difficulty === 3) { const c = buildCitadel(this.world, s.site.x, s.site.z); s.site.y = c.center.y; s.cores = c.cores.map((p) => ({ ...p, done: false })); this.spawnOps(g, s.site, 14); }
        else { const f = buildFortress(this.world, s.site.x, s.site.z); s.site.y = f.center.y; this.spawnOps(g, s.site, 6); }
      }
      if (s.type === 'rescue') {
        const lab = buildResearchComplex(this.world, s.site.x, s.site.z);
        s.site.y = lab.captive.y;
        const avatar = new Avatar(0xf0f0f0, 0x40e0a0, { helmet: 1, suit: 'aegis' });
        avatar.root.add(makeNameTag('Dr. Imra Sol'));
        avatar.root.position.set(lab.captive.x, lab.captive.y, lab.captive.z);
        this.scene.add(avatar.root);
        this.opCaptive = { avatar, body: { ...lab.captive, vx: 0, vy: 0, vz: 0, onGround: false } };
        this.spawnOps(g, s.site, 9);
      }
      if (s.type === 'defence') { const r = buildReactor(this.world, s.site.x, s.site.z); s.site.y = r.y; this.creatureSim.objective = r; this.creatureSim.natural = false; }
      if (s.type === 'survival') { s.site.y = buildArena(this.world, s.site.x, s.site.z).y; this.creatureSim.natural = false; }
      if (s.type === 'boss') { const a = buildArena(this.world, s.site.x, s.site.z); s.site.y = a.y; this.spawnOps(g, s.site, 3); }
      activateOperation(s);
      this.opPrevAlive = this.creatureSim.list.filter((c) => c.ops).length;
      s.alive = this.opPrevAlive;
      this.toast(`${OP_INFO[s.type].name}: ${opObjective(s).text}`, 'warn');
    }
    // Exploration beacons are built lazily as their chunks stream in.
    if (s.type === 'exploration') for (const b of s.beacons) {
      const key = `${b.x},${b.z}`;
      if (!this.opBuilt.has(key) && this.areaLoaded(b.x, b.z, 2)) { const p = buildBeacon(this.world, b.x, b.z); b.y = p.y; this.opBuilt.add(key); }
    }
    // Count kills of operation enemies.
    const alive = this.creatureSim.list.filter((c) => c.ops).length;
    if (alive < this.opPrevAlive) s.killed += this.opPrevAlive - alive;
    if (s.type === 'boss' && s.status === 'active' && !this.creatureSim.list.some((c) => c.kind === 'warden' && c.ops)) s.bossDown = true;
    this.opPrevAlive = alive;
    s.alive = alive;
    // Rescue: free the captive, then they follow you.
    if (this.opCaptive) {
      const cb = this.opCaptive.body;
      if (s.status === 'extract' && !this.hud.dead) {
        const dx = me.x - cb.x, dz = me.z - cb.z, d = Math.hypot(dx, dz);
        if (d > 24) { cb.x = me.x - 1.5; cb.z = me.z - 1.5; cb.y = me.y; }
        const sp = d > 2.5 ? Math.min(6.5, d * 1.5) : 0;
        cb.vx = (dx / (d || 1)) * sp; cb.vz = (dz / (d || 1)) * sp;
        cb.vy -= PLAYER.gravity * dt;
        const was = { x: cb.x, z: cb.z };
        moveBody(cb, dt, (x, y, z) => this.world.solidAt(x, y, z), { stepUp: true });
        if (sp > 0 && cb.onGround && Math.hypot(cb.x - was.x, cb.z - was.z) < sp * dt * 0.3) cb.vy = 8;
        this.opCaptive.avatar.root.position.set(cb.x, cb.y, cb.z);
        this.opCaptive.avatar.root.rotation.y = Math.atan2(-dx, -dz);
        this.opCaptive.avatar.animate(dt, sp, 0, false);
      } else this.opCaptive.avatar.animate(dt, 0, 0, false);
    }
    const out = tickOperation(s, dt, { player: me, alive: !this.hud.dead, coreDestroyed: (c) => this.world.getBlock(c.x, c.y, c.z) !== Block.PowerCore }, Math.random);
    const status = (): OpState['status'] => s.status;
    if (out.spawnWave) {
      const a = Math.random() * Math.PI * 2;
      const from = s.type === 'rescue' ? { x: me.x + Math.cos(a) * 20, z: me.z + Math.sin(a) * 20 } : { x: s.site.x + Math.cos(a) * 16, z: s.site.z + Math.sin(a) * 16 };
      this.spawnOps(out.spawnWave, from, 6);
      this.audio.play('hurt');
    }
    if (out.message) this.toast(out.message, status() === 'failed' ? 'warn' : 'good');
    if (status() === 'success') {
      const r = opReward(s.type, s.difficulty, Math.random());
      this.missions.credits += r.credits;
      for (const it of r.items) this.inventory.add(it.item, it.count);
      this.gainXp(r.xp);
      this.audio.play('quest');
      this.toast(`Reward: ${r.credits}◈ · ${r.xp} XP · ${r.items.map((i) => `${i.count}× ${itemDef(i.item)?.name}`).join(', ')}`, 'good');
      this.syncInventory();
      this.opEndT = 5;
    }
    if (status() === 'failed') this.opEndT = 5;
  }

  /** Called from interaction: free the rescue captive when the player uses them. */
  private captiveRay(origin: THREE.Vector3, dir: THREE.Vector3): boolean {
    if (this.opts.net) {
      const c = this.mpOp?.captive;
      if (!c || this.mpOp!.captiveFreed) return false;
      const box = new THREE.Box3(new THREE.Vector3(c.x - 0.5, c.y, c.z - 0.5), new THREE.Vector3(c.x + 0.5, c.y + 1.9, c.z + 0.5));
      const hit = new THREE.Ray(origin, dir).intersectBox(box, new THREE.Vector3());
      return !!hit && hit.distanceTo(origin) < 4.5;
    }
    if (!this.opCaptive || !this.op || this.op.captiveFreed) return false;
    const b = this.opCaptive.body;
    const box = new THREE.Box3(new THREE.Vector3(b.x - 0.5, b.y, b.z - 0.5), new THREE.Vector3(b.x + 0.5, b.y + 1.9, b.z + 0.5));
    const hit = new THREE.Ray(origin, dir).intersectBox(box, new THREE.Vector3());
    return !!hit && hit.distanceTo(origin) < 4.5;
  }

  private opHud(): Hud['op'] {
    let info: (typeof OP_INFO)[OpType], text: string, status: string, waypoint: { x: number; y: number; z: number } | null;
    let owner: string | undefined;
    if (this.opts.net) {
      const m = this.mpOp;
      if (!m || !OP_INFO[m.type as OpType]) return null;
      info = OP_INFO[m.type as OpType]; text = m.text; status = m.status; waypoint = m.waypoint; owner = m.owner;
    } else {
      const s = this.op;
      if (!s) return null;
      info = OP_INFO[s.type];
      const obj = opObjective(s);
      text = s.status === 'success' ? 'Operation complete!' : s.status === 'failed' ? `Failed: ${s.failReason}` : obj.text;
      status = s.status; waypoint = obj.waypoint;
    }
    const obj = { waypoint };
    let marker: { x: number; y: number; edge: boolean } | null = null;
    let distance: number | null = null;
    if (obj.waypoint && status !== 'success' && status !== 'failed') {
      const w = obj.waypoint;
      const wy = w.y > 0 ? w.y + 2.5 : this.body.y + 2;
      distance = Math.round(Math.hypot(w.x - this.body.x, w.z - this.body.z));
      const v = new THREE.Vector3(w.x, wy, w.z).project(this.camera);
      const behind = v.z > 1;
      let x = behind ? -v.x : v.x, y = behind ? -v.y : v.y;
      const edge = behind || Math.abs(x) > 0.92 || Math.abs(y) > 0.85;
      if (edge) { const m = Math.max(Math.abs(x) / 0.92, Math.abs(y) / 0.85, 1); x /= m; y /= m; if (behind) y = -0.85; }
      marker = { x: (x + 1) / 2, y: (1 - y) / 2, edge };
    }
    return { name: info.name + (owner ? ` · squad (launched by ${owner})` : ''), icon: info.icon, text, status, distance, marker };
  }

  private mpCaptive: Avatar | null = null;
  private updateMpCaptive(dt: number) {
    const c = this.opts.net ? this.mpOp?.captive : null;
    if (!c) { if (this.mpCaptive) { this.scene.remove(this.mpCaptive.root); this.mpCaptive.dispose(); this.mpCaptive = null; } return; }
    if (!this.mpCaptive) {
      this.mpCaptive = new Avatar(0xf0f0f0, 0x40e0a0, { helmet: 1, suit: 'aegis' });
      this.mpCaptive.root.add(makeNameTag('Dr. Imra Sol'));
      this.mpCaptive.root.position.set(c.x, c.y, c.z);
      this.scene.add(this.mpCaptive.root);
    }
    const r = this.mpCaptive.root, before = r.position.clone();
    r.position.lerp(new THREE.Vector3(c.x, c.y, c.z), Math.min(1, dt * 6));
    this.mpCaptive.animate(dt, before.distanceTo(r.position) / Math.max(dt, 1e-3), 0, false);
  }

  private bossHud(): Hud['boss'] {
    if (this.opts.net) {
      const hp = this.mpOp?.bossHp;
      return hp ? { name: 'Crystal Warden', hp: hp[0], max: Math.max(1, hp[1]) } : null;
    }
    const b = this.creatureSim?.list.find((c) => c.kind === 'warden' && Math.hypot(c.body.x - this.body.x, c.body.z - this.body.z) < 60);
    if (!b) return null;
    return { name: 'Crystal Warden', hp: Math.max(0, Math.round(b.health)), max: Math.max(1, Math.round(this.bossMax || b.health)) };
  }

  /** Watch for newly appeared bosses and play their intro once. */
  private checkBossIntro() {
    const bosses = this.creatures.states.filter((s) => s.kind === 'warden');
    for (const b of bosses) {
      if (this.bossSeen.has(b.id)) continue;
      this.bossSeen.add(b.id);
      const d = Math.hypot(b.x - this.body.x, b.z - this.body.z);
      if (d > 70) continue;
      this.cinematic = {
        t: 0, dur: 3.2, title: 'CRYSTAL WARDEN', subtitle: 'Guardian of the Ember Vault',
        target: () => { const s = this.creatures.states.find((x) => x.id === b.id); return s ? new THREE.Vector3(s.x, s.y, s.z) : null; },
      };
      this.audio.play('boss');
      this.input.reset();
      this.emit();
    }
  }

  skipCinematic() {
    if (this.cinematic) { this.cinematic.t = this.cinematic.dur; }
  }

  private updateCreatures(dt: number) {
    if (this.cinematic && this.creatureSim) { this.creatures.update(dt, true, this.camera.position); return; } // the world holds its breath
    if (this.creatureSim) {
      const attacks = this.creatureSim.update(dt, [{ id: 'me', x: this.body.x, y: this.body.y, z: this.body.z, alive: !this.hud.dead && !this.paused, hidden: this.combat.veilT > 0 }], this.sky.isNight, this.mode === 'creative');
      for (const a of attacks) {
        this.hurt(a.damage);
        if (a.knockback && this.combat.suit !== 'bulwark' && this.combat.dashT <= 0) { this.body.vx += a.knockback.x; this.body.vy = Math.max(this.body.vy, a.knockback.y); this.body.vz += a.knockback.z; }
      }
      for (const e of this.creatureSim.events) {
        if (e.type === 'shockwave') { this.vfx.ring(e.x, e.y, e.z, e.r, 0x58e0ff, 0.6); this.shake = 0.3; }
        if (e.type === 'phase') this.toast('The Warden calls in drone reinforcements!', 'warn');
        if (e.type === 'objective_hit' && this.op) { opReactorHit(this.op, e.damage); this.audio.play('hit'); }
        if (e.type === 'zap') {
          const f = new THREE.Vector3(e.x, e.y, e.z), d = new THREE.Vector3(e.tx - e.x, e.ty - e.y, e.tz - e.z);
          this.addTracer(f, d.clone().normalize(), d.length(), e.color);
          this.audio.play('zap');
        }
        if (e.type === 'heal' && this.mode === 'survival' && this.vitals.health < 20 && !this.hud.dead) {
          this.vitals.health = Math.min(20, this.vitals.health + e.amount);
          this.vfx.burst(e.x, e.y, e.z, 0.7, 0x7cf0a0, 0.3);
        }
        if (e.type === 'companion_kill') this.onKill(e.kind, e.drop);
        if (e.type === 'death') this.creatureDeathFx(e.id, e.kind, e.x, e.y, e.z);
        if (e.type === 'block') { this.vfx.burst(e.x, e.y, e.z, 0.5, 0xffd080, 0.15); this.audio.play('hit'); }
        if (e.type === 'repair') this.vfx.burst(e.x, e.y, e.z, 0.6, 0x9aff6a, 0.25);
        if (e.type === 'scout' && e.owner === 'me') {
          const d = Math.round(Math.hypot(e.x - this.body.x, e.z - this.body.z));
          this.toast(`Rollo: beep! ${CREATURE_LABEL[e.kind] ?? e.kind} spotted ${d} blocks away`, 'warn');
          this.audio.creature('rollo', 'alert', 4);
        }
        if (e.type === 'harvest' && e.owner === 'me' && droidHarvest(this.world, e.x, e.y, e.z, this.inventory)) {
          if (this.world.getBlock(e.x, e.y, e.z) === Block.WheatSprout) this.crops[`${e.x},${e.y},${e.z}`] = this.playTime;
          this.particles.burst(e.x, e.y, e.z, 0xd8c050, 6);
          this.syncInventory();
        }
      }
      this.creatureSim.clearEvents();
      this.vfx.syncBolts(this.creatureSim.projectiles);
      this.creatures.set(this.creatureSim.list.map((c) => ({
        id: c.id, kind: c.kind, x: c.body.x, y: c.body.y, z: c.body.z, yaw: c.yaw, hurt: c.hurtT > 0,
        flags: creatureFlags(c), hp: Math.max(0, (c.health / CREATURE_SPEC[c.kind].health) * 100), variant: c.variant,
      })));
      this.creatures.update(dt, true, this.camera.position);
    } else this.creatures.update(dt, false, this.camera.position);
  }

  private addTracer(origin: THREE.Vector3, dir: THREE.Vector3, dist: number, color = 0xff9a5a, thick = 1) {
    if (this.fx.level !== 'off') {
      // Shader pack: glowing bolt that travels to the target, then sparks where it lands.
      this.vfx.beam(origin.clone().addScaledVector(dir, 0.6), dir, Math.max(0, dist - 0.6), color, 160, thick);
      const end = origin.clone().addScaledVector(dir, dist);
      this.vfx.impact(end.x, end.y, end.z, color, dist > 1.5, thick > 1 ? 12 : 7);
      return;
    }
    const g = new THREE.BufferGeometry().setFromPoints([origin.clone().addScaledVector(dir, 0.6), origin.clone().addScaledVector(dir, dist)]);
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 }));
    this.vfx.burst(origin.x + dir.x * dist, origin.y + dir.y * dist, origin.z + dir.z * dist, 0.5, color, 0.15);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.18 });
  }

  private updateTracers(dt: number) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      (t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.life / 0.18);
      if (t.life <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }
  }

  /** Make sure the player is not embedded in blocks (stale save, spawn next to a tree, edits by others). */
  private settleBody() {
    const clear = (x: number, y: number, z: number) =>
      !this.world.solidAt(x, y, z) && !this.world.solidAt(x, y + 1, z);
    const bx = Math.floor(this.body.x), by = Math.floor(this.body.y), bz = Math.floor(this.body.z);
    if (clear(bx, by, bz)) return;
    for (let r = 0; r <= 4; r++)
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          const sy = this.world.surfaceY(bx + dx, bz + dz);
          if (sy > 0 && clear(bx + dx, sy, bz + dz)) {
            this.body.x = bx + dx + 0.5; this.body.y = sy; this.body.z = bz + dz + 0.5;
            return;
          }
        }
  }

  private updateLook() {
    const [dx, dy] = this.input.consumeLook();
    this.yaw -= dx * 0.0025;
    this.pitch -= dy * 0.0025 * (this.opts.settings.invertY ? -1 : 1);
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch));
    if (this.input.wheel) {
      this.selectSlot(this.inventory.selected + this.input.wheel);
      this.input.wheel = 0;
    }
  }

  private inWater(yOffset = 0.4): boolean {
    const b = this.world.getBlock(Math.floor(this.body.x), Math.floor(this.body.y + yOffset), Math.floor(this.body.z));
    return b === Block.Water || b === Block.Lava; // lava is a (thick, painful) liquid too
  }

  private lavaT = 0;

  private updateMovement(dt: number) {
    if (this.piloting && this.ship) { this.updateShip(dt); return; }
    const k = this.input.keys;
    const active = !this.uiOpen;
    let mx = active ? (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + this.input.joy.x : 0;
    let mz = active ? (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + this.input.joy.y : 0;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
    const wishX = fwdX * mz + rightX * mx;
    const wishZ = fwdZ * mz + rightZ * mx;
    const moving = Math.hypot(wishX, wishZ) > 0.05;
    const wantSprint = active && (k.has('ShiftLeft') || k.has('ShiftRight') || this.input.sprintToggle || Math.hypot(this.input.joy.x, this.input.joy.y) > 0.98);
    const sprinting = wantSprint && moving && mz > 0.3 && (this.mode === 'creative' || this.vitals.stamina > 1);
    const water = this.inWater();
    if (water !== this.wasInWater && water) {
      this.audio.play('splash');
      // Splash: spray and a ripple ring at the surface, bigger when falling fast.
      const hard = Math.min(1, Math.abs(this.body.vy) / 12);
      const sy = Math.floor(this.body.y + 0.4) + 0.95;
      this.particles.burst(Math.floor(this.body.x), Math.floor(sy), Math.floor(this.body.z), 0xbfe4ff, 6 + Math.round(hard * 14));
      this.vfx.ring(this.body.x, sy, this.body.z, 0.8 + hard * 1.6, 0xd8f0ff, 0.6);
    }
    this.wasInWater = water;

    let speed: number = this.flying ? PLAYER.flySpeed : sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    if (!this.flying) speed *= SUITS[this.combat.suit].speed;
    if (water && !this.flying) speed *= 0.5;
    const dashing = this.combat.dashT > 0 || this.parkour.slideT > 0;
    const accel = dashing ? 0 : this.flying ? 10 : this.body.onGround ? 14 : water ? 4 : 3;
    const f = Math.min(1, dt * accel);
    this.body.vx += (wishX * speed - this.body.vx) * f;
    this.body.vz += (wishZ * speed - this.body.vz) * f;

    const jumpPressed = this.input.take('jump');
    if (jumpPressed) this.jumpBuffer = 0.15;
    this.jumpBuffer -= dt;
    this.coyote = this.body.onGround ? 0.1 : this.coyote - dt;
    if (jumpPressed && this.mode === 'creative') {
      const now = performance.now();
      if (now - this.lastJumpPress < 300) { this.flying = !this.flying; this.toast(this.flying ? 'Flight on' : 'Flight off'); }
      this.lastJumpPress = now;
    }
    const jumpHeld = active && (k.has('Space') || this.input.jumpHeld);
    if (this.flying) {
      const up = (jumpHeld ? 1 : 0) - ((k.has('ShiftLeft') && !moving) || k.has('ControlLeft') || this.input.descend ? 1 : 0);
      this.body.vy += (up * PLAYER.flySpeed * 0.8 - this.body.vy) * Math.min(1, dt * 10);
    } else if (water) {
      this.body.vy -= PLAYER.gravity * 0.3 * dt;
      this.body.vy *= 1 - Math.min(1, dt * 2.5);
      if (jumpHeld) this.body.vy = Math.min(this.body.vy + 20 * dt, 3.5);
    } else if (this.parkourStep(dt, moving, mz, mx, sprinting, jumpPressed, jumpHeld)) {
      // parkour handled vertical motion
    } else {
      this.body.vy -= PLAYER.gravity * this.gravityScale * dt;
      // Auto-jump (setting): a real jump when walking into a one-block step, instead of snapping up a block.
      this.autoJumpCd -= dt;
      const autoJump = this.opts.settings.autoJump && moving && this.autoJumpCd <= 0
        && autoJumpWanted(this.body, wishX, wishZ, Math.hypot(this.body.vx, this.body.vz), (x, y, z) => this.world.solidAt(x, y, z));
      if (autoJump) { this.jumpBuffer = 0.05; this.autoJumpCd = 0.3; }
      if ((this.jumpBuffer > 0 || jumpHeld) && this.coyote > 0 && this.body.vy <= 0.5) {
        this.body.vy = PLAYER.jumpVelocity;
        this.jumpBuffer = 0;
        this.coyote = 0;
        if (this.mode === 'survival') this.vitals.hunger = Math.max(0, this.vitals.hunger - 0.03);
      }
    }
    const sliding = this.parkour.slideT > 0;
    const impact = moveBody(this.body, dt, (x, y, z) => this.world.solidAt(x, y, z), { height: sliding ? 0.9 : undefined });
    if (this.flying && this.body.onGround && this.mode === 'creative' && this.body.vy <= 0 && !jumpHeld) this.flying = false;
    if (impact < 0 && this.mode === 'survival' && !water && !this.pendingSlam) {
      // Exosuits absorb more of a fall than bare survival gear.
      const dmg = Math.max(0, fallDamage(impact, this.gravityScale) - 2);
      if (dmg > 0) this.hurt(dmg);
    }
    if (this.body.y < -30) { this.hurt(this.mode === 'survival' ? 4 : 0); this.respawn(); }

    // Footsteps
    const hs = Math.hypot(this.body.vx, this.body.vz);
    if (this.body.onGround && hs > 1) {
      this.stepT += dt * hs;
      if (this.stepT > 2.2) { this.stepT = 0; this.audio.play('step'); }
    }
    this.avatar.animate(dt, hs, this.pitch, this.swingT > 0);
    // Subtle FOV widening while sprinting/flying fast (skipped when the change would be tiny).
    const scope = this.scoped ? itemDef(this.inventory.selectedStack?.item ?? '')?.scope ?? 1 : 1;
    const fovTarget = this.opts.settings.fov / scope + (scope === 1 && (sprinting || (this.flying && hs > 8)) ? 6 : 0);
    if (Math.abs(this.camera.fov - fovTarget) > 0.05) {
      this.camera.fov += (fovTarget - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }
    this.vitalsInput = { sprinting, moving };
  }

  private vitalsInput = { sprinting: false, moving: false };
  private jumpBuffer = 0;
  private hudTarget: string | null = null;
  private coyote = 0;

  private updateVitals(dt: number) {
    if (this.mode !== 'survival' || this.opts.net) return;
    const before = this.vitals.health;
    tickVitals(this.vitals, dt, this.vitalsInput, this.vitalsAcc);
    if (this.vitals.health < before) this.audio.play('hurt');
    // Lava burns: 2 damage every half second while you stand in it.
    const fx = Math.floor(this.body.x), fz = Math.floor(this.body.z);
    if (this.world.getBlock(fx, Math.floor(this.body.y + 0.2), fz) === Block.Lava || this.world.getBlock(fx, Math.floor(this.body.y + 1.2), fz) === Block.Lava) {
      this.lavaT -= dt;
      if (this.lavaT <= 0) { this.lavaT = 0.5; this.hurt(2); this.particles.burst(fx, Math.floor(this.body.y), fz, 0xff7a20, 6); }
    } else this.lavaT = 0;
    if (this.vitals.health <= 0 && !this.hud.dead) this.die();
  }

  private hurt(dmg: number) {
    if (this.mode === 'creative' || dmg <= 0 || this.opts.net) return;
    const hp = absorbDamage(this.combat, dmg);
    this.shake = Math.max(this.shake, 0.12);
    if (hp <= 0) { this.audio.play('hit'); this.refreshHud(); return; }
    this.vitals.health = Math.max(0, this.vitals.health - hp);
    this.audio.play('hurt');
    if (this.vitals.health <= 0) this.die();
    this.refreshHud();
  }

  private die() {
    this.hud.dead = true;
    this.input.reset();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.emit();
  }

  private cameraRay(): { origin: THREE.Vector3; dir: THREE.Vector3; extra: number } {
    const dir = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    if (this.cameraMode === 'third') {
      // Cast from the camera so the highlight matches the crosshair; reach is still measured from the eye.
      const origin = this.camera.position.clone();
      this.camera.getWorldDirection(dir);
      const extra = origin.distanceTo(new THREE.Vector3(this.body.x, this.body.y + PLAYER.eyeHeight, this.body.z));
      return { origin, dir, extra };
    }
    return { origin: new THREE.Vector3(this.body.x, this.body.y + PLAYER.eyeHeight, this.body.z), dir, extra: 0 };
  }

  private updateInteraction(dt: number) {
    if (this.piloting) { this.highlight.visible = false; this.crack.visible = false; this.hudTarget = null; return; }
    const { origin, dir, extra } = this.cameraRay();
    this.target = raycastVoxels(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, PLAYER.reach + extra, (x, y, z) => this.world.getBlock(x, y, z), (id) => id !== Block.Water && id !== Block.Lava);
    if (this.target && extra > 0) {
      const t = this.target;
      const eyeDist = Math.hypot(t.x + 0.5 - this.body.x, t.y + 0.5 - this.body.y - PLAYER.eyeHeight, t.z + 0.5 - this.body.z);
      if (eyeDist > PLAYER.reach + 0.5) this.target = null;
    }
    const creatureHit = this.creatures.raycast(origin, dir, MELEE_RANGE + extra);
    this.swingT -= dt;
    this.useCd -= dt;
    this.attackCd -= dt;

    const attackPressed = this.input.take('attack');
    const heldItem = this.inventory.selectedStack?.item ?? null;
    const shipD = this.shipRay(origin, dir, 7 + extra);
    if (shipD !== null && (!this.target || shipD < this.target.distance + 0.5)) {
      this.hudTarget = 'Starship — use/place to board';
      this.highlight.visible = false;
      if (this.input.take('use')) { this.input.placing = false; this.board(); }
      return;
    }
    if (this.captiveRay(origin, dir)) {
      this.hudTarget = 'Dr. Imra Sol — use/place to free';
      if ((this.input.take('use') || attackPressed) && this.opts.net) { this.opts.net.client.send({ t: 'op_interact' }); return; }
      if (this.input.take('use') || attackPressed) { freeCaptive(this.op!); this.toast('Scientist freed! Escort her to the extraction point', 'good'); this.audio.play('quest'); }
      return;
    }
    const npcD = this.npcRay(origin, dir, 4.5 + extra);
    if (npcD !== null && (!this.target || npcD < this.target.distance)) {
      this.hudTarget = `${Game.NPC_NAME} — use/place to talk`;
      this.highlight.visible = false;
      this.crack.visible = false;
      if (this.input.take('use') || attackPressed) { this.input.placing = false; this.uiAction?.('npc'); }
      return;
    }
    this.hudTarget = null;
    // Companions and taming: looking at a creature with a treat, or at your own pet/droid.
    const seen = creatureHit && (!this.target || creatureHit.distance < this.target.distance) ? this.creatures.states.find((c) => c.id === creatureHit.id) : undefined;
    if (seen && ((seen.flags ?? 0) & 16)) {
      const name = CREATURE_LABEL[seen.kind] ?? seen.kind;
      const sitting = ((seen.flags ?? 0) & 32) !== 0;
      this.hudTarget = `Your ${name} — use/place to ${sitting ? 'follow you' : 'stay here'}`;
      this.highlight.visible = false;
      if (this.input.take('use')) {
        this.input.placing = false;
        this.useCd = 0.3;
        if (this.opts.net) { this.opts.net.client.send({ t: 'companions', cmd: sitting ? 'follow' : 'sit' }); this.toast(sitting ? 'Companions: follow' : 'Companions: stay'); }
        else {
          const c = this.creatureSim?.get(seen.id);
          if (c) { c.sit = !c.sit; this.toast(c.sit ? `${name}: staying here` : `${name}: following you`, 'good'); }
        }
        this.audio.play(DROIDS.has(seen.kind) ? 'droid' : 'tame');
      }
      if (attackPressed) return; // never hit your own companions
      if (!isRanged(heldItem)) return;
    } else if (seen && heldItem && TAME_FOOD[seen.kind]?.includes(heldItem)) {
      this.hudTarget = `Wild ${CREATURE_LABEL[seen.kind] ?? seen.kind} — use/place to feed ${itemDef(heldItem)?.name} (tame it)`;
      if (this.input.take('use')) {
        this.input.placing = false;
        this.useCd = 0.4;
        this.tameCreature(seen.id, heldItem, seen);
        return;
      }
    }
    // Ranged weapon: attack fires instead of mining.
    if (isRanged(heldItem)) {
      this.highlight.visible = false;
      this.crack.visible = false;
      this.breakProgress = 0;
      const sdef = itemDef(heldItem!);
      if (sdef?.scope && this.input.take('use')) { this.input.placing = false; this.scoped = !this.scoped; this.emit(); }
      else if (!sdef?.scope && (this.input.take('use') || (this.input.placing && this.useCd <= 0)) && this.useCd <= 0 && this.inventory.offhand) { this.useCd = 0.25; this.doUse(this.target); }
      if ((attackPressed || this.input.mining) && this.attackCd <= 0) this.fire(heldItem!, origin, dir);
      return;
    }
    // Attack creatures first if they are closer than the targeted block.
    if (creatureHit && (!this.target || creatureHit.distance < this.target.distance)) {
      if ((attackPressed || this.input.mining) && this.attackCd <= 0) {
        this.attackCd = meleeCooldown(heldItem);
        this.startSwing(Math.max(0.22, this.attackCd));
        const st = heldItem ? itemDef(heldItem)?.style : undefined;
        this.audio.play(st === 'saber' || st === 'blade' ? 'saber' : st === 'katana' || st === 'sword' ? 'slash' : 'hit');
        if (st !== undefined && st !== 'sword') this.audio.play('hit');
        if (this.opts.net) {
          this.opts.net.client.send({ t: 'attack', creature: creatureHit.id, item: heldItem, seq: this.opts.net.client.seq++ });
        } else if (this.creatureSim) {
          const c = this.creatureSim.get(creatureHit.id);
          const kind = c?.kind;
          const dmg = meleeDamage(heldItem) * damageMultiplier(this.combat, true) * weaponBonus(this.progression, heldItem);
          const drop = c && this.creatureSim.damage(c, dmg, this.body.x, this.body.z);
          const gl = heldItem ? itemDef(heldItem)?.glow : undefined;
          if (gl && !isRanged(heldItem)) this.vfx.burst(origin.x + dir.x * 2, origin.y + dir.y * 2, origin.z + dir.z * 2, 0.9, gl, 0.18);
          if (c && c.health <= 0) this.onKill(kind!, drop || null);
        }
      }
      this.highlight.visible = false;
      this.crack.visible = false;
      this.breakProgress = 0;
      return;
    }

    const t = this.target;
    this.highlight.visible = !!t;
    if (t) this.highlight.position.set(t.x + 0.5, t.y + 0.5, t.z + 0.5);

    // Mining
    if (t && (this.input.mining || attackPressed)) {
      const key = `${t.x},${t.y},${t.z}`;
      if (key !== this.breakKey) { this.breakKey = key; this.breakProgress = 0; }
      const held = this.inventory.selectedStack?.item;
      const need = breakTime(t.block, held, this.mode);
      this.swingT = 0.2;
      if (this.mode === 'creative') {
        if (this.attackCd <= 0) { this.attackCd = 0.22; this.doBreak(t); }
      } else if (Number.isFinite(need)) {
        this.breakProgress += dt / need;
        if (Math.random() < dt * 8) { this.audio.play('dig'); this.particles.burst(t.x, t.y, t.z, blockDef(t.block).side, 1); }
        if (this.breakProgress >= 1) this.doBreak(t);
      }
    } else {
      this.breakProgress = 0;
      this.breakKey = '';
    }
    this.crack.visible = this.breakProgress > 0 && !!t;
    if (t) {
      this.crack.position.set(t.x + 0.5, t.y + 0.5, t.z + 0.5);
      (this.crack.material as THREE.MeshBasicMaterial).opacity = Math.min(0.6, this.breakProgress * 0.6);
    }

    // Using / placing
    const usePressed = this.input.take('use');
    if ((usePressed || (this.input.placing && this.useCd <= 0)) && this.useCd <= 0) {
      this.useCd = 0.25;
      this.doUse(t);
    }
    if (this.input.take('pick') && t && this.mode === 'creative') {
      const item = itemForBlock(t.block);
      if (item) this.creativeGive(item);
    }
  }

  /** Count of kills by creature kind (missions read this). */
  readonly kills: Record<string, number> = {};
  /** Hook for the mission system: called on gameplay events. */
  onEvent?: (e: { type: 'kill' | 'craft' | 'mine' | 'place' | 'harvest' | 'eat'; id: string; count: number }) => void;

  private gainLoot(item: string, count: number, kind: string) {
    this.inventory.add(item, count);
    this.kills[kind] = (this.kills[kind] ?? 0) + 1;
    this.onEvent?.({ type: 'kill', id: kind, count: 1 });
    this.event('kill', kind);
    this.toast(`Defeated ${kind} · +${count} ${itemDef(item)?.name}`, 'good');
    this.syncInventory();
  }

  private fire(item: string, origin: THREE.Vector3, dir: THREE.Vector3) {
    const def = itemDef(item)!;
    this.attackCd = def.cooldown ?? 0.35;
    this.startSwing(Math.min(0.5, Math.max(0.15, this.attackCd * 0.8)));
    if (this.mode === 'survival' && def.ammo && this.inventory.count(def.ammo) < 1) {
      const ammoName = itemDef(def.ammo)?.name ?? 'ammo';
      this.toast(def.ammo === 'energy_cell' ? `Out of ${ammoName}s — craft more at a Fabricator` : `Out of ${ammoName}s — craft more at a Crafting Table`, 'warn');
      this.attackCd = 0.8;
      return;
    }
    this.audio.play(this.shotSound(item));
    // Gunfire carries: hostiles come to investigate, animals bolt (bows and kunai are quiet).
    this.creatureSim?.noise(this.body.x, this.body.y, this.body.z, def.style === 'bow' || def.style === 'kunai' ? 8 : 22);
    if (def.style === 'sniper') this.shake = Math.max(this.shake, 0.12);
    if (this.opts.net) {
      this.opts.net.client.send({ t: 'shoot', dir: { x: dir.x, y: dir.y, z: dir.z }, item, seq: this.opts.net.client.seq++ });
      return; // the server's 'shot' messages draw the shots for everyone
    }
    if (this.mode === 'survival' && def.ammo && (item !== 'arc_rifle' || ++this.arcShots % 4 === 0)) { this.inventory.remove(def.ammo, 1); this.syncInventory(); }
    const eye = new THREE.Vector3(this.body.x, this.body.y + PLAYER.eyeHeight, this.body.z);
    const range = def.range ?? 24;
    for (const pd of pelletDirs(dir, def.pellets ?? 1)) {
      const d = new THREE.Vector3(pd.x, pd.y, pd.z);
      const wall = raycastVoxels(eye.x, eye.y, eye.z, d.x, d.y, d.z, range, (x, y, z) => this.world.getBlock(x, y, z), (id) => id !== Block.Water);
      const maxD = wall ? wall.distance : range;
      const hit = this.creatureSim?.raycast(eye.x, eye.y, eye.z, d.x, d.y, d.z, maxD) ?? null;
      this.shotVisual(eye, d, hit ? hit.distance : maxD, item);
      if (hit && this.creatureSim && hit.creature.health > 0) {
        const kind = hit.creature.kind;
        const dmg = (def.damage ?? 6) * damageMultiplier(this.combat, false) * weaponBonus(this.progression, item);
        const drop = this.creatureSim.damage(hit.creature, dmg, this.body.x, this.body.z);
        this.audio.play('hit');
        if (hit.creature.health <= 0) this.onKill(kind, drop);
      } else if (wall) this.particles.burst(wall.x, wall.y, wall.z, def.glow ?? 0xffb070, 5);
    }
    void origin;
  }

  private shotSound(item: string): Sfx {
    const st = itemDef(item)?.style;
    return st === 'bow' ? 'bow' : st === 'kunai' ? 'throw' : st === 'sniper' ? 'snipe' : st === 'scatter' ? 'scatter' : 'shoot';
  }

  /** Tracer bolt for energy guns; a flying arrow/kunai for thrown and bow weapons. */
  private shotVisual(from: THREE.Vector3, dir: THREE.Vector3, dist: number, item: string) {
    const def = itemDef(item);
    if (def?.projectile) {
      const mesh = extrudedItem(def.style === 'bow' ? 'arrow' : 'kunai', 0.5);
      // Sprites point up-right (45°): turn so the tip leads along the flight direction.
      const holder = new THREE.Group();
      mesh.rotation.set(0, Math.PI / 2, 0);
      mesh.rotateX(-Math.PI / 4);
      holder.add(mesh);
      holder.position.copy(from);
      holder.lookAt(from.clone().add(dir));
      this.scene.add(holder);
      this.missiles.push({ mesh: holder, from: from.clone(), dir: dir.clone(), dist, t: 0, speed: def.style === 'bow' ? 45 : 32 });
      return;
    }
    const color = def?.glow ?? 0xff9a5a;
    const sniper = def?.style === 'sniper';
    this.addTracer(from, dir, dist, color, sniper ? 2 : 1);
    if (sniper && this.fx.level === 'off') this.addTracer(from.clone().add(new THREE.Vector3(0, 0.01, 0)), dir, dist, 0xffffff);
    // Muzzle light: the shot briefly lights up the surroundings (reuses the held-light uniform, so no new lights).
    this.muzzle = { t: 0.07, color };
  }

  private updateMissiles(dt: number) {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const f = this.missiles[i];
      f.t += dt * f.speed;
      const d = Math.min(f.t, f.dist);
      f.mesh.position.copy(f.from).addScaledVector(f.dir, d);
      f.mesh.position.y -= (d / f.speed) ** 2 * 1.5; // a hint of drop
      if (f.t >= f.dist) {
        this.particles.burst(Math.floor(f.mesh.position.x), Math.floor(f.mesh.position.y), Math.floor(f.mesh.position.z), 0xd8c8a8, 4);
        this.scene.remove(f.mesh);
        disposeViewModel(f.mesh as THREE.Group);
        this.missiles.splice(i, 1);
      }
    }
  }

  private startSwing(dur: number) {
    this.swingDur = dur;
    this.swingT = dur;
    this.swingAlt = !this.swingAlt;
  }

  /** Feed a treat to a wild creature. */
  private tameCreature(id: number, item: string, seen: { kind: CreatureKind; x: number; y: number; z: number }) {
    const label = CREATURE_LABEL[seen.kind] ?? seen.kind;
    if (this.opts.net) {
      this.opts.net.client.send({ t: 'tame', creature: id, slot: this.inventory.selected });
      this.audio.play('eat');
      return;
    }
    const c = this.creatureSim?.get(id);
    if (!c) return;
    if (this.creatureSim!.companionsOf('me').length >= 4) { this.toast('You can have up to 4 companions', 'warn'); return; }
    const r = this.creatureSim!.tame(c, 'me', item);
    if (!r) return;
    if (this.mode === 'survival') { this.inventory.removeFromSlot(this.inventory.selected, 1); this.syncInventory(); }
    if (r === 'tamed') {
      this.vfx.burst(c.body.x, c.body.y + 1, c.body.z, 1.2, 0xff7aa8, 0.5);
      this.audio.play('tame');
      this.toast(`The ${label} is now your companion! Use/place on it to make it stay or follow.`, 'good');
      this.saveNow();
    } else {
      this.particles.burst(Math.floor(c.body.x), Math.floor(c.body.y + 1), Math.floor(c.body.z), 0x9a9a9a, 4);
      this.audio.play('eat');
      this.toast(`The ${label} liked that… try again`);
    }
  }

  private doBreak(t: RayHit) {
    const before = t.block;
    const r = tryBreak(this.world, this.actor(), t.x, t.y, t.z);
    this.breakProgress = 0;
    this.breakKey = '';
    if (!r.ok) { if (r.reason !== 'nothing to break') this.toast(capitalize(r.reason), 'warn'); return; }
    this.audio.play('break');
    this.particles.burst(t.x, t.y, t.z, blockDef(before).side, 14);
    this.creatureSim?.noise(t.x, t.y, t.z, 6);
    if (before === Block.Wheat) this.event('harvest', 'wheat');
    else { const it = itemForBlock(before); if (it) this.event('mine', it); }
    if (this.mode === 'survival') this.vitals.hunger = Math.max(0, this.vitals.hunger - 0.02);
    delete this.crops[`${t.x},${t.y + 1},${t.z}`];
    if (this.opts.net) this.opts.net.client.send({ t: 'break', x: t.x, y: t.y, z: t.z, seq: this.opts.net.client.seq++ });
    if (r.drops.length) this.syncInventory();
  }

  /**
   * Use/place: the right (main) hand goes first; if it holds nothing usable (a sword, a gun, a pickaxe…),
   * the left hand's item is used instead — so you can fight with a sword and still place torches.
   */
  private doUse(t: RayHit | null) {
    // Open the crafting UI when using a table.
    if (t && (t.block === Block.CraftingTable || t.block === Block.Workbench) && !this.input.keys.has('ShiftLeft')) { this.uiAction?.('inventory'); return; }
    const usable = (st: { item: string } | null) => {
      const d = st ? itemDef(st.item) : undefined;
      return !!d && (d.kind === 'block' || d.kind === 'seed' || d.kind === 'food' || d.kind === 'vehicle' || d.kind === 'companion' || d.id === 'hoe');
    };
    const main = this.inventory.selectedStack, off = this.inventory.offhand;
    const slot = usable(main) || !usable(off) ? this.inventory.selected : OFFHAND_SLOT;
    if (slot === OFFHAND_SLOT) this.offSwingT = 0.25;
    this.useSlot(t, slot);
  }

  private useSlot(t: RayHit | null, slot: number) {
    const stack = this.inventory.slots[slot];
    if (!stack) return;
    const def = itemDef(stack.item);
    if (!def) return;
    if (def.kind === 'vehicle') {
      if (this.opts.net) { this.toast('Starships are single-player for now', 'warn'); return; }
      if (this.ship) { this.toast('Your starship is already deployed', 'warn'); return; }
      if (this.isStation) { this.toast('Starships launch from planets — your ship is already docked here', 'warn'); return; }
      // Park it ~5 blocks ahead so it never lands on top of the player.
      const sx = Math.floor(this.body.x - Math.sin(this.yaw) * 5) + 0.5, sz = Math.floor(this.body.z - Math.cos(this.yaw) * 5) + 0.5;
      // Rest on the highest ground under the whole hull so it is never wedged into a slope.
      let sy = -1;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) sy = Math.max(sy, this.world.surfaceY(Math.floor(sx) + dx, Math.floor(sz) + dz));
      if (sy < 0) return;
      this.spawnShip(sx, sy, sz, this.yaw);
      this.inventory.removeFromSlot(slot, 1);
      const b = this.ship!.body;
      this.save.ship = { pos: [b.x, b.y, b.z], yaw: this.yaw };
      this.toast('Starship deployed — look at it and use/place to board', 'good');
      this.syncInventory();
      return;
    }
    if (def.kind === 'companion' && def.droid) {
      if (this.opts.net) { this.opts.net.client.send({ t: 'droid', slot }); this.audio.play('droid'); return; }
      if (!this.creatureSim) return;
      if (this.creatureSim.companionsOf('me').length >= 4) { this.toast('You can have up to 4 companions', 'warn'); return; }
      const fx = this.body.x - Math.sin(this.yaw) * 1.5, fz = this.body.z - Math.cos(this.yaw) * 1.5;
      this.creatureSim.spawnCompanion(def.droid, 'me', fx, this.body.y + 0.5, fz);
      this.inventory.removeFromSlot(slot, 1);
      this.vfx.burst(fx, this.body.y + 1, fz, 1, 0x7cf0ff, 0.4);
      this.audio.play('droid');
      this.toast(`${def.name} activated! It will follow you. Use/place on it to make it stay.`, 'good');
      this.syncInventory();
      this.saveNow();
      return;
    }
    if (def.kind === 'food') {
      if (this.mode === 'survival' && eat(this.vitals, stack.item)) {
        if (this.opts.net) this.opts.net.client.send({ t: 'eat', slot, seq: this.opts.net.client.seq++ });
        this.inventory.removeFromSlot(slot, 1);
        this.audio.play('eat');
        this.syncInventory();
      } else if (this.mode === 'survival') this.toast('You are not hungry');
      return;
    }
    if (!t) return;
    const px = t.x + t.nx, py = t.y + t.ny, pz = t.z + t.nz;
    const r = tryPlace(this.world, this.actor(), stack.item, px, py, pz, { x: t.x, y: t.y, z: t.z });
    if (!r.ok) {
      if (!['item cannot be placed'].includes(r.reason)) this.toast(capitalize(r.reason), 'warn');
      return;
    }
    if (slot !== OFFHAND_SLOT) this.swingT = 0.2;
    this.audio.play('place');
    if (stack.item === 'seeds') this.crops[`${px},${py},${pz}`] = this.playTime;
    this.onEvent?.({ type: stack.item === 'hoe' ? 'place' : 'place', id: stack.item, count: 1 });
    if (this.opts.net) {
      this.opts.net.client.send({ t: 'place', x: px, y: py, z: pz, item: stack.item, seq: this.opts.net.client.seq++, target: { x: t.x, y: t.y, z: t.z } });
    }
    this.syncInventory();
  }

  private updateRemotes(dt: number) {
    for (const r of this.remotes.values()) {
      r.avatar.root.position.lerp(r.target, Math.min(1, dt * 10));
      r.avatar.root.rotation.y = r.yaw;
      const speed = r.avatar.root.position.distanceTo(r.lastPos) / Math.max(dt, 1e-3);
      r.lastPos.copy(r.avatar.root.position);
      r.avatar.animate(dt, speed, r.pitch, false);
    }
  }

  private updateLighting() {
    const d = this.sky.daylight;
    const sh = this.sun.castShadow ? this.sun.shadow : null;
    updateEnvironment({
      sky: this.sky, sun: this.sun, hemi: this.hemi, renderer: this.renderer, u: this.lightUniforms,
      planetSun: this.planetSun, rain: this.weather && !this.weather.snow ? this.weather.intensity : 0, raining: !!this.weather?.raining,
      realistic: this.fx.on.sky, player: tmpV.set(this.body.x, this.body.y, this.body.z),
      shadowHalf: sh ? sh.camera.right : 0, shadowMap: sh ? sh.mapSize.x : 0,
    });
    this.lightUniforms.uNight.value = 1 - d;
    this.lightUniforms.uTime.value = (performance.now() / 1000) % 3600;
    // Held light source: torches flicker, sabers hum steadily.
    // Brightest of the two hands wins.
    const hm = itemDef(this.inventory.selectedStack?.item ?? ''), ho = itemDef(this.inventory.offhand?.item ?? '');
    const hdef = (ho?.light ?? 0) > (hm?.light ?? 0) ? ho : hm;
    const hl = this.lightUniforms.uHeld.value;
    if (hdef?.light && !this.piloting) {
      const t = performance.now() / 1000;
      const flicker = hdef.id === 'torch' ? 1 + Math.sin(t * 11) * 0.05 + Math.sin(t * 23.7) * 0.04 : 1 + Math.sin(t * 40) * 0.015;
      hl.set(this.body.x - Math.sin(this.yaw) * 0.4, this.body.y + 1.3, this.body.z - Math.cos(this.yaw) * 0.4, hdef.light * flicker);
      this.lightUniforms.uHeldColor.value.setHex(hdef.lightColor ?? hdef.glow ?? hdef.color).multiplyScalar(hdef.id === 'torch' || hdef.id === 'lamp' ? 1.1 : 0.9);
    } else hl.w = 0;
    if (this.muzzle.t > 0 && !this.piloting) {
      this.muzzle.t -= 1 / 60;
      const p = this.muzzle.t / 0.07;
      if (p * 9 > hl.w) {
        hl.set(this.body.x - Math.sin(this.yaw) * 0.9, this.body.y + 1.4, this.body.z - Math.cos(this.yaw) * 0.9, 9 * p);
        this.lightUniforms.uHeldColor.value.setHex(this.muzzle.color);
      }
    }
    if (this.weather && Math.abs(this.weather.intensity - this.lastFogWeather) > 0.02) {
      this.lastFogWeather = this.weather.intensity;
      this.applyFog(this.weather.intensity);
    }
    const underwater = this.world.getBlock(Math.floor(this.camera.position.x), Math.floor(this.camera.position.y), Math.floor(this.camera.position.z)) === Block.Water;
    if (underwater !== this.hud.underwater) {
      this.hud.underwater = underwater; this.emit();
      if (!underwater) this.applyFog(this.weather?.intensity ?? 0);
      // The sky dome, stars and clouds ignore fog; hide them under water so the surface reads as murky water.
      this.sky.dome.visible = !underwater;
      this.sky.clouds.visible = !underwater && !this.sky.art;
    }
    if (underwater) {
      // Under water: short, deep blue-green fog that darkens with depth and at night.
      const fog = this.scene.fog as THREE.Fog;
      const depthDark = THREE.MathUtils.clamp(1 - (this.world.surfaceY(Math.floor(this.camera.position.x), Math.floor(this.camera.position.z)) - this.camera.position.y) / 40, 0.35, 1);
      fog.color.setRGB(0.05, 0.24, 0.34).multiplyScalar((0.25 + 0.75 * this.sky.daylight) * depthDark);
      fog.near = 0.5; fog.far = 26;
      (this.scene.background as THREE.Color).copy(fog.color);
    }
  }

  private updateCamera(dt: number) {
    const eye = tmpV.set(this.body.x, this.body.y + PLAYER.eyeHeight, this.body.z);
    const dir = tmpV2.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    if (this.piloting && this.ship) {
      const b = this.ship.body;
      eye.set(b.x, b.y + 1.8, b.z);
      const back = dir.clone().negate();
      this.camera.position.copy(eye).addScaledVector(back, 10).add(new THREE.Vector3(0, 2.5, 0));
      this.avatar.root.visible = false;
      this.held.visible = false;
      this.heldOff.visible = false;
    } else if (this.cameraMode === 'first') {
      this.camera.position.copy(eye);
      this.avatar.root.visible = false;
      this.held.visible = !!this.inventory.selectedStack;
      this.heldOff.visible = !!this.inventory.offhand && !this.scoped;
    } else {
      this.heldOff.visible = false;
      // Over-the-shoulder; pull in when terrain is behind the player.
      let dist = 4;
      const back = dir.clone().negate();
      const hit = raycastVoxels(eye.x, eye.y, eye.z, back.x, back.y, back.z, dist + 0.3, (x, y, z) => this.world.getBlock(x, y, z), (id) => blockDef(id).solid);
      if (hit) dist = Math.max(0.6, hit.distance - 0.3);
      this.camera.position.copy(eye).addScaledVector(back, dist);
      this.avatar.root.visible = true;
      this.held.visible = false;
    }
    this.camera.lookAt(eye.x + dir.x * (this.cameraMode === 'first' ? 1 : 10), eye.y + dir.y * (this.cameraMode === 'first' ? 1 : 10), eye.z + dir.z * (this.cameraMode === 'first' ? 1 : 10));
    this.avatar.root.position.set(this.body.x, this.body.y, this.body.z);
    this.avatar.root.rotation.y = this.yaw;

    // Held item bob + swing
    const stack = this.inventory.selectedStack;
    const item = stack?.item ?? null;
    if (item !== this.heldItem) {
      for (const c of [...this.held.children]) { this.held.remove(c); disposeViewModel(c as THREE.Group); }
      this.held.add(buildViewModel(item));
      this.heldItem = item;
      this.equipT = 1;
      if (this.scoped) { this.scoped = false; this.emit(); }
    }
    poseViewModel(this.held, {
      item, attack: this.swingT > 0 ? this.swingT / this.swingDur : 0, alt: this.swingAlt,
      speed: Math.hypot(this.body.vx, this.body.vz), equip: 1 - this.equipT, scoped: this.scoped && this.cameraMode === 'first', time: performance.now() / 1000,
    });
    this.equipT = Math.max(0, this.equipT - dt * 4);
    // Left hand: mirrored on the left, with its own little swing when it places something.
    const offItem = this.inventory.offhand?.item ?? null;
    if (offItem !== this.heldOffItem) {
      for (const c of [...this.heldOff.children]) { this.heldOff.remove(c); disposeViewModel(c as THREE.Group); }
      if (offItem) {
        const m = buildViewModel(offItem);
        m.rotation.y = -m.rotation.y;
        m.rotation.z = -m.rotation.z;
        this.heldOff.add(m);
      }
      this.heldOffItem = offItem;
    }
    this.offSwingT = Math.max(0, this.offSwingT - dt);
    {
      const t = performance.now() / 1000, walk = Math.min(1, Math.hypot(this.body.vx, this.body.vz) / 5);
      const sw = this.offSwingT > 0 ? Math.sin((this.offSwingT / 0.25) * Math.PI) : 0;
      this.heldOff.position.set(-0.36 - Math.sin(t * 5.2) * 0.012 * walk, -0.33 - Math.abs(Math.cos(t * 5.2)) * 0.018 * walk + Math.sin(t * 1.4 + 1) * 0.004 - sw * 0.2, -0.55 - sw * 0.15);
      this.heldOff.rotation.set(-sw * 1.2, -0.5, 0);
      const f = this.heldOff.getObjectByName('flame');
      if (f) f.scale.setScalar(1 + Math.sin(t * 17 + 2) * 0.08 + Math.sin(t * 29) * 0.05);
    }
    if (this.cinematic) {
      const c = this.cinematic;
      c.t += dt;
      const target = c.target();
      if (!target || c.t >= c.dur) { this.cinematic = null; this.emit(); }
      else {
        // Slow orbit around the boss, rising, looking at its head.
        const k = c.t / c.dur;
        const ang = this.yaw + Math.PI + (k - 0.5) * 1.6;
        let dist = 11 - k * 3;
        // Keep the camera out of walls/pylons: pull in along the ray from the boss's head.
        const head = new THREE.Vector3(target.x, target.y + 2.2, target.z);
        const dirC = new THREE.Vector3(Math.sin(ang) * dist, 0.3 + k * 2, Math.cos(ang) * dist).normalize();
        const hit = raycastVoxels(head.x, head.y, head.z, dirC.x, dirC.y, dirC.z, dist, (x, y, z) => this.world.getBlock(x, y, z), (id) => blockDef(id).solid);
        if (hit) dist = Math.max(2.5, hit.distance - 0.6);
        this.camera.position.copy(head).addScaledVector(dirC, dist);
        this.camera.lookAt(target.x, target.y + 2, target.z);
        this.held.visible = false;
        this.heldOff.visible = false;
        this.avatar.root.visible = true;
        this.hud.cinematic = { title: c.title, subtitle: c.subtitle, k };
        return;
      }
    }
    if (this.hud.cinematic) { this.hud.cinematic = null; this.emit(); }
    // Wall-run camera tilt and impact shake.
    if (this.parkour.wallSide !== 0 && !this.piloting) this.camera.rotateZ(-this.parkour.wallSide * 0.12);
    if (this.shake > 0) { this.camera.rotateZ((Math.random() - 0.5) * this.shake * 0.15); this.camera.rotateX((Math.random() - 0.5) * this.shake * 0.1); this.shake = Math.max(0, this.shake - dt); }
    if (this.parkour.slideT > 0 && this.cameraMode === 'first' && !this.piloting) this.camera.position.y -= 0.7;
    // Veil: third-person avatar turns ghostly.
    this.avatar.setGhost(this.combat.veilT > 0);
  }

  private exoHud(): Hud['exo'] {
    const c = this.combat, s = SUITS[c.suit], p = this.progression;
    return {
      suit: c.suit, energy: Math.floor(c.energy), maxEnergy: s.energy, shield: Math.ceil(c.shield), maxShield: s.shield,
      overshield: Math.ceil(c.overshield), veiled: c.veilT > 0,
      abilities: s.abilities.map((id) => {
        const rank = p.abilityRanks[id] ?? 1;
        return { id, name: ABILITIES[id].name, cooldown: c.cooldowns[id] ?? 0, maxCooldown: ABILITIES[id].cooldown[rank - 1], cost: ABILITIES[id].cost[rank - 1], rank };
      }),
      rank: p.rank, xp: p.xp, xpNext: Math.round(100 * Math.pow(p.rank, 1.5)), points: p.abilityPoints,
    };
  }

  private refreshHud() {
    const st = this.chunks.stats();
    const t = this.sky.time;
    const hours = Math.floor(t * 24), mins = Math.floor((t * 24 - hours) * 60);
    Object.assign(this.hud, {
      vitals: { ...this.vitals },
      mode: this.mode,
      inventory: this.inventory.snapshot(),
      selected: this.inventory.selected,
      flying: this.flying,
      fps: Math.round(this.dynRes.fps),
      renderScale: this.dynRes.scale,
      pos: [Math.floor(this.body.x), Math.floor(this.body.y), Math.floor(this.body.z)],
      target: this.hudTarget ?? (this.target ? blockDef(this.target.block).name : null),
      breakProgress: this.breakProgress,
      nearStation: this.isNearStation(),
      nearBench: this.isNearStation(Block.Workbench),
      scoped: this.scoped && this.cameraMode === 'first',
      timeLabel: `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`,
      weather: this.weather?.raining ? (PLANETS[this.world.planet].id === 'glacius' ? 'Snow' : 'Rain') : 'Clear',
      exo: this.exoHud(),
      op: this.opHud(),
      boss: this.bossHud(),
      piloting: this.piloting && this.ship ? { speed: Math.round(Math.hypot(this.ship.body.vx, this.ship.body.vy, this.ship.body.vz)), altitude: Math.round(this.ship.body.y) } : null,
      players: [...this.remotes.entries()].map(([id, r]) => ({ id, name: r.name })),
      stats: { chunks: st.chunks, triangles: st.triangles, drawCalls: this.renderer.info.render.calls, lodTiles: this.lod.tileCount },
    } satisfies Partial<Hud>);
    this.emit();
  }
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
