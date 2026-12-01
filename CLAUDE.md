# GALACTIC UNIVERSE — notes for Claude

Browser voxel sandbox (Minecraft-style freedom + original sci-fi). **Do not rebuild or replace the engine.**
pnpm monorepo: `apps/web` (React 19 + Vite 8 + Three.js r187, WebGL 2, PWA), `apps/server` (Node + ws, Postgres/Neon),
`packages/shared` (blocks, items, protocol), `packages/game-core` (pure simulation shared by client, workers and server).
Read `ARCHITECTURE.md`, `ROADMAP.md`, `DEVELOPMENT.md` before large changes.

## Non-negotiables
- Must keep working on **iPad 10th gen (Safari)**, mobile browsers and low-end PCs. iPad defaults: quality Low, shaders Lite.
- Preserve gameplay, multiplayer (server-authoritative rules in game-core), world generation, physics, inventory, mobs,
  droids and saves (versioned + migrations — never break old saves).
- Free / open-source only. No paid APIs, subscriptions or trials. Never commit or print secrets.
- Original art and designs only (no copied game assets, names or characters). Check licences of any external asset
  (CC0 / CC-BY only, with attribution recorded in the repo).
- Never claim something works without testing it. Report failures honestly.

## Checks before finishing
- `pnpm typecheck` · `pnpm lint` · `pnpm test` (Postgres tests need `TEST_DATABASE_URL`) · `pnpm test:e2e -- --trace off`
- Visual changes: screenshot desktop and emulated iPad.

## Development tools — use them automatically when relevant (see docs/DEV-TOOLS.md)
- **Superpowers** (plugin): brainstorming / writing-plans before big features; systematic-debugging for bugs;
  test-driven-development for game-core rules; verification-before-completion before saying "done";
  requesting-code-review for large diffs.
- **Context7** (MCP): look up current docs before writing Three.js (r187!), WebGL, React 19, Vite or TypeScript code —
  especially shaders, `onBeforeCompile`, post-processing and renderer APIs. Prefer it over memory for API details.
- **Playwright** (MCP or the repo's Playwright tests): drive the game in a browser — gameplay, controls, menus,
  inventory, multiplayer UI, screenshots, iPad emulation. Use `?debug=1` for `window.__game`.
- **Chrome DevTools** (MCP): performance traces, FPS / frame time, memory and heap snapshots, console errors,
  network, Lighthouse, WebGL problems. Use it for any "slow / laggy / leaking / crashes" investigation.
- **Blender** (MCP, user's Mac only, Blender must be open with the add-on connected): mobs, droids, creatures, weapons,
  vehicles, animations, textures. Export glTF/GLB (`.glb`, Draco or meshopt, ≤ ~5k tris per mob, ≤ 512 px textures,
  baked animation clips) into `apps/web/public/models/` and keep a CC0/original licence note. Telemetry stays OFF;
  never use its paid generators (Meshy, fal, Tripo, Hyper3D/Rodin, World Labs) or paid "premium" features.
- If a tool isn't connected in the current session, say so plainly — never pretend to have used it.
