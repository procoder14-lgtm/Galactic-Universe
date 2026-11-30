# Project audit — 2026-11-30 (start of session 2)

Inspected all packages after v0.1.0. "Verified" means it was tested in a browser or by automated tests;
nothing has been tested on a real iPad yet.

## 1. What works (verified)
- Voxel world streaming in workers, greedy meshing with AO, 4 planets, caves, ores, trees.
- Movement/physics, first/third-person, mining/placing, inventory, crafting, survival, creative, farming (single-player).
- IndexedDB saves with migrations, backups, autosave, export/import.
- Multiplayer: block sync, server validation, crafting/eating, chat, cheat rejection (two-browser test).
- PWA: manifest, service worker, offline start, update prompt (desktop Chromium + emulated iPad).

## 2. What is broken (bugs found by code review / testing)
| # | Bug | Impact |
|---|-----|--------|
| B1 | Touch-control layer (z-index 12) sits on top of the HUD (z-index 10), so **hotbar taps never reach the hotbar on touch devices** | iPad players cannot change slot |
| B2 | iOS Safari ignores `user-scalable=no`; pinch / double-tap can zoom the page mid-game | iPad gameplay |
| B3 | Returning to a backgrounded tab pauses the engine *without* showing the pause menu → game looks frozen | iPad app switching |
| B4 | Third-person block targeting ray starts at the eye, not the camera, so the highlighted block does not match the crosshair | third-person building |
| B5 | Spawn search generates chunks synchronously on the main thread (then the workers generate them again) | slower world start on weak CPUs |
| B6 | Multiplayer rooms are saved to the local disk only → lost when free Render sleeps/restarts | progress loss |
| B7 | Multiplayer hoe/farming disabled; creatures absent in multiplayer | missing parity |

## 3. Needs improvement
- Low preset view distance (3 chunks) looks very short → needs distant LOD.
- Caves are fully lit (no light propagation); Star Lamps do not light anything.
- Movement feel: no jump buffering / coyote time; no sprint feedback.
- Low preset uses one worker even on 6-core iPads → slower initial load than necessary.
- Portrait layout on tablets not checked.
- No Safari-engine (WebKit) automated testing is possible in this environment (download blocked) → real-device test required.

## 4. Next to develop (roadmap order)
1. iPad fixes above → 2. Postgres (Neon) persistence + accounts/friends → 3. Cave lighting → 4. LOD →
5. Multiplayer farming & creatures → 6. Weapons, NPCs, missions, trading → 7. Spacecraft & stations.

## Resolution (end of session 2)
| # | Status |
|---|--------|
| B1 hotbar under touch layer | ✅ fixed; covered by e2e "touch: hotbar taps…" |
| B2 iOS zoom gestures | ✅ handlers added (gesturestart/dblclick/touchmove) — **needs real-iPad confirmation** |
| B3 frozen after backgrounding | ✅ fixed (pause menu opens) |
| B4 third-person targeting | ✅ fixed (camera ray, reach measured from the eye) |
| B5 main-thread spawn generation | ✅ fixed (height-function search) + settle-into-clear-space |
| B6 multiplayer data loss on sleep | ✅ fixed (Postgres/Neon write-through; crash-tested) |
| B7 multiplayer farming/creatures | ✅ implemented server-side |
| Found during work: `Inventory.load` resizing | ✅ fixed (caught by a mission test) |
| Found during work: starship wedged on slopes | ✅ fixed (deploy on highest ground + headroom) |

Still open: real-device Safari/WebKit behaviour (cannot be tested here), missions/NPCs/ships in multiplayer.
