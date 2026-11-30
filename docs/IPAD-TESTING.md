# iPad 10th-gen test checklist (real device required)

Automated tests run on desktop Chromium and an **emulated** iPad. Safari's engine (WebKit) could not be tested
in the development environment. Please run this on the real iPad and report the results (or paste them into
CHANGELOG.md). Tick each item ✅ / ❌ and add notes.

## Setup
1. Deploy the frontend (DEVELOPMENT.md → Free deployment) — PWA install needs **HTTPS**.
   For a quick gameplay-only check you can instead open `http://<your-mac-ip>:5173` while `pnpm dev` runs
   (no install/offline on plain HTTP).
2. iPad: Settings → Safari → turn **off** "Block Pop-ups" is not needed; nothing else to change.

## Install & launch (PWA)
- [ ] Open the site in Safari → Share → **Add to Home Screen** → Add. Icon looks correct.
- [ ] Launch from the Home Screen: opens full-screen (no Safari bars), status bar readable.
- [ ] Rotate portrait ↔ landscape in the menu and in game: nothing cut off by the notch/home indicator.
- [ ] Airplane mode ON, then launch from the Home Screen: the menu opens with the "Offline" badge; a single-player world loads and plays.
- [ ] Airplane mode OFF. After a new deployment, reopen: "A new version is available" prompt appears; **Update now** reloads into the new version and your worlds are still there.

## Performance (Settings → Show performance stats)
- [ ] New world on Low (should be auto-selected ★): time from "Create & Play" to playable: ____ s
- [ ] FPS standing still: ____  while walking/flying: ____  (target ≥ 30). Resolution %: ____
- [ ] Toggle "Distant terrain" off/on: FPS difference: ____
- [ ] Try Medium: FPS ____ — is it smooth enough to recommend?
- [ ] Play 20 minutes (walk, mine, fly the starship): no reloads, crashes or "graphics device was reset" message.
- [ ] Device gets: cool / warm / hot. Battery used in 20 min: ____ %

## Touch controls
- [ ] Joystick moves smoothly; pushing fully sprints. Look-drag on the right feels right (adjust sensitivity if not).
- [ ] Mine (hold), Place, Jump, camera, inventory, pause buttons all respond on first tap; hotbar slots select.
- [ ] No page zoom/scroll when pinching or double-tapping during play. Menus still scroll normally.
- [ ] Inventory, crafting, Vex's dialog, trade and star map panels are readable and tappable in both orientations.

## Gameplay
- [ ] Save & quit, close the app completely, reopen → Continue: position, inventory and builds are intact.
- [ ] Switch to another app mid-game and back: the pause menu is showing (game not frozen).
- [ ] Caves are dark and Star Lamps light them; daylight/night changes.
- [ ] Missions: accept First Steps from Vex, complete it, credits appear.
- [ ] Starship: deploy, board, fly to orbit, jump to Helios Station, land, walk, return home.
- [ ] Sound plays after the first tap (and stops when the app is backgrounded).

## Exosuit combat (v0.3)
- [ ] Ability buttons (above the hotbar) respond to taps; cooldown sweep visible; energy/shield bars readable.
- [ ] Slide button (⤵) while running; double jump by tapping jump in the air; wall run by running along a wall and jumping.
- [ ] Climb a 2-block ledge by holding jump against it.
- [ ] Suit Bay (⬢): colours/helmet change the third-person model; equipping a suit changes stats.
- [ ] Start an Operation from Vex (or pause → Operations): the red waypoint marker points the way; complete a Survey.
- [ ] Night fight with drones + a brute: FPS stays ≥ 25 on Low; effects are not blinding.

## v0.4
- [ ] Pair a Bluetooth controller (Xbox/PlayStation/MFi) to the iPad: sticks, triggers, A/B/X/Y, Start/Back all work in game.
- [ ] Warden Hunt: the intro cinematic plays, can be skipped with a tap, boss bar shows.
- [ ] Elite Outpost Assault (citadel siege) — FPS near the citadel on Low: ____
- [ ] Rescue: walk through the research complex; interior is lit; crates give loot.

## Multiplayer (needs the deployed server)
- [ ] Create an account, join a room; a second device sees you, block edits sync both ways.
- [ ] Leave the server idle 20+ minutes (Render free sleeps), rejoin: first connect may take up to a minute; your inventory/builds are still there (requires DATABASE_URL set to Neon).
