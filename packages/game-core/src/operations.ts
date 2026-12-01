import type { CreatureKind } from './creatures.js';

/**
 * Optional operations (mission-based gameplay). Pure state machine: the client controller builds the site,
 * spawns what `tickOperation` asks for and feeds kills/positions back in. Free roaming is never blocked —
 * an operation can be abandoned at any time.
 */
export type OpType = 'assault' | 'rescue' | 'survival' | 'defence' | 'exploration' | 'boss';
type P = { x: number; y: number; z: number };

export const OP_INFO: Record<OpType, { name: string; brief: string; icon: string }> = {
  assault: { name: 'Outpost Assault', brief: 'Destroy the enemy garrison holding a fortified outpost.', icon: '⚔' },
  rescue: { name: 'Rescue', brief: 'Break a captured scientist out of a research lab and escort them to safety.', icon: '⛑' },
  survival: { name: 'Survival', brief: 'Hold out against escalating enemy waves until extraction arrives.', icon: '⏳' },
  defence: { name: 'Reactor Defence', brief: 'Protect a reactor core from waves of attackers.', icon: '⬢' },
  exploration: { name: 'Survey', brief: 'Activate three survey beacons scattered across the region.', icon: '⌖' },
  boss: { name: 'Warden Hunt', brief: 'Bring down a Crystal Warden in its arena. Expect reinforcements.', icon: '☠' },
};

export interface OpState {
  type: OpType;
  difficulty: 1 | 2 | 3;
  status: 'travel' | 'active' | 'extract' | 'success' | 'failed';
  /** Site centre (for exploration: unused, see beacons). */
  site: P;
  /** Where the player started — extraction point for rescue. */
  home: P;
  elapsed: number;
  duration: number;
  wave: number;
  totalWaves: number;
  waveT: number;
  /** Enemies of this op still alive / killed so far. */
  alive: number;
  killed: number;
  target: number;
  reactorHp: number;
  captiveFreed: boolean;
  beacons: (P & { done: boolean })[];
  bossDown: boolean;
  /** Citadel siege (elite assault): power cores to destroy. */
  cores?: (P & { done: boolean })[];
  failReason?: string;
}

export interface OpReward { credits: number; xp: number; items: { item: string; count: number }[] }

export function opReward(type: OpType, difficulty: number, roll: number): OpReward {
  const base: Record<OpType, number> = { assault: 120, rescue: 140, survival: 130, defence: 150, exploration: 90, boss: 300 };
  const credits = Math.round(base[type] * (0.7 + 0.3 * difficulty) * (1 + (difficulty - 1) * 0.5));
  const items = [{ item: 'plasteel', count: 2 * difficulty }, { item: 'energy_cell', count: 2 + difficulty }];
  if (type === 'boss' || roll < 0.15 * difficulty) items.push({ item: 'rift_shard', count: type === 'boss' ? difficulty + 1 : 1 });
  if (type === 'rescue' || type === 'defence') items.push({ item: 'neuro_core', count: difficulty });
  return { credits, xp: Math.round(credits * 0.8), items };
}

/** Places the operation 45–75 blocks from the player (or random beacon spots for exploration). */
export function planOperation(type: OpType, difficulty: 1 | 2 | 3, player: P, rng: () => number): OpState {
  const a = rng() * Math.PI * 2, d = 45 + rng() * 30;
  const site = { x: Math.floor(player.x + Math.cos(a) * d), y: 0, z: Math.floor(player.z + Math.sin(a) * d) };
  const beacons: OpState['beacons'] = [];
  if (type === 'exploration') {
    for (let i = 0; i < 3; i++) {
      const ba = a + (i - 1) * 1.1, bd = 40 + i * 22 + rng() * 15;
      beacons.push({ x: Math.floor(player.x + Math.cos(ba) * bd), y: 0, z: Math.floor(player.z + Math.sin(ba) * bd), done: false });
    }
  }
  const waves = type === 'defence' ? 3 + difficulty : type === 'survival' ? 99 : 0;
  return {
    type, difficulty, status: 'travel', site, home: { ...player }, elapsed: 0,
    duration: type === 'survival' ? 60 + difficulty * 30 : type === 'rescue' ? 150 : 0,
    wave: 0, totalWaves: waves, waveT: 0, alive: 0, killed: 0,
    target: type === 'assault' ? 5 + difficulty * 3 : 0,
    reactorHp: 100, captiveFreed: false, beacons, bossDown: false,
  };
}

