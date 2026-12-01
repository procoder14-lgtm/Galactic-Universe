# Graphics overhaul — inventory, roadmap and progress

The progress log is kept here so the work can resume at any point. Status: ✅ done and tested · 🟡 partial · ⬜ not started.

## 1. Inventory (before this overhaul, v0.10)
| System | Where | State |
|---|---|---|
| Block textures | `apps/web/src/game/blockTextures.ts`, `packages/shared/src/textures.ts` | 59 procedural 16×16 layers in one `DataArrayTexture` (no downloads) |
| Surface maps (normal / roughness / specular) | `shaders/surface.ts` | Generated from the albedo; Ultra only |
| Voxel material | `lighting.ts` | Lambert + `onBeforeCompile`: baked sky/block light, AO, wind, water, wet, glow, foliage, fog |
| Shader pack | `shaders/*` | Off / Lite / Fancy / Ultra, per-effect switches, governor, fallbacks |
| Post-processing | `shaders/post.ts` | Lazy-loaded: light shafts, ½-res bloom, OutputPass grading, FXAA/SMAA |
| Sky | `effects.ts` (`Sky`) | Gradient dome, sun, moon, stars, instanced voxel clouds (two layers on Ultra) |
| Weather / particles / VFX | `effects.ts`, `vfx.ts` | Rain/snow points, block particles, bursts, rings, tracers |
| Creatures & droids | `creatures/*` | 16 voxel rigs, procedural animation, LOD |
| Player / NPC | `avatar.ts` | Box avatar with suit classes and helmets |
| Held items | `viewmodel.ts`, `itemSprites.ts` | Bespoke weapon models + extruded pixel sprites |
| Ship | `ship.ts` | Simple box ship |
| HUD / menus | `apps/web/src/ui/*`, `styles.css` | React + CSS |

**Licensing:** everything is original and generated in code. No external assets, so no licences to track. If CC0 assets are
added later, record them in `apps/web/public/LICENSES.md`.

**Hard limits:** WebGL 2 forward renderer. The iPad 10 (A14, 4 GB) default is Low + Lite. Any full-screen pass must be optional
and reduced resolution. There is no depth-prepass in Lite, so effects that need depth (SSAO, depth-based water colour, SSR) are
limited to Cinematic.

## 2. Roadmap and progress
| Phase | Item | Status |
|---|---|---|
| 1 Textures | Per-block texture variation (rotation / mirroring / tint by world position) | see log |
| 1 Textures | New tech blocks: tech panel, light strip, faction banner (original emblem), framed window | see log |
| 2 Lighting | **Cinematic** level: GTAO ambient occlusion, vignette, film grain, stronger rays and bloom | see log |
| 3 Water/sky | Waterfall flow on vertical water faces, underwater tint, entry splashes | see log |
| 3 Water/sky | Sky bodies: ringed planet, moons, nebula band, richer starfield | see log |
| 5 Combat FX | Impact sparks + smoke, glowing beam tracers, muzzle light | see log |
| 6 Structures/vehicles | Starship model upgrade + engine glow; ambient sky traffic (original capital ship + fighters); tech blocks in structures | see log |
| 7 Planets | New volcanic planet (Pyra) and ocean planet (Thalassa) | see log |
| 9 UI | Minimap with compass, sci-fi HUD styling, loading screen | see log |
| 10 | Perf, tests, screenshots, deploy | see log |

## 3. Log
(newest last)

### Phase 1: textures ✅
- **Texture variation** (`FX_VARIATION`, switch "Texture variation"; moved to Fancy in Phase 10 for performance): 19 natural textures (grass, dirt, stone,
  sand, ores, snow, moss, leaves, ice…) are rotated 0/90/180/270° on tops, mirrored on sides and brightness-tinted ±6%
  per block from a world-position hash. Sampling uses `textureGrad` with the same transform, so mip selection has no seams.
  This costs nothing extra: one hash and one bitmask lookup per fragment.
- **New blocks** (ids 45–48): Tech Panel, Light Strip (emits light 12), Faction Banner (original crimson-and-gold
  eight-point star emblem; no existing franchise insignia), Framed Window (translucent). Each has an item, a recipe and a
  pixel texture. Old saves are unaffected because the new ids are only appended.
- Verified: typecheck, lint, 126 vitest (including recipe uniqueness), build, and a screenshot comparison with
  variation on and off (`vary-off.png` / `vary-on.png`). No shader errors.

### Phase 2: Cinematic level ✅
- New shader level **Cinematic** (above Ultra; never auto-selected). It includes everything in Ultra plus:
  - **Ambient occlusion (GTAO)** from `three/addons` (`GTAOPass`), with 16 samples on desktop, or half-resolution and
    8 samples on touch devices. The sky dome and clouds (`userData.noAO`) are hidden from the AO pre-pass so cloud
    undersides don't go grey.
  - **Film lens** (original shader, runs last): vignette, fine animated grain and slight chromatic fringing at the edges.
  - Bloom ×1.3 with a wider radius and lower threshold; light shafts at 0.75 instead of 0.55; 4096 shadow map on
    desktop (as on Ultra).
