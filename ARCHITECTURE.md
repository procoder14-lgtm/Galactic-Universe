# Architecture

```
apps/
  web/       React + Vite PWA client: renderer (Three.js, WebGL 2), input, UI, IndexedDB, worker pool
  server/    Node WebSocket + HTTP server: authoritative rooms, accounts/friends API, Postgres/file storage
packages/
  shared/    Pure data: blocks, items, recipes, planets/station, constants, network protocol types
  game-core/ Pure simulation (no DOM, no Three.js): noise, terrain, station, chunks, world+edits, greedy mesher,
             lighting, LOD tiles, physics, raycast, inventory, crafting, survival, combat, creature AI,
             missions/trader, outpost, space travel, gameplay rules, save format + migrations
```

**Decision — fewer packages than the initial sketch.** Concerns are modules inside `game-core` (they share hot-path
data); split them out when a module gains its own consumers.

**Decision — no Rapier.** Player, creatures and the starship use the same small voxel AABB collider
(`physics.ts`): deterministic, server-friendly and ~0 KB extra. Rapier's WASM (~1.4 MB) would add download and
memory on a 4 GB iPad for no gameplay we need yet. Revisit only for true rigid-body physics.

## Shared simulation
`game-core` runs unchanged in the browser, in Web Workers and on the server. Single-player calls the rule
functions directly; in multiplayer the client predicts with the same functions and the server re-runs them to
validate (`rules.ts`, `crafting.ts`, `combat.ts`, `creatures.ts`, `survival.ts`).

## Voxel engine
- **Chunks:** 16×16 columns × 96 high, 1 byte/block (24 KB). Index `x + z*16 + y*256`.
- **Terrain:** seeded simplex fBm + per-planet palettes, caves, ores, trees. Deterministic → only **edits** are
  saved/sent. Each planet of a world gets its own seed (`travel.ts → planetSeed`); the home planet keeps the original.
- **Helios Station:** `generateStation()` — a procedural deck/dome/landing pad around the origin, vacuum elsewhere.
- **Streaming:** `ChunkManager` generates nearest-first within the preset radius (+1 ring), unloads beyond +2.
- **Meshing (worker):** the main thread copies a 48×48×96 region (3×3 chunks) and transfers it. The worker computes
  **light** (`light.ts`): sunlight straight down columns then flood-filled sideways/down (−1 per block, leaves/water/
  ice −2); block light flood-filled from Star Lamps (15) and crystal ore (7). The **greedy mesher** merges faces
  only when block id, AO *and* per-vertex light match, and emits smooth per-vertex `[sky, block]` light.
  Measured: ~45 ms per chunk (region + light + mesh) on a desktop CPU core, off the main thread.
- **Shading:** Lambert + vertex colours × a 1 KB detail texture. `lighting.ts` patches the shader:
  `colour = sceneLight × skyLight + albedo × blockLight × warm`, with a small floor so caves stay readable.
  Day/night scales the scene lights; lamps are unaffected.
- **Edits re-light neighbours:** an edit marks every chunk within 14 blocks dirty (nearest re-meshed first).
- **LOD (`lod.ts`):** 128-block heightfield tiles (sample step 8 on Low/Medium, 4 on High/Ultra) built in the
  worker from the same height function; out to 192/288/384/512 blocks per preset. The LOD shader discards fragments
  inside the chunk-meshed square, so detailed and coarse terrain never overlap. ~16 tiles ≈ 9 extra draw calls on Low.
  Fog moves out to the LOD radius. Disabled on the station; can be toggled in Settings.

## Performance strategy (low-end first)
Presets in `quality.ts`; auto-detect picks **Low** for iPad/iPhone/touch, ≤4 cores, ≤4 GB or software GPUs
(Low: 3-chunk radius + 192-block LOD, pixel ratio ≤1, no shadows/clouds, 30 FPS cap, 2 workers).
`DynamicResolution` scales render resolution to hold the target FPS. Pooled particles; no per-frame allocation in
hot loops; paused game renders at 4 FPS. Emulated-iPad measurement (CPU renderer): playable in ~1.5 s, ~17 MB JS
heap, 81 chunks + 16 LOD tiles in ~38 draw calls, ~255 KB downloaded.

## Creatures & combat
`CreatureSim` (game-core) is one AI for both modes. States: idle/wander/chase/attack/flee/retreat. Hostiles need
**line of sight** (voxel raycast) within their sight range, remember the last-seen position, **alert their pack**,
stalkers **flank**, wounded hostiles **retreat**, grazers flee, everyone avoids cliffs and water. Kinds: grazer,
scuttler, stalker (night), warden (boss). Single-player runs the sim locally; in multiplayer the server runs it and
broadcasts compact snapshots (`[id, kind, x, y, z, yaw, hurt]`) at 10 Hz; the client only renders/interpolates
(`apps/web/src/game/creatures.ts`). Melee and blaster shots are validated server-side (ownership, reach/line of
fire, cooldown, ammo).

