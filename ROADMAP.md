# Roadmap

Legend: ✅ done & tested · 🟡 partial / prototype · ⬜ not started.
"Tested" = unit/integration tests or verified in desktop Chromium / emulated iPad.
**No real-device (iPad / Safari) testing has been done yet** — that is the top priority (docs/IPAD-TESTING.md).

## Phase 1 — Foundation
✅ Monorepo · ✅ Three.js/WebGL 2 · ✅ Movement & voxel physics · ✅ First/third person · ✅ Voxel terrain ·
✅ Place/break · ✅ Authoritative multiplayer · ✅ Local saving · ✅ Main menu

## Phase 2 — Voxel world
✅ Worker generation · ✅ Terrain/caves/ores/trees · ✅ Mining/building · ✅ Inventory/hotbar ·
✅ Save/load, migrations (v3), backups, export/import · ✅ **Distant-terrain LOD** · ⬜ Taller worlds (vertical sections)

## Phase 3 — Survival & crafting
✅ 17 recipes + Fabricator · ✅ Health/hunger/stamina · ✅ Farming (single- and multiplayer) · ✅ Creatures (4 kinds,
single- and multiplayer) · ✅ Creative mode · ⬜ Tool durability · ⬜ Furnace UI · ⬜ Armour

## Phase 4 — Graphics & atmosphere
✅ **Sky + block light, lamp-lit caves** · 🟡 Shadows (High/Ultra) · 🟡 Weather (rain/snow) · 🟡 Animations ·
🟡 Synthesised SFX · 🟡 Particles · ⬜ PBR textures (optional, High+) · ⬜ Music · ⬜ Water animation · ⬜ WebGPU path

## Phase 5 — Galactic exploration
✅ 4 planets · ✅ **Starship** (craft/deploy/board/fly/land) · ✅ **Orbit star map & interplanetary jumps** with per-planet
saves · ✅ **Helios Station** · 🟡 Exploration systems (no scanner/map/waypoints yet) · ⬜ Ships & travel in multiplayer

## Phase 6 — Combat & AI
✅ Melee + Energy Blade · ✅ Plasma Blaster (ranged, ammo) · ✅ Smarter enemies (line of sight, pack alerts,
flanking, retreat, cliff/water avoidance) · ✅ NPC quest giver & trader (Quartermaster Vex) · ✅ 6 missions ·
✅ Boss (Crystal Warden) · 🟡 NPCs are single-player only · ⬜ Missions in multiplayer · ⬜ Path-finding around large obstacles

## Phase 7 — Multiplayer expansion
✅ Shared worlds · ✅ Chat · ✅ Player sync · ✅ Server crafting/eating/combat/vitals/farming/creatures/day-night ·
✅ **Accounts** (scrypt, hashed tokens) · ✅ **Friends + join friend** · ✅ **Player trading** (atomic) ·
✅ **PostgreSQL/Neon persistence** with write-through (crash-tested) · ⬜ Multiple server instances / scaling ·
⬜ Password reset (needs e-mail — deliberately not added: would need a paid/limited service)

## Phase 8 — Complete experience
🟡 Security (validation, rate limits, hashed credentials, headers, CORS) · 🟡 Accessibility (ARIA, focus styles, UI scale,
reduced motion) · 🟡 Mobile (touch, portrait/landscape, presets — **real iPad untested**) · 🟡 PWA (install/offline/update
tested in emulation only) · 🟡 Error handling · ✅ CI workflow · ⬜ Real Safari/Firefox testing · ⬜ Release

## Next up (in order)
1. **Real iPad 10th gen Safari pass** (docs/IPAD-TESTING.md) and fix what it finds.
2. Deploy (needs your free accounts): GitHub → Neon → Render → Cloudflare Pages.
3. Missions/NPCs and starships in multiplayer.
4. Tool durability, furnace UI, armour; exploration scanner + waypoints.
5. Music and water animation; optional textures on High/Ultra.
