# GALACTIC UNIVERSE

A browser-based voxel sandbox across a connected galaxy: mine, build, craft, survive, and explore
alien planets — on desktop, iPad and phones, installable as an app (PWA), playable offline in single-player,
with an authoritative multiplayer server for shared worlds.

> **Status: early playable prototype (v0.1.0).** Phases 1–2 are working; Phase 3 is mostly working; parts of
> 4, 5 and 7 are started. See [ROADMAP.md](ROADMAP.md) for the honest per-feature status.

## What works today (tested)

- 3D voxel world streamed in 16×16 chunks, generated in Web Workers, **greedy-meshed** with ambient occlusion
- 4 planets with distinct terrain, gravity and sky: Verdania (forest), Rubra (mesas), Glacius (ice), Umbra (alien moss)
- First- and third-person cameras, walking, sprinting, jumping, swimming, creative flight
- Mining with break times & tools, block placement, 36-slot inventory, hotbar, 13 crafting recipes, Fabricator station
- Survival (health, hunger, stamina, fall damage, death/respawn) and Creative (catalogue, flight, instant break)
- Farming (hoe → farmland → seeds → wheat → bread), creatures (passive grazers, hostile night scuttlers), melee combat
- Day/night cycle, rain/snow, clouds, stars, particles, procedural sound effects (no audio downloads)
- Local saves in IndexedDB — versioned with migrations, autosave, export/import backup files
- Multiplayer (2–8 per room): server validates every block edit, craft and move using the *same* rule code as single-player
- Touch controls (joystick, look-drag, action buttons), Low/Medium/High/Ultra presets, auto-detected quality, dynamic resolution
- PWA: install to home screen, offline start, update prompt, offline indicator

## Quick start

```bash
pnpm install
pnpm dev            # game at http://localhost:5173
pnpm dev:server     # multiplayer server at ws://localhost:2567/ws (separate terminal)
```

New Mac? Run `bash scripts/setup-mac.sh` first — see [INSTALLATION.md](INSTALLATION.md).

| Doc | Contents |
| --- | --- |
| [INSTALLATION.md](INSTALLATION.md) | Mac setup, tools, first run, iPad install |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Commands, testing, building, free deployment, resuming work |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Packages, data flow, voxel engine, networking, saves |
| [ROADMAP.md](ROADMAP.md) | Phase-by-phase status and next steps |
| [CHANGELOG.md](CHANGELOG.md) | Release history |

All art, models, sounds and code are original (procedural colours, box models, synthesised audio). MIT licence.