- New individual switches: "Ambient occlusion (GTAO)" and "Film lens". When frames drop, the governor switches AO off first.
- `atLeast(level, min)` helper; unit tests cover Cinematic features and confirm it is never recommended automatically.
- Screenshots: `cine-ultra.png` vs `cine-cinematic.png`. No shader errors.

### Phase 3: water and sky ✅
- **Sky bodies** (with the Lite "sky" effect, drawn analytically in the dome shader with no textures). Each planet
  has a big neighbour with its own colours and size, and some have rings: Verdania a ringed amber giant, Rubra a blue
  world, Glacius a large ringed gold giant, Umbra a small ringed teal planet. Each also has a small cratered second
  moon. By day the giant adds light like a pale daytime moon; at night it covers the stars. A **nebula band** (3-octave
  value noise along a great circle, with per-planet colours) shows only at night and is skipped where it's empty.
  The **starfield** grows from 700 to 1,400 stars, with star-temperature colours and a faint-to-bright distribution.
- **Waterfalls:** vertical water faces scroll downward quickly and get rushing foam streaks.
- **Rain on water:** expanding ripple rings, one per cell with a random phase, that also bend the reflection normal.
  They cost nothing in dry weather because the branch depends only on a uniform.
- **Under water:** short blue-green fog that darkens with depth and at night; sky dome and clouds hidden.
- **Entry splash:** spray particles plus a ripple ring, scaled with fall speed, alongside the existing splash sound.
- Screenshots: `sky-day.png`, `sky-night.png`, `water-rain.png`, `water-fall.png`, `water-under.png`. No console errors.

### Phase 5: combat effects ✅
- **Energy bolts** (`Vfx.beam`): with any shader level above Off, player and enemy shots are now a travelling glowing
  bolt (a white-hot core inside a coloured sheath, which bloom picks up) at 160 blocks/s, followed by a thin fading
  trail. Sniper shots are twice as thick. With shaders Off, the original 1-pixel tracer is kept as the cheap fallback.
- **Impacts** (`Vfx.impact`): spark spray with gravity, a white flash and a small lit smoke puff that rises and fades.
- **Muzzle light:** for 70 ms each shot lights the surroundings in the weapon's colour. This reuses the held-light
  uniform, so no new Three.js lights are added and no shaders recompile.
- Screenshot: `combat-beams.png` (red, cyan and violet bolts with trails, plus an impact). No console errors.

### Phase 6: ships and sky traffic ✅ (structures: deliberately not changed)
- **Player starship** (`ship.ts`) rebuilt as the original "Corsair" class: layered hull with panel seams, framed
  canopy, side intakes, nose sensor and warning chevrons, wing stripes, red/green nav lights, wing-root cannons, twin
  angled tail fins, nozzle rings, and additive exhaust plumes pivoted at the nozzles that stretch with throttle. The
  collision box is unchanged. All boxes share one geometry.
- **Ambient sky traffic** (`skyTraffic.ts`, new Lite switch "Ships in the sky"; off on stations):
  - The "Bastion" carrier (about 110 blocks: armoured spine, split prow, dorsal command towers, three-engine stern,
    window strips) drifts across the sky every 2.5–6 minutes.
  - "Dart" fighters (slim pod, forward-swept blade wings) streak past in V-formations of 2–4.
  - Each model is merged into one geometry with baked face shading and haze, plus one glow mesh, so a pass costs about
    2 draw calls per ship. Hulls dim at night; engines and windows stay lit.
  - Purely decorative and client-side (not networked).
  - Both designs are original and are not copies of any film or franchise ship.
- **Tech blocks in structures:** not done on purpose. Adding them to world generation would change terrain in areas
  players have already explored (saves store edits, not chunks), which breaks "preserve world generation". The blocks
  are craftable and available in creative instead.
- Screenshots: `ship-day.png`, `traffic-carrier.png`, `traffic-fighters.png`.

### Phase 7: new planets ✅
- **Pyra:** a volcanic world of basalt ridges and glowing **lava seas** (lava is the planet's liquid, so seas glow,
  light the area at level 15 and burn). Red-orange sky, 1.1× gravity. Wrecks, ruins, shrines and dungeons. Tougher
  spawns (troopers, drones, juggernauts by day; stalkers and brutes at night). Rust-coloured scuttler and glider variants.
- **Thalassa:** an ocean planet; base height 27 is below sea level 32, so most of the surface is turquoise sea with
  sandy, grassy islands. Cabins, a rare village, towers and wells. Grazers, gliders and vulpins.
