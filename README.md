# GALACTIC UNIVERSE

A browser-based voxel sandbox across a connected galaxy: mine, build, craft, survive, take missions, fight,
trade, wear powered exosuits, run optional operations, fly a starship between planets and a space station — on desktop, iPad and phones, installable as an
app (PWA), playable offline in single-player, with an authoritative multiplayer server for shared worlds.

> **Status: v0.4.0 — playable alpha.** Everything listed below was tested in desktop Chromium and an emulated
> iPad (and the server against a real PostgreSQL 16). **Nothing has been tested on a real iPad or in Safari yet**
> — see [docs/IPAD-TESTING.md](docs/IPAD-TESTING.md). Honest per-feature status: [ROADMAP.md](ROADMAP.md).

## Features (tested)
- **World:** 16×16 chunks streamed in Web Workers, greedy meshing with ambient occlusion, sky + block light
  (dark caves, Star Lamps), distant-terrain LOD horizon, 4 planets + Helios Station.
- **Player:** first/third person, sprint, swim, creative flight, jump buffering, touch controls (portrait & landscape).
- **Survival:** mining, building, inventory, 17 recipes, Fabricator station, health/hunger/stamina, farming, creative mode.
- **Combat & AI:** melee + Energy Blade, Plasma Blaster (energy cells), grazers, scuttlers, night-hunting stalkers
  with line-of-sight, pack alerts and retreat, and the Crystal Warden boss.
- **Missions & NPCs:** Quartermaster Vex at a starter outpost: 6 chained missions, credits, buy/sell trading.
- **Exosuit combat:** 4 original suit classes (Assault, Stealth, Tank, Support) with shields, energy and 7 abilities;
  parkour (double jump, wall run, slide, climb, air dash); drones, charging brutes; Arc Rifle and weapon upgrades;
  optional **Operations** (assault, rescue, survival, defence, survey, boss — also as **squad ops** online), a massive
  citadel siege, a walk-in research complex, cinematic boss intros; XP ranks, unlocks and customisation (saved per
  account online); keyboard/mouse, touch **and gamepad**.
- **Space:** craftable starship, arcade flight, orbit star map, jumps between planets (each keeps its own edits).
- **Saves:** IndexedDB, versioned (v3) with migrations + automatic pre-migration backups, export/import files.
- **Multiplayer (2–8 per room):** server-authoritative edits, crafting, combat, creatures, survival stats, farming,
  day/night, chat, player-to-player trading, accounts (hashed passwords), friends + join-friend, and
  **PostgreSQL (Neon) persistence** with 5-second write-through so progress survives free-server sleeps.
- **Graphics:** original pixel-art textures, Crafting Table + shaped crafting, swords/sabers/bow/kunai/guns, pets and
  droids, natural structures, caves, ravines and lava, plus a **shader pack** (Settings → Shaders: Off / Lite / Fancy /
  Ultra, with a switch for each effect). It has colour grading, sunsets and moonlit nights, fog, reflective water, wet
  rain, glow, bloom, soft shadows, light shafts, anti-aliasing and procedural normal/specular maps. Lite is the default on
  iPad. A governor switches heavy effects off automatically if frames drop. *Tested in desktop Chromium and emulated
  iPad only.*
- **PWA:** installable, offline start, update prompt, offline indicator. Fancy/Ultra post-processing code is only
  downloaded when used.

## Quick start
```bash
pnpm install
pnpm dev            # game → http://localhost:5173
pnpm dev:server     # multiplayer server → ws://localhost:2567/ws (another terminal)
```
New Mac? `bash scripts/setup-mac.sh` — see [INSTALLATION.md](INSTALLATION.md).

| Doc | Contents |
| --- | --- |
| [INSTALLATION.md](INSTALLATION.md) | Mac setup, tools, first run, iPad install |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Commands, testing, free deployment (GitHub, Cloudflare Pages, Render, Neon), resuming |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Packages, data flow, voxel engine, lighting, LOD, networking, persistence |
| [ROADMAP.md](ROADMAP.md) | Phase-by-phase status and next steps |
| [CHANGELOG.md](CHANGELOG.md) | Release history |
| [docs/IPAD-TESTING.md](docs/IPAD-TESTING.md) | Real-device test checklist |
| [docs/AUDIT.md](docs/AUDIT.md) | Latest code audit and what was fixed |

All art, models, sounds and code are original (procedural colours, box models, synthesised audio). MIT licence.
