# Changelog

## 0.13.1 — Auto-jump fix
- **Auto-jump** now does a real jump (a smooth arc) when you walk into a one-block step. Before, it teleported you
  up a whole block in one frame, which made the camera snap.
- It no longer climbs low walls you are only walking alongside. It only triggers when you head into the step, the
  step is exactly one block high, and there is room to stand on top and head room to jump.
- Two-block walls are still never auto-climbed. Creatures keep their own step-up.

## 0.13.0 — The Galactic Codex
- New **GALACTIC CODEX** button on the title screen, a holographic in-game encyclopedia and beginner guide:
  - Home page with a turning holographic galaxy showing the real planets (tap one to read about it), an animated
    title, illustrated category cards, beginner-guide and reading progress rings, search, and a **START HERE** guide.
  - **Beginner's guide** in 11 steps with completion tracking.
  - **Story & Lore** built only from what's in the game. Unknown history (the ancient builders, where the rogue
    machines came from) is clearly marked **Planned**.
  - **Objectives:** the main path (Vex's missions) vs optional activities.
  - **Encyclopedia:** planets, creatures, droids, factions, weapons, vehicles, blocks and materials, technology,
    biomes, survival and a glossary. Stats are read live from the game data, so they stay correct.
  - Search, category filters, previous/next and arrow-key navigation, bookmarks, read/unread markers, glossary
    tooltips, and interactive diagrams (star map, tech tree, day/night, controls, explorer's loop).
  - Progress is saved on this device. Accounts don't sync it yet, because account sync currently covers game
    progression only.
  - Portraits of all 21 creatures and droids and landscapes of 6 planets, rendered from the game itself (~175 KB of
    WebP, lazy-loaded). The Codex code (~20 KB gzipped) only loads when the Codex is opened. No 3D models; the
    galaxy is a 2D canvas that follows the graphics quality and reduced-motion settings.

## 0.12.0 — Fish and new animals
- **Fish** (new "swimmer" brain): **minnows** school in lakes and seas (4 colours incl. a rare golden one) and dart
  away together when you swim close; **glowfin** glow in the shallows at night; **snappers** are toothy predators
  that bite players who swim near them (not players on the shore). Fish stay in the water, and one stranded on land
  (water mined away) flops and weakens. They spawn in open water at least 3 deep on Verdania and Thalassa.
- **Hopper** (long-eared, bounding, very shy) and **Shellback** (slow mossy-shelled grazer, rare teal variant).
- **Texture detail setting** (Settings → Graphics): **Classic 16×16**, **Sharp 24×24** (576 pixels per face: an
  edge-aware Scale3x pixel-art upscale) or **HD 576×576** (smooth upscale plus seamless per-material surface grain,
  e.g. stone and sand grain and wood streaks). HD uses about 110 MB of graphics memory, so it's PC only; tablets
  get Sharp at most. It applies when a world opens.
- **Raw Fish** and **Grilled Fish** (2× raw fish + coal at a Fabricator).
- New kinds are appended to the network order, so multiplayer and old saves are unaffected.

## 0.11.0 — 2026-12-01 — Graphics overhaul
Full details, measurements and screenshots list: `docs/GRAPHICS-OVERHAUL.md`.
- **Cinematic shader level** (above Ultra, never auto-selected): GTAO ambient occlusion, film lens (vignette, grain,
  edge fringing), stronger bloom and light shafts. New switches: Ambient occlusion, Film lens, Texture variation
  (Fancy+), Ships in the sky (Lite+).
- **Texture variation:** natural blocks are rotated, mirrored and tinted per block, so terrain no longer tiles.
- **New blocks:** Tech Panel, Light Strip (light source), Faction Banner (original emblem) and Framed Window, each
  with a recipe.
- **Sky:** each planet has a neighbouring giant (some ringed) and a second moon, a night-time nebula band, and twice
  as many coloured stars.
- **Water:** waterfalls with rushing foam, rain ripple rings, murky underwater fog, splashes when you jump in.
- **Combat FX:** travelling glowing energy bolts with trails, spark and smoke impacts, muzzle light.
- **Ships:** new "Corsair" player starship with exhaust plumes. An original "Bastion" carrier and "Dart" fighter
  flights now pass overhead.
- **New planets:** Pyra (volcanic, lava seas) and Thalassa (ocean archipelago), single-player and starship
  destinations. Multiplayer room planets are unchanged.
- **Title screen:** the new key art is the start screen, with working Play / Multiplayer / Settings / Skins /
  Credits / Quit buttons placed exactly over the painted ones, the real version number and a live player count
  from the multiplayer server. It adapts to iPad (4:3) and phones in portrait.
- **HUD:** minimap with creature markers, compass strip, sci-fi chips, per-planet loading screen.
- Fix: lava now counts as a surface for spawning, so spawns no longer land under lava seas.
- Performance: emulated-iPad defaults (Low + Lite) measure within ~3% of 0.10.

## 0.10.0 — 2026-12-01 — Living creatures and droids
- **16 creature kinds, every one with its own voxel model** (faces, glowing eyes/cores, plating, fur layers, joints, colour
  variants, rare variants), built as merged per-part meshes with shared cached geometry:
  - Upgraded: grazer, vulpin, scuttler, stalker, brute, warden, gun drone, and the Rollo, Tinker and Sentry droids.
  - New: **combat droid (trooper)**, **juggernaut** heavy battle droid, **village sentinel** security droid, **glider**
    (flying manta), **Mender** medical droid and **Porter** worker droid (the last two are craftable).
- **Procedural animation:** gaits per body type (quadruped, hexapod, biped, heavy, hover, roller, treads, manta), idle
  breathing, grazing, sleeping, looking at you and at nearby creatures, per-kind attacks (claw swipe, fist slam, rifle aim +
  recoil, shield + cannon, stun baton, claw snap), hit flinch + red flash, death animations (tip over / spark and power down).
  Distant creatures animate at reduced rates.
- **AI:** budgeted A* pathfinding around walls, wall avoidance, throttled line-of-sight perception, AI level of detail far
  from players, personalities (curious, shy, friendly, aggressive, territorial, cautious), herds that graze, sleep at night
  and stampede together, flocking gliders, territorial scuttlers, investigation of noises (gunfire, digging), pack alerts,
  patrols, revenge against creatures that attack them.
- **Combat:** troopers keep range, telegraph shots and roll aside when hit. Juggernauts block frontal hits, fire 3-shot bursts
  and stomp. Stalkers sidestep. Village sentinels defend villages and only turn on players who attack them. Coloured enemy bolts,
  health bars and floating damage numbers.
- **Droid jobs:** Rollo scouts ahead and reports hostiles, Tinker repairs droids, Mender heals you and your pets, Porter
  harvests ripe wheat and replants it. Sentry guards. Companions are knocked down to 1 health but never destroyed.
- **Spawning:** per-planet day/night tables, herds and squads, guards at structures (sentinels in villages, combat droids at
  crash sites, a juggernaut in pyramids, scuttlers in dungeons), rare variants (3%).
- **Audio:** original synthesised voices for every species and droid type (idle, alert, attack, hurt, death, footsteps),
  quieter with distance.
- **NPCs:** Vex and the captive get boots, gloves, knee pads and visor detail, idle breathing, head tracking, and a wave when
  you arrive.
- **Multiplayer:** server-authoritative as before. Protocol v5 adds creature health/variant, death/shield/repair effects,
  coloured bolts, noise reactions and droid harvesting. Fixed: death events from player hits were dropped between ticks.

## 0.9.0 — 2026-12-01 — Shader pack (Off / Lite / Fancy / Ultra)
Built on the existing Three.js r187 + WebGL 2 renderer (no engine change). Original shader code, with only the
free MIT-licensed Three.js add-ons. A separate **Shaders** menu in Settings has a level and a switch for each effect.
- **Lite** (default on iPad, phones and low-end PCs; no extra render passes): cinematic colour grading (filmic shoulder,
  contrast, saturation, split toning) as Three's custom tone mapping; warm golden sunlight and orange/violet sunsets;
  cool blue moonlit nights with a moon disc and moonlight; atmospheric fog with sun-tinted haze and low mist; sky-tinted
  ambient light and day/night exposure; water with wave normals, Fresnel sky reflections and sun glints; wet, shiny
  ground and puddles during rain; hotter, warmer glow from torches, crystals and lava; sunlight through leaves and natural
  colour variation in foliage; clouds on every preset (now one instanced draw call).
- **Fancy** (default on capable desktops): adds half-resolution bloom on an HDR buffer (8-bit fallback); soft sun **and**
  moon shadows (texel-snapped, so they don't shimmer); FXAA; light shafts toward the sun (off by default on touch devices).
- **Ultra**: adds procedurally generated normal, roughness and specular maps for every block (made from the pixel art,
  no downloads); a 4096 shadow map (2048 on tablets) covering a larger area; SMAA on desktop; a second high cloud layer and
  denser clouds; more detailed water waves.
- **Safety:** the post-processing code is downloaded only when Fancy/Ultra need it. Dynamic resolution stays on. A
  governor switches off the heaviest effect (light shafts → shadows → surface detail → bloom → enhanced clouds →
  anti-aliasing) if the frame rate stays low after resolution has already dropped to its minimum. Shader compile errors fall
  back to Off; post-processing failures fall back to direct rendering. The game never stops.
- **Lava:** new glowing lava pools in deep caves and on the floors of Rubra's ravines (2 damage every half second, also
  enforced by the server).
- **Fix:** the sky dome (sun disc, gradient, stars) was clipped by the camera's view distance on Low/Medium and never showed.

## 0.8.0 — 2026-11-30 — Caves, ravines and an offhand
- **About 9× more caves:** two networks of winding tunnels (wider than before), huge open caverns deep down, and cave
  entrances that break through to the surface (measured over a 128×128 area: about 17k → 160k blocks of cave space).
  Chunk generation time is unchanged.
- **Ravines:** long, narrow, V-shaped cuts 20–40 blocks deep, scattered across every planet. They keep away from structures
  and the spawn area. Trees don't float over them, and you never spawn in one.
- **Offhand (left hand):** a new slot. Press **F**, or tap the **L** slot on the hotbar, to swap hands. Use/place uses your right
  hand first, then your left hand if the right-hand item can't be placed (e.g. sword in the right, torches in the left). The
  left-hand item is shown on the left of the screen, a torch there still lights the area, and it works in multiplayer
  (new server `swap` message, which also fixes inventory rearranging being undone online).
  *Creative flight is now double-tap jump only; F used to toggle it.*

## 0.7.0 — 2026-11-30 — Structures and a game-mode switch
- **Game mode switch:** the pause menu now has Survival / Creative buttons (single-player). The choice is saved with the world.
  Multiplayer servers stay Survival.
- **Natural structures:** about half of all 64×64-block regions hold one, generated from the world seed (the same in
  single-player and on the server):
  - *Verdania*: cabins, villages (houses, well, paths, wheat farm), watchtowers with spiral stairs and a lookout, ruins, wells.
  - *Glacius*: igloos, snowy cabins, ice ruins and towers.
  - *Rubra*: desert pyramids with a treasure chamber, and crashed starships in craters.
  - *Umbra*: glowcap shrines and crashed ships.
  - *Everywhere*: buried dungeons marked by a torch and a stone cairn over a shaft.
  - **Loot chests** (break them to loot): bread, iron, torches, arrows, crystals, cells… and rare katanas, bows, photon sabers
    or a Rollo droid.
  - Trees and alien flora keep out of footprints. The spawn area stays clear. Existing worlds get structures too, but
    anything you built or dug is kept.

## 0.6.0 — 2026-11-30 — Crafting table, new weapons, companions, animation
- **Crafting Table + shaped crafting:** a 2×2 grid in your inventory and a 3×3 grid at a Crafting Table or Fabricator.
  Arrange items in a recipe's shape (mirrored shapes work too), or tap **Fill** in the recipe book (tabs: All, Can craft,
  Weapons, Food, Droids). The server checks table and Fabricator distance in multiplayer.
- **Weapons:** wooden, stone and iron swords, a katana, three Photon Sabers (azure, crimson and violet; they hum when swung),
  a bow with arrows, throwing kunai, a Pulse Pistol, a Scatter Cannon (6 pellets) and a Rail Sniper with a 4× scope
  (use/place to aim). They have their own 3D models, swing, recoil and draw animations, flying arrow and kunai visuals,
  original synthesised sounds and Suit Bay upgrades. They work in single-player and multiplayer.
- **Companions:** tame **vulpins** (a new fox-like critter) with meat, or grazers with wheat. The third treat always works.
  Build three original droids at a Fabricator: **Rollo** (a rolling scout that rams enemies), **Tinker** (repairs your health)
  and **Sentry** (a hovering guard that zaps enemies). Companions follow you, fight hostiles, catch up if you get far away,
  and stay or follow when you use/place on them. You can have up to 4, and they're saved with single-player worlds.
  Multiplayer works too, but there they aren't saved: when you leave, droids go back into your inventory and pets go back to the wild.
- **Torches and held light:** craft 4 torches from coal on top of a stick and place them on solid ground (block light 14, flickering
  flame). Holding a torch, Star Lamp, photon saber, energy blade or glowing crystal lights the area around you in that item's
  colour. The effect is strongest at night and in caves.
- **Creative catalogue** now sits at the top of the inventory in Creative mode, with search, category tabs and its own scroll box.
- **Food:** apples (from leaves), raw meat (from grazers and vulpins) and Grilled Steak (cooked at a Fabricator).
- **Item art:** every non-block item has a 16×16 pixel-art sprite with an outline, used for icons and as a 3D held item.
  The new Star Crystal is a faceted cluster.
- **Textures:** clumpy noise-based terrain instead of speckle, cracked stone, bevelled cobblestone, bark ridges, leaves with
  see-through gaps, plank grain and nails, ore clumps with rims and highlights, grass fringe with a shadow line, rippled sand.
- **Animation:** scrolling, rippling water with a swell and moving glints; grass, flowers, crops and leaves sway in gusty
  wind; glowing blocks pulse; creatures walk with stride, bob, breathe, look around and wag tails (faster when tamed);
  held items bob, raise when switched, and animate per weapon style.

## 0.5.0 — 2026-11-30 — Visual overhaul
- **Pixel-art block textures:** 46 original 16×16 textures (grass with dirt sides, bark & log rings, planks, cobble, ores,
  sand, water, glass, sci-fi panels, glowcaps, ember crystals…) drawn procedurally at start-up into one GPU texture array
  (~47 KB, no downloads); world-aligned UVs so textures stay upright and tile per block; textured inventory icons.
- **Sky & atmosphere:** gradient sky dome with sun disc and glow, warm sunrise/sunset, fog matched to the horizon haze,
  chunky shaded 3D clouds, planet-tinted ambient light; more vivid skies (coral Rubra, lavender Umbra, deeper Verdania blue).
- **Ground cover:** tall grass and two kinds of flowers on grassy terrain.
- **Weapons:** detailed first-person Plasma Blaster and Arc Rifle models with glowing emblems and coils.

## 0.4.0 — 2026-11-30 — Squad play, citadels, labs, boss intros, controllers
- **Multiplayer progression:** XP, Explorer Rank, ability ranks (1–3), weapon upgrades and credits are saved per account on the
  server (PostgreSQL/Neon) and used by server-side combat. Guests keep progress until the server restarts.
- **Squad operations:** all six operation types in multiplayer — launched from the pause menu or Vex, shared by the room,
  waves scale with squad size, every member rewarded, rescue escort and boss HP synced.
- **Citadel siege:** Elite assaults raise a massive 3-tier enemy citadel; destroy its three power cores under fire.
- **Research complex:** walk-in lab with a lit corridor, four rooms, supply crates (loot) and a holding cell (rescues).
- **Cinematic boss intros** with letterbox, orbiting camera, title card and an original sting; boss health bar.
- **Gamepad support** (standard mapping) for movement, look, combat, abilities, hotbar, inventory, pause and Suit Bay.
- Protocol v4.

## 0.3.0 — 2026-11-30 — Exosuit combat (new design direction)
Original systems inspired by fast futuristic action games — no copied names, characters, assets or story.
Tested in desktop Chromium + emulated iPad and against PostgreSQL 16; **not yet on a real iPad**.
- **Exosuits:** Striker, Nightveil, Bulwark, Aegis — stats, passives, colours, 3 helmet styles, class silhouettes; Suit Bay.
- **Abilities:** Phase Dash, Veil, Barrier, Seismic Slam, Blink, Pulse Wave, Restore Field — energy, cooldowns, ranks 1–3.
- **Shields & armour**, energy HUD, ability bar (tappable on touch), XP/Explorer Rank, ability points.
- **Parkour:** double/triple jump, wall run with kick-off, slide (C / ⤵) and slide-jump, climb & mantle, air dash.
- **Enemies:** gun drones with projectiles, charging brutes with a telegraph & stun window, Warden phase 2; mixed night spawns.
- **Weapons:** Arc Rifle, weapon upgrades (Mk1–Mk6), first-person weapon models, impact effects.
- **Operations:** assault, rescue (escort), survival, reactor defence, survey, Warden hunt — optional & abandonable,
  with fortress/lab/reactor/arena sites, waypoint marker and scaled rewards. Rare materials: Plasteel, Neuro Cores, Rift Shards.
- **Worlds:** glowcap mushroom forests (Umbra), ember-crystal rock spires (Rubra), ice spikes (Glacius); new glowing blocks.
- **Multiplayer:** server-validated abilities, shields, Veil vs creatures, ally healing, suit looks and ability effects synced.
- Save format v4 (progression) with migration from v1–v3. Protocol v3.
- Tests: 87 unit/integration (incl. PostgreSQL) · 9 browser tests · scripted multiplayer exosuit check · iPad-profile perf.

## 0.2.0 — 2026-11-30 — iPad readiness, persistence, lighting, LOD, combat, missions, space
Built and tested in a cloud Linux container: desktop Chromium + emulated iPad (Playwright), unit/integration tests,
and a real PostgreSQL 16. **Not yet tested on a real iPad or in Safari.**

### Fixed (see docs/AUDIT.md)
- Touch: hotbar was unreachable under the touch-control layer; iOS pinch/double-tap zoom during play; portrait layout overlap.
- Returning to the app after backgrounding left the game paused without a menu (looked frozen).
- Third-person block targeting did not match the crosshair.
- Spawn search no longer generates chunks on the main thread; spawning inside trees/terrain is corrected.
- `Inventory.load()` always resized to 36 slots (broke dry-run checks).
- Multiplayer progress was lost when the free server slept/restarted.

### Added
- **Persistence & accounts:** PostgreSQL (Neon) store with migrations and 5 s write-through (survives `kill -9`);
  accounts (scrypt), session tokens (hashed), friends, online presence and "join friend"; guests labelled.
- **Graphics:** sky + block light propagation (dark caves, Star Lamps, glowing ore), distant-terrain LOD horizon.
- **Movement:** jump buffering, coyote time, sprint FOV kick.
- **AI & combat:** shared creature AI (line of sight, pack alerts, flanking, retreat, hazard avoidance), stalkers,
  Crystal Warden boss, Energy Blade, Plasma Blaster + Energy Cells, tracers.
- **Multiplayer:** server-simulated creatures, combat, survival stats, death/respawn, day/night, farming/crop growth,
  player-to-player trading (atomic swaps).
- **Missions & NPC:** Quartermaster Vex and a starter outpost, 6 chained missions, credits, buy/sell trading.
- **Space:** starship (craft/deploy/board/fly/land), orbit star map, interplanetary jumps with per-planet saves,
  Helios Station.
- Save format v3 (missions, credits, outpost, ship, multi-planet) with migration from v1/v2.
- CI workflow (GitHub Actions), iPad test checklist, `.env.example` files.

### Test totals
63 unit/integration tests (incl. 4 PostgreSQL store tests) · 8 Playwright browser tests (desktop + emulated iPad) ·
scripted two-browser multiplayer checks (sync, cheats, creatures, trading, accounts/friends) · crash-recovery test.

## 0.1.0 — 2026-11-30 — First playable prototype
- Core simulation, web client, PWA, authoritative multiplayer server, local saves; 26 unit + 6 browser tests.