/** Enemy mix for a wave: gets bigger and nastier with wave number and difficulty. */
export function waveComposition(wave: number, difficulty: number, rng: () => number): CreatureKind[] {
  const n = 2 + Math.floor(wave * 0.8) + difficulty;
  const out: CreatureKind[] = [];
  for (let i = 0; i < n; i++) {
    const r = rng();
    const brute = wave >= 3 || difficulty >= 3 ? 0.12 : 0;
    const drone = wave >= 2 || difficulty >= 2 ? 0.25 : 0.1;
    out.push(r < brute ? 'brute' : r < brute + drone ? 'drone' : r < brute + drone + 0.3 ? 'stalker' : 'scuttler');
  }
  return out;
}

/** Initial garrison when the site is reached. */
export function garrison(state: OpState, rng: () => number): CreatureKind[] {
  switch (state.type) {
    case 'assault': return Array.from({ length: state.target }, (_, i) => (i === 0 && state.difficulty >= 3 ? 'juggernaut' : i === 0 && state.difficulty >= 2 ? 'brute' : rng() < 0.25 ? 'drone' : rng() < 0.35 ? 'trooper' : rng() < 0.5 ? 'stalker' : 'scuttler'));
    case 'rescue': return waveComposition(1, state.difficulty, rng);
    case 'boss': return ['warden'];
    default: return [];
  }
}

export interface OpTickInput { player: P; alive: boolean; coreDestroyed?: (p: P) => boolean }
export interface OpTickOutput { spawnWave?: CreatureKind[]; message?: string }

const near = (a: P, b: P, r: number) => Math.hypot(a.x - b.x, a.z - b.z) <= r;

/** Advance the operation. The caller reports kills via `opKill` and reactor damage via `opReactorHit`. */
export function tickOperation(s: OpState, dt: number, input: OpTickInput, rng: () => number): OpTickOutput {
  if (s.status === 'success' || s.status === 'failed') return {};
  if (!input.alive) { s.status = 'failed'; s.failReason = 'You were knocked out'; return { message: 'Operation failed' }; }
  if (s.status === 'travel') {
    // Exploration has no single site: it is active immediately.
    if (s.type === 'exploration') { s.status = 'active'; return {}; }
    return {};
  }
  s.elapsed += dt;
  const out: OpTickOutput = {};
  switch (s.type) {
    case 'assault':
      if (s.cores?.length) {
        for (const c of s.cores) if (!c.done && input.coreDestroyed?.(c)) { c.done = true; out.message = `Power core destroyed (${s.cores.filter((x) => x.done).length}/${s.cores.length})`; }
        if (s.cores.every((c) => c.done)) s.status = 'success';
        else {
          // The citadel keeps sending reinforcements while its cores stand.
          s.waveT -= dt;
          if (s.waveT <= 0) { s.wave++; s.waveT = 25; out.spawnWave = waveComposition(s.wave + 1, s.difficulty, rng); }
        }
      } else if (s.killed >= s.target && s.alive === 0) s.status = 'success';
      break;
    case 'boss':
      if (s.bossDown) s.status = 'success';
      break;
    case 'exploration':
      for (const b of s.beacons) if (!b.done && near(input.player, b, 3.5)) { b.done = true; out.message = `Beacon ${s.beacons.filter((x) => x.done).length}/3 activated`; }
      if (s.beacons.every((b) => b.done)) s.status = 'success';
      break;
    case 'survival':
      s.waveT -= dt;
      if (s.waveT <= 0) { s.wave++; s.waveT = 18; out.spawnWave = waveComposition(s.wave, s.difficulty, rng); out.message = `Wave ${s.wave}`; }
      if (s.elapsed >= s.duration) s.status = 'success';
      else if (!near(input.player, s.site, 45)) { s.status = 'failed'; s.failReason = 'You left the survival zone'; }
      break;
    case 'defence':
      if (s.reactorHp <= 0) { s.status = 'failed'; s.failReason = 'The reactor was destroyed'; break; }
      if (s.alive === 0) {
        if (s.wave >= s.totalWaves) { s.status = 'success'; break; }
        s.waveT -= dt;
        if (s.waveT <= 0) { s.wave++; s.waveT = 6; out.spawnWave = waveComposition(s.wave, s.difficulty, rng); out.message = `Wave ${s.wave}/${s.totalWaves}`; }
      }
      break;
    case 'rescue':
      if (s.status === 'extract') {
        if (s.elapsed > s.duration) { s.status = 'failed'; s.failReason = 'Extraction window closed'; }
        else if (near(input.player, s.home, 6)) s.status = 'success';
        else {
          s.waveT -= dt;
          if (s.waveT <= 0) { s.waveT = 20; out.spawnWave = waveComposition(1, s.difficulty, rng).slice(0, 2 + s.difficulty); }
        }
      }
      break;
  }
  if (s.status === 'success') out.message = 'Operation complete!';
  if (s.status === 'failed') out.message = `Operation failed: ${s.failReason}`;
  return out;
}

