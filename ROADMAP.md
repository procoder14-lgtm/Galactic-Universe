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

## Phase 9 — Exosuit combat (new direction: fast futuristic action, original designs)
✅ **4 exosuits** (Striker/Assault, Nightveil/Stealth, Bulwark/Tank, Aegis/Support) with stats, passives, 3 abilities each ·
✅ **7 abilities** (Phase Dash, Veil, Barrier, Seismic Slam, Blink, Pulse Wave, Restore Field) with energy, cooldowns, 3 ranks ·
✅ Shields + armour damage pipeline · ✅ **Parkour**: double/triple jump, wall run + kick-off, slide + slide-jump, climb/mantle, air dash ·
✅ New enemies: gun **drones** (projectiles, strafing), **brutes** (telegraphed charge, stun window), Warden phase 2 ·
✅ Arc Rifle, weapon upgrades Mk1–Mk6, first-person weapon models · ✅ **Operations**: assault, rescue, survival, defence,
survey (exploration), boss — optional, abandonable · ✅ **Progression**: Explorer Rank, ability points, suit unlocks, rare drops ·
✅ **Suit Bay** customisation (colours, 3 helmets, per-class silhouettes) · ✅ Alien flora (glowcaps, ember spires, ice spikes) ·
✅ Multiplayer: server-validated abilities/shields/veil, suit looks & effects synced ·
🟡 Multiplayer ability ranks are fixed at rank 1 (no server-side progression yet) · ⬜ Operations in multiplayer (squad ops) ·
⬜ Laboratories as explorable interiors · ⬜ Massive enemy structures (dreadnought-scale) · ⬜ Cinematic boss intros ·
⬜ Gamepad support

## Phase 8 — Complete experience
🟡 Security (validation, rate limits, hashed credentials, headers, CORS) · 🟡 Accessibility (ARIA, focus styles, UI scale,
reduced motion) · 🟡 Mobile (touch, portrait/landscape, presets — **real iPad untested**) · 🟡 PWA (install/offline/update
tested in emulation only) · 🟡 Error handling · ✅ CI workflow · ⬜ Real Safari/Firefox testing · ⬜ Release

## Next up (in order)
1. **Real iPad 10th gen Safari pass** (docs/IPAD-TESTING.md) — now also: ability buttons, slide, wall-run feel on touch.
2. Deploy (needs your free accounts): GitHub → Neon → Render → Cloudflare Pages.
3. Squad operations, missions/NPCs and starships in multiplayer; server-side progression for accounts.
4. Tool durability, furnace UI, armour; exploration scanner + waypoints.
5. Music and water animation; optional textures on High/Ultra.
