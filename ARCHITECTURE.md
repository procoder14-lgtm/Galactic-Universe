# Architecture

```
apps/
  web/       React + Vite PWA client: renderer (Three.js, WebGL 2), input, UI, IndexedDB, worker pool
  server/    Node WebSocket server: authoritative rooms, validation, JSON persistence
packages/
  shared/    Pure data: block/item/recipe/planet definitions, constants, network protocol types
  game-core/ Pure simulation (no DOM, no Three.js): noise, terrain, chunks, world+edits, greedy mesher,
             physics, raycast, inventory, crafting, survival, gameplay rules, save format + migrations
```

**Decision — fewer packages than the initial sketch.** The brief suggested ~14 packages (voxel, terrain, physics,
inventory…). Those concerns are separate *modules* inside `game-core` instead, because they share hot-path data
and splitting them now would add build plumbing without benefit. Split out when a module gains its own consumers.

## The shared-simulation principle
`game-core` runs unchanged in the browser, in Web Workers and on the server. `rules.ts` (`tryBreak`, `tryPlace`,
`growCrops`) and `crafting.ts` are the single source of truth: single-player calls them directly; in multiplayer the
client calls them for instant feedback (prediction) and sends a request; the server calls the **same functions** to
validate and broadcasts the result, or sends `reject` + the true block/inventory to roll the client back.

## Voxel engine
- **Chunks:** 16×16 columns × 96 high, 1 byte/block (24 KB per chunk). Index `x + z*16 + y*256`.
- **Terrain:** seeded simplex fBm height + per-planet palettes, 3D-noise caves, hashed ores, cross-border trees.
  Deterministic → terrain is never saved or sent over the network; only **edits** are (`chunkKey → [index, id…]`).
- **Streaming:** `ChunkManager` requests chunks nearest-first within the preset radius (+1 ring for borders),
  unloads beyond radius+2, keeps a bounded number of jobs in flight per worker.
- **Meshing:** in workers. The main thread copies an 18×18×98 padded volume (chunk + neighbour border) and
  transfers it; the worker returns typed arrays (transferred, zero-copy). Greedy meshing merges faces with equal
  block id *and* equal per-vertex AO; three buckets: opaque (Lambert), translucent (water/glass/ice), emissive (lamps).
- **Rendering:** vertex colours × a 16×16 procedural detail texture (≈1 KB, no texture downloads), fog-hidden
  distance, Three.js frustum culling per chunk mesh, optional shadow map (High/Ultra).
- **LOD:** not yet — distant terrain is limited by view distance + fog. Planned (ROADMAP).

## Performance strategy (low-end first)
Presets in `apps/web/src/game/quality.ts`. Auto-detection picks **Low** for iPad/iPhone, touch devices, ≤4 cores,
≤4 GB RAM or software GPUs. Low = 3-chunk radius, pixel ratio ≤1, no shadows/clouds, 30 FPS cap, 1 worker.
`DynamicResolution` lowers render scale (to 50%) when FPS drops below 90% of target and raises it when there is headroom.
Particles use a fixed pool; no per-frame allocations in the hot loop. Pausing drops rendering to 4 FPS.
Measured in CI-like headless Chromium on Low: ~81 chunks resident, ~100k triangles, ~41 draw calls; world ready in ~1.2 s.

## Networking
JSON over WebSocket (`packages/shared/src/protocol.ts`), versioned by `PROTOCOL_VERSION`.
Server: 10 Hz player snapshots; client sends movement at 10 Hz. Validation: reach distance, block existence,
inventory ownership, "don't place inside a player", attachment, movement speed (teleports corrected),
token-bucket edit rate limit (12/s), message flood limit (40/s), 4 KB max message, name/chat sanitising,
optional origin allow-list, max 8 players/room, max rooms. Rooms persist edits + per-name inventories to JSON
with atomic rename; chunks with no nearby players are freed from memory.
Not yet: accounts/authentication (names are not identities), server-side survival stats, creatures in MP.

## Persistence
`WorldSave` v2 (`game-core/src/save.ts`). `migrateSave` upgrades any older version step by step and refuses newer
ones. When a save is migrated on load, the original is copied to the `backups` store first, so upgrades can never
destroy data. Writes are serialised; autosave every 30 s, on pause, tab hide and pagehide. Worlds can be exported to
/imported from `.galactic.json` files. Settings live in localStorage. The app requests persistent storage.

## PWA
`vite-plugin-pwa` (Workbox `generateSW`), `registerType: prompt` → the player chooses when to update (never mid-game
by surprise). Precaches only the app shell and game code (~1.1 MB). WebSocket/API paths are excluded from navigation
fallback and never cached. Manifest: standalone, any orientation, maskable icons, Apple touch icon, safe-area CSS.
