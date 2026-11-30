# Changelog

## 0.1.0 — 2026-11-30 — First playable prototype
Built and tested in a cloud Linux container (headless Chromium with software WebGL). Not yet tested on real devices.

- Core simulation package: seeded terrain for 4 planets, greedy mesher with AO, voxel physics, raycast,
  inventory, 13 recipes, survival stats, farming, versioned saves with migrations.
- Web client: streaming worker-based chunks, first/third-person, touch controls, HUD, inventory/crafting,
  creative catalogue, creatures, day/night, weather, particles, synthesised SFX, quality presets, dynamic resolution.
- PWA: manifest, icons, service worker, update prompt, offline start, offline indicator.
- Multiplayer server with server-side validation of moves, edits, crafting and eating; rate limiting; persistence.
- Tests: 26 unit tests (Vitest), 6 browser tests (Playwright: desktop + emulated iPad), plus a scripted
  two-browser multiplayer check (block sync + cheat rejection).
