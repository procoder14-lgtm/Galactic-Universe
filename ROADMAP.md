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
🟡 Synthesised SFX · 🟡 Particles · ⬜ PBR textures (optional, High+) · ⬜ Music · ✅ Water animation · ⬜ WebGPU path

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
✅ **Server-side account progression** (XP, Explorer Rank, ability ranks, weapon upgrades, credits — saved per account,
used by server combat) · ✅ **Squad operations** in multiplayer (one per room, shared waves scaled by squad size, everyone rewarded) ·
✅ **Walk-in research complex** (corridor, 4 rooms, lit interior, supply crates, holding cell) · ✅ **Massive enemy citadel**
(3 tiers, ~45 blocks tall, ramps, spire) with a **siege** objective (destroy 3 power cores) on Elite assaults ·
✅ **Cinematic boss intros** (letterbox, orbiting camera with collision, title card, original sting; skippable) + boss health bar ·
✅ **Gamepad support** (standard mapping; Xbox/PlayStation/MFi) — tested with a simulated controller, **not a physical one** ·
⬜ Gamepad navigation inside menus (menus still need touch/mouse except Start/B) · ⬜ Squad versions of Vex's story missions

## Phase 10 — Block-game feel (v0.6)
✅ Crafting Table with shaped 2×2 / 3×3 grid crafting + recipe book · ✅ Swords, katana, photon sabers, bow & arrows, kunai,
pulse pistol, scatter cannon, rail sniper with scope · ✅ Pixel-art item sprites and 3D held items · ✅ Apples, meat and steak ·
✅ Taming (vulpins, grazers) and three original companion droids · ✅ Water, foliage and creature animation ·
🟡 Companions in multiplayer are not saved · ⬜ Drag-and-drop between inventory slots (tap-to-move works) · ⬜ Pet breeding

## Phase 11 — World (v0.7)
✅ In-game Survival/Creative switch · ✅ Natural structures on every planet with loot chests ·
⬜ Chests you can store items in · ⬜ Villagers / traders in villages · ⬜ Structures on the distant-terrain LOD

## Phase 12 — Shader pack (v0.9)
✅ Off/Lite/Fancy/Ultra levels with per-effect switches · ✅ Grading, sun/sunset/night lighting, fog, sky, water, wet, glow,
foliage · ✅ Bloom, soft shadows, FXAA/SMAA, light shafts · ✅ Procedural normal/roughness/specular maps · ✅ Governor + fallbacks ·
⬜ **Real iPad/Safari measurement of each level** (only emulated / software-GPU tests so far) · ⬜ Cascaded shadows ·
⬜ Water depth tint & shoreline foam (needs a depth pass)

## Phase 13 — Living world (v0.10)
✅ 16 creature/droid kinds with individual voxel models · ✅ Procedural animation + death animations · ✅ Pathfinding, perception,
personalities, herds/flocks/squads, territory, patrols, noise · ✅ Droid roles (scout, repair, medical, worker, security, combat,
heavy) · ✅ Structure guards and biome spawning · ✅ Creature audio · ⬜ Hand-made Blender/Blockbench models (glTF) as optional
High/Ultra upgrade · ⬜ Creature-vs-creature hunting (vulpins hunting) · ⬜ Taming in more species

## Phase 8 — Complete experience
🟡 Security (validation, rate limits, hashed credentials, headers, CORS) · 🟡 Accessibility (ARIA, focus styles, UI scale,
reduced motion) · 🟡 Mobile (touch, portrait/landscape, presets — **real iPad untested**) · 🟡 PWA (install/offline/update
tested in emulation only) · 🟡 Error handling · ✅ CI workflow · ⬜ Real Safari/Firefox testing · ⬜ Release

## Next up (in order)
1. **Real iPad 10th gen Safari pass** (docs/IPAD-TESTING.md) — now also: ability buttons, slide, wall-run feel on touch.
2. Deploy (needs your free accounts): GitHub → Neon → Render → Cloudflare Pages.
3. Missions/NPCs and starships in multiplayer; gamepad menu navigation; real-controller test.
4. Tool durability, furnace UI, armour; exploration scanner + waypoints.
5. Music; optional higher-resolution textures on High/Ultra.