## Missions, NPCs and trading
`missions.ts`: data-driven missions (collect/craft/kill/mine/harvest/place objectives, prerequisites, rewards,
optional boss), credits, and the trader price list. All-or-nothing hand-in with a dry run so full inventories never
lose items. `outpost.ts` stamps the starter outpost into a new world as ordinary edits. Quartermaster Vex is a
client-side NPC (single-player). Player-to-player trading is server-side (`room.ts`): offers are validated, then both
inventories are swapped atomically after a dry run; nothing can be duplicated or lost.

## Space travel
The starship is an item → a parked vehicle (`save.ship`). Flight uses the shared collider with arcade handling
(steer by looking, climb/descend, speed caps). Above y≈118 the **star map** opens; a jump costs 2 energy cells.
`travelSave()` moves the current planet's edits/crops/outpost/landing into `save.otherPlanets` and restores the
destination's, then the app restarts the engine with the new save (same world id). Single-player only for now.

## Exosuit combat (v0.3)
- `suits.ts` — suit and ability tables (all tuning numbers in one place), `CombatState` (energy, shield, overshield,
  cooldowns, veil/dash timers), `tickCombat`, `absorbDamage` (dash invulnerability → overshield → shield (regen after
  3 s) → armour-reduced health), `castAbility` (validates energy/cooldown, applies self-effects), `damageMultiplier`.
  The *world* effects of abilities (area damage, blink destination, dash impulse) are applied by the caller — the
  client in single-player, the server (`room.ts → handleAbility`) in multiplayer — so both use identical rules.
- `parkour.ts` — pure helpers: `sideWall` (wall-run), `wallAhead` / `mantleTarget` (climb & ledge mantle),
  `blinkTarget` (ray-march then find a spot where a 2-block body fits). The client movement controller
  (`Game.parkourStep`) combines them with jump buffering/coyote time; slide shrinks the collider to 0.9 blocks.
- `progression.ts` — XP curve (`100·rank^1.5`), ability points, ability ranks (cost = current rank), suit unlocks,
  weapon upgrades (+15% damage per level, credits + Plasteel (+ Rift Shards)), suit looks, rare-drop table.
- Enemies (`creatures.ts`): drones (hover at ground+5, hold 7–13 blocks, strafe, fire projectiles — projectiles are
  simulated in the same sim and hit-tested against player boxes), brutes (chase → 0.8 s telegraph → straight 11 b/s
  charge → stunned on wall impact, double damage while stunned), warden phase 2 (shockwave + drone reinforcements).
  `damageRadius` serves area abilities; `objective` lets defence-op enemies target a reactor; `hidden` players (Veil)
  are invisible to line-of-sight checks. Natural spawning can be paused during wave operations.
- Operations (`operations.ts` + `structures.ts`): a pure state machine per operation type (travel → active →
  [extract] → success/failed) with wave composition, rewards and HUD objective text; structures (fortress, lab, reactor,
  beacon, arena) are stamped as ordinary edits when their chunks are loaded. The client controller
  (`Game.tickOps`) builds sites, spawns garrisons/waves (capped at 14 live enemies), runs the rescue escort, and
  projects a screen-space waypoint marker. Abandoning returns leftover enemies to normal behaviour.
- Rendering: `vfx.ts` (additive rings/bursts/streaks/bubbles, pooled projectile bolts — no post-processing, so
  no extra cost on iPad), `viewmodel.ts` (box-built first-person weapons), suit-styled `Avatar` (class silhouettes,
  3 helmets, glowing accents, ghost mode for Veil). Save format **v4** stores progression.
- Flora: `TerrainGenerator.placeFlora` (deterministic, cross-chunk like trees, sparse to keep meshes small).
  New emissive blocks feed the light propagation (conduits 12, reactor 15, beacon 14, glowcap 9, ember crystal 10).