/** Player reached the site and the structure exists: begin. */
export function activateOperation(s: OpState) {
  if (s.status === 'travel') { s.status = 'active'; s.elapsed = 0; s.waveT = s.type === 'survival' ? 3 : 4; }
}

export function opKill(s: OpState, kind: CreatureKind) {
  s.killed++;
  s.alive = Math.max(0, s.alive - 1);
  if (kind === 'warden') s.bossDown = true;
}

export function opReactorHit(s: OpState, dmg: number) {
  s.reactorHp = Math.max(0, s.reactorHp - dmg * 2);
}

/** Rescue: the captive has been freed → head back to the extraction point. */
export function freeCaptive(s: OpState) {
  if (s.type !== 'rescue' || s.captiveFreed) return;
  s.captiveFreed = true;
  s.status = 'extract';
  s.elapsed = 0;
  s.waveT = 8;
}

/** Human-readable objective + current waypoint for the HUD. */
export function opObjective(s: OpState): { text: string; waypoint: P | null } {
  const info = OP_INFO[s.type];
  if (s.status === 'travel') return { text: `Travel to the ${info.name.toLowerCase()} site`, waypoint: s.site };
  switch (s.type) {
    case 'assault': {
      if (s.cores?.length) {
        const next = s.cores.find((c) => !c.done) ?? null;
        return { text: `Siege: destroy the citadel's power cores (${s.cores.filter((c) => c.done).length}/${s.cores.length})`, waypoint: next };
      }
      return { text: `Eliminate the garrison (${s.killed}/${s.target})`, waypoint: s.site };
    }
    case 'boss': return { text: 'Defeat the Crystal Warden', waypoint: s.site };
    case 'exploration': {
      const next = s.beacons.find((b) => !b.done) ?? null;
      return { text: `Activate survey beacons (${s.beacons.filter((b) => b.done).length}/3)`, waypoint: next };
    }
    case 'survival': return { text: `Survive · ${Math.max(0, Math.ceil(s.duration - s.elapsed))} s · wave ${s.wave}`, waypoint: s.site };
    case 'defence': return { text: `Protect the reactor · ${Math.ceil(s.reactorHp)}% · wave ${s.wave}/${s.totalWaves}`, waypoint: s.site };
    case 'rescue': return s.status === 'extract'
      ? { text: `Escort the scientist to extraction · ${Math.max(0, Math.ceil(s.duration - s.elapsed))} s`, waypoint: s.home }
      : { text: 'Free the captured scientist (use/place on them)', waypoint: s.site };
  }
}
