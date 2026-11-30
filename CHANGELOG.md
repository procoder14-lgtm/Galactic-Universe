# Changelog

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
