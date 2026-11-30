# Roadmap

Legend: ✅ done & tested · 🟡 partial / prototype · ⬜ not started. "Tested" = unit/e2e tests or verified in a browser;
**no real-device (iPad) testing has been done yet.**

## Phase 1 — Foundation
✅ Monorepo, React/Vite/TS app · ✅ Three.js rendering (WebGL 2) · ✅ Movement, physics (custom voxel AABB) ·
✅ First/third-person cameras · ✅ Voxel terrain · ✅ Place/break · ✅ Multiplayer architecture (authoritative) ·
✅ Local saving · ✅ Main menu
*Decision:* Rapier is not used for the player — voxel AABB collision is smaller, faster and deterministic for the
server. Rapier remains the plan for vehicles/rigid bodies (Phase 5).

## Phase 2 — Voxel world
✅ Chunk generation in workers · ✅ Terrain + caves + ores + trees · ✅ Mining · ✅ Building · ✅ Inventory · ✅ Hotbar ·
✅ Save/load, migrations, backups, export/import · ⬜ LOD for distant chunks · ⬜ Vertical chunk sections (taller worlds)

## Phase 3 — Survival & crafting
✅ Recipes + Fabricator station · ✅ Resources · ✅ Health / hunger / stamina · ✅ Farming · 🟡 Creatures (2 types, simple AI,
single-player only) · ✅ Creative mode · ⬜ Tool durability · ⬜ Smelting UI / furnaces · ⬜ Armour

## Phase 4 — Graphics & atmosphere
🟡 Lighting (hemisphere + sun, AO, day/night) · 🟡 Shadows (High/Ultra) · 🟡 Weather (rain/snow) · 🟡 Animations (avatar,
creatures) · 🟡 Sound effects (synthesised) · 🟡 Particles · ⬜ PBR materials/textures (optional, High+) · ⬜ Music ·
⬜ Block light propagation (lamps lighting caves) · ⬜ Water animation · ⬜ WebGPU path

## Phase 5 — Galactic exploration
🟡 Multiple planets (4, chosen per world) · ⬜ Spacecraft · ⬜ Space travel · ⬜ Landing/takeoff · ⬜ Space stations ·
⬜ Exploration systems (scanner, map, waypoints)

## Phase 6 — Combat & AI
🟡 Melee + hostile creatures · ⬜ Weapons · ⬜ NPCs · ⬜ Missions/quests · ⬜ Bosses · ⬜ Pathfinding AI

## Phase 7 — Multiplayer expansion
✅ Shared worlds · ✅ Chat · ✅ Player sync · ✅ Server crafting/eating · 🟡 Multiplayer persistence (JSON file; ephemeral on
free Render) · ⬜ Accounts/auth · ⬜ Friends · ⬜ Trading · ⬜ Postgres (Neon free) · ⬜ Server-side vitals & creatures ·
⬜ Multiple server instances/scaling

## Phase 8 — Complete experience
🟡 Security (validation, rate limits, headers) · 🟡 Accessibility (ARIA, focus styles, UI scale, reduced motion) ·
🟡 Mobile (touch UI, presets — **real iPad untested**) · 🟡 PWA (install/offline/update tested in emulation only) ·
🟡 Error handling (WebGL loss, save failure, reconnect) · ⬜ Cross-browser on real Safari/Firefox · ⬜ Release

## Next up (in order)
1. **Real iPad 10th gen Safari test pass** (performance, touch, PWA install/offline/update) and fixes.
2. Deploy: GitHub → Cloudflare Pages + Render (needs your free accounts).
3. Block light propagation + LOD; tool durability; furnace.
4. Spacecraft (Rapier), planet travel between worlds in one save (save format v3).
5. Accounts + Neon Postgres for durable multiplayer.
