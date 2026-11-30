# Development guide

## Commands (run from the repo root)

| Command | What it does |
| --- | --- |
| `pnpm dev` | Vite dev server for the game (hot reload) on :5173, exposed on your LAN |
| `pnpm dev:server` | Multiplayer server on :2567 (auto-restarts on change) |
| `pnpm dev:all` | Both of the above |
| `pnpm test` | Unit tests (Vitest): core simulation + server validation |
| `pnpm test:e2e` | Browser tests (Playwright): desktop Chrome + emulated iPad, gameplay/save/PWA/offline |
| `pnpm typecheck` | TypeScript in all packages |
| `pnpm lint` | ESLint |
| `pnpm build` | Production build → `apps/web/dist` (static files + service worker) |
| `pnpm --filter @galactic/web preview` | Serve the production build on :4173 |
| `pnpm --filter @galactic/web icons` | Regenerate PNG icons from `public/icons/icon.svg` |

First time running e2e tests on your Mac: `pnpm --filter @galactic/web exec playwright install chromium`.

### Debugging
- Add `?debug=1` to the URL to expose the engine as `window.__game` in the console.
- Settings → *Show performance stats* displays FPS, resolution scale, chunks, triangles, draw calls.

## Multiplayer locally
1. `pnpm dev:server`
2. `pnpm dev`, open two browser windows → **Multiplayer** → same room → **Join**.
The server URL defaults to `ws://<page host>:2567/ws`; override in the Multiplayer screen or with
`VITE_SERVER_URL` at build time (see `apps/web/.env.example`). Server env vars: `PORT`, `DATA_DIR`,
`ALLOWED_ORIGINS` (comma-separated), `MAX_ROOMS`.

## Free deployment (verified terms, Nov 2026 — re-check before relying on them)

**Frontend → Cloudflare Pages (free):** 500 builds/month, unlimited static bandwidth, 20,000 files.
1. Push this repo to a GitHub repository (free).
2. Cloudflare dashboard → Workers & Pages → Create → Pages → connect the repo.
3. Build command `pnpm install --frozen-lockfile && pnpm --filter @galactic/web build`,
   output directory `apps/web/dist`, env var `NODE_VERSION=24`, and `VITE_SERVER_URL=wss://<your-render-app>.onrender.com/ws`.
`apps/web/public/_headers` sets security headers and correct caching for the service worker.

**Multiplayer server → Render (free web service):** `render.yaml` is a ready Blueprint (plan: free).
Important limits of the free plan:
- Sleeps after **15 minutes** without traffic; the first visitor waits up to ~1 minute (the game shows a hint).
- The disk is **ephemeral**: room saves are **lost** on sleep, restart or redeploy. Treat multiplayer worlds on free
  Render as temporary until persistence moves to a database (Neon free Postgres is the planned next step — ROADMAP Phase 7).
- 750 free instance-hours per month per workspace.
Set `ALLOWED_ORIGINS` to your Pages URL. No secrets are needed or stored in the frontend.

Both services require **you** to create the (free) accounts and click through their sign-in — nothing here can do that for you.
Neither requires a card for the free plans used here; if a dashboard ever asks for payment details, stop: something is set to a paid plan.

## Testing on real devices (still required)
Automated tests run on desktop Chromium and an *emulated* iPad. Before calling mobile/PWA support done, test on the
real iPad 10th gen in Safari: install, launch standalone, offline start, update prompt, save/reload, 30 FPS on Low,
touch controls, rotation, and memory stability over 20+ minutes. Record results in CHANGELOG.md.

## Resuming development
1. `git log --oneline` and read the newest CHANGELOG.md entry + ROADMAP.md "Next up".
2. `pnpm install && pnpm test && pnpm test:e2e` — all green means a known-good state.
3. Pick the next unchecked item in ROADMAP.md. Commit in small, tested steps.