- Both appear in the new-world planet picker (with menu swatches), on the star map (orbits 2.2 and 8.6) and as
  starship destinations. Each has its own sky body (Pyra a grey cratered moon, Thalassa a ringed sand-gold giant).
- Fix found by the new test: `World.surfaceY` now treats the top of lava as the surface, and `findSpawn` rejects
  lava. Before, a lava-sea column reported the seabed as its surface.
- **Multiplayer:** the server picks each room's planet by hashing the room name across a fixed list, so adding planets
  there would move existing rooms. That list is unchanged; Pyra and Thalassa are single-player planets for now.
- Tests: `planets.test.ts` (lava seas without water, mostly-ocean Thalassa, dry spawn, spawn tables). 128/128 pass.
- Screenshots: `planet-pyra-0.4.png`, `planet-pyra-0.02.png`, `planet-thalassa-0.38.png`.

### Phase 9: HUD ✅ (loading screen 🟡 not visually verified)
- **Minimap** (`ui/Minimap.tsx`, 2D canvas, no WebGL cost): north-up, 64×64 blocks with relief shading. Markers show
  hostiles (red), pets and droids (green), animals (cream) and other players (cyan), plus a heading arrow. The terrain
  layer (4,096 column scans) is redrawn only after moving 3+ blocks; markers and heading update about 6×/s. Settings
  toggle: "Minimap and compass" (on by default). On touch devices it sits below the touch buttons.
- **Compass strip** at top centre, showing N/E/S/W and 15° ticks with a heading marker.
- **Sci-fi HUD:** chips with angled corners and a cyan accent edge; hotbar glow; the operation tracker, boss bar and
  toasts move to make room for the map.
- **Loading screen:** a turning planet in each world's colours (all 6 planets), orbit ring, title and percentage;
  honours `prefers-reduced-motion`. Not visually verified yet: loading finished before the screenshot could be taken.
- Screenshots: `hud-desktop.png`, `hud-ipad.png` (emulated iPad, touch layout).

### Phase 10: performance and verification ✅ (real-device checks still outstanding)
- **Regression found and fixed:** the first measurement showed emulated iPad defaults (Low + Lite) dropping from
  ~12.6 to ~7.9 FPS on the software renderer. Toggling features one at a time traced it to per-block texture rotation:
  `textureGrad` with explicit derivatives costs about 25–30% there. Two fixes:
  1. `textureGrad` now runs only when variation is on; otherwise the shader uses plain `texture()` as before.
  2. "Texture variation" moved from Lite to **Fancy**, so iPad and low-end defaults don't pay for it.
- **Before/after (same seed, same emulated iPad, software GPU, 6-second runs):**

  | Build | FPS | p95 frame time | Draw calls |
  |---|---|---|---|
  | 0.10 | 13.0 / 13.2 | 103 / 93 ms | 54 |
  | 0.11 | 12.3 / 13.0 | 104 / 97 ms | 56 (+2: carrier passing overhead) |

  Heap is unchanged (~35–37 MB).
- Desktop Fancy on the software renderer: 2.8 → 2.5 FPS. Fancy now includes texture variation. Software-GPU numbers
  for heavy levels say little about real GPUs.
- **Checks:** `pnpm typecheck` ✅ · `pnpm lint` ✅ · `pnpm test` 128/128 ✅ (with Postgres) ·
  `pnpm test:e2e -- --trace off` 11/11 ✅ · no console or shader errors in any screenshot run.
- **Not verified:** a real iPad 10 (Safari) and real desktop GPUs, especially Cinematic GTAO cost. Bisecting also
  showed traffic, minimap and sky bodies within run-to-run noise on the software renderer.

### Ultra Pro Max ✅ (own section in Settings; never automatic)
- **Mirror-like water** (`shaders/reflection.ts`): the scene is rendered a second time from a camera mirrored in
  the sea plane (y = 33), at half resolution (0.35× on touch), with an oblique near plane so nothing under the water
  leaks in. Sea-level water samples it through a projective matrix and ripples it with the wave normal. Hands and
  items are hidden in that pass, and water discards itself. It's skipped under water, on stations, and on planets
  whose liquid isn't water. If it fails, the effect switches itself off.
- **Golden-hour sky:** painted fbm cloud banks in the sky dome, gold on the sun side with lavender bellies at sunset
  and dark at night. Block clouds are hidden, and planets and moons draw 1.9× larger.
- **Grade:** extra saturation, warm highlights and teal shadows in the lens pass; bloom ×1.4 with a wider radius;
  light shafts at 0.9.
- When frames drop, the governor switches reflections off first. The e2e test switches Ultra Pro Max on and off in
  game with no errors.
- Screenshots: `upm-ultra-0.74.png` vs `upm-max-0.74.png`.