## v0.4 additions
- **Account profiles** (`store.ts → profiles` table, migration #2): `{ progression, credits }` per account, shared by all
  rooms. The room awards XP/credits on kills (`Room.reward`) and operations, validates `rank_ability` / `upgrade_weapon`,
  and uses ability ranks and weapon levels when validating combat. Profiles join the 5 s write-through flush. Guests get
  an in-memory profile. The client keeps suit choice/looks locally and takes everything else from `progress` messages.
- **Squad operations** (`apps/server/src/squadops.ts`): the same `operations.ts` state machine and `structures.ts`
  builders, run by the server. Structures are stamped once and sent as a batched `blocks` message; enemies are server
  creatures; the nearest living member drives objective checks; the op fails only if everyone is down; waves grow with
  squad size; every member is rewarded. HUD state is broadcast as `op` (2 Hz) including the escort captive and boss HP.
- **Citadel / research complex** (`structures.ts`): `buildCitadel` (41×41, 3 tiers, power cores → siege objective via
  `OpTickInput.coreDestroyed`), `buildResearchComplex` (walk-in interior lit by its own lamps through block-light propagation).
- **Boss intros**: `CreatureState.introT` freezes the boss (in both sims); the client plays a 3.2 s letterboxed orbit with a
  voxel-raycast camera pull-in and an original synthesized sting; skippable by click/tap/any action.
- **Gamepad** (`input.ts → GamepadInput`): polled each frame via the standard Gamepad API, feeding the same `InputState`
  used by keyboard and touch, so no gameplay code is controller-specific.

## Networking
JSON over WebSocket (`protocol.ts`, `PROTOCOL_VERSION` 4; adds `loadout`, `ability`, `fx`, `look`, `exo`, projectile snapshots, `progress`, `rank_ability`, `upgrade_weapon`, `op_*`, `op`, `blocks`). Server: 10 Hz player + creature snapshots; client sends
movement at 10 Hz. Validation: reach, block existence, inventory ownership, placement rules, movement speed,
weapon ownership/cooldown/ammo, trade contents, ability ownership/energy/cooldown. Movement limits allow parkour speeds and a one-off burst after a validated dash/blink; anything faster is still corrected. Limits: 12 edits/s token bucket, 40 msgs/s, 4 KB messages,
8 players/room, max rooms, sanitised names/chat, optional origin allow-list, 25 s ping/pong keep-alive.
Server-authoritative survival in multiplayer: health/hunger, death/respawn, day/night, farming/crop growth.

## Accounts & persistence (server)
`store.ts`: one interface, two backends — **PgStore** (PostgreSQL/Neon; numbered migrations in a transaction,
3-connection pool) and **FileStore** (atomic JSON file, development). Tables: accounts, sessions, rooms (seed,
planet, JSON state: crops/time), chunk_edits (per chunk, upserted), players (per account per room: inventory,
position, vitals), friendships. **Write-through:** every 5 s the server flushes dirty chunks + online players' records,
plus on leave and on SIGTERM/SIGINT; no queries when a room is empty (lets Neon scale to zero).
`auth.ts`: scrypt password hashes, random 32-byte session tokens stored only as SHA-256, 30-day expiry, per-IP
login rate limit, CORS restricted to `ALLOWED_ORIGINS`. Guests can play (labelled "·guest", not persisted).

## Client persistence
`WorldSave` v3 (`save.ts`): v1→v2→v3 migrations; the pre-migration copy is kept in the `backups` store. Serialised
writes; autosave every 30 s and on pause/hide/pagehide; export/import `.galactic.json`. Settings in localStorage;
the multiplayer session token in localStorage. The app requests persistent storage.

## PWA
`vite-plugin-pwa` (Workbox `generateSW`, `registerType: prompt`): app shell + game code precached (~1.2 MB raw);
WebSocket/API paths never cached. Standalone manifest, maskable + Apple touch icons, safe-area CSS, iOS
pinch/double-tap zoom blocked in game, menus still scroll.


## Shader pack (v0.9) — `apps/web/src/game/shaders/`
- `config.ts` — levels (off/lite/fancy/ultra), effects, defaults per device, `resolveFeatures()` (level × player switches ×
  governor), `postWanted()`.
- `glsl.ts` — shared GLSL (environment uniforms, noise, sky colour for reflections, wave normals), atmospheric fog chunk,
  and `installGrading()` which supplies Three's `CustomToneMapping` (colour grading for every material and for OutputPass).
- `env.ts` — per-frame environment lighting (sun/moon light, hemisphere colours, exposure, shadow texel snapping, uniforms).
- `post.ts` — lazily imported EffectComposer chain: RenderPass → light shafts → UnrealBloom (½ res) → OutputPass → FXAA/SMAA.
- `surface.ts` — procedural normal/roughness/specular texture array (Sobel of the pixel art's brightness).
- `governor.ts` — switches off the heaviest effect after sustained low FPS at minimum resolution.
- `lighting.ts` (voxel material patch) compiles one program per used feature set via `#define FX_*` and
  `customProgramCacheKey`; with shaders Off it produces the original shader.


## Creatures (v0.10)
- `packages/game-core/src/creature-specs.ts`: kinds, stats, roles (which brain), tempers, activity, spawn tables, variants.
  `CREATURE_KINDS` order is the wire format (append only).
- `packages/game-core/src/creatures.ts`: `CreatureSim`, shared by the client and the server. Brains by role (herd, critter, flyer,
  melee/charger/boss, gunship, gunner, heavy, guard, companion), throttled perception, AI LOD, `steerTo` (direct or A*), noise,
  spawn director with structure guards, damage with frontal armour, dodges and revenge. Events accumulate until the owner calls
  `clearEvents()`.
- `packages/game-core/src/pathfinding.ts`: budgeted A* on walkable voxel columns.
- `apps/web/src/game/creatures/`: `rig.ts` (box parts merged per part; cached geometry; per-instance materials), `models.ts`
  (16 designs), `animate.ts` (per-archetype procedural animation). `creatures.ts` is the view: interpolation, look-at,
  animation LOD, health bars, damage numbers, death animations and sound hooks.
