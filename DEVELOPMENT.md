# Development guide

## Commands (run from the repo root)

| Command | What it does |
| --- | --- |
| `pnpm dev` | Vite dev server for the game (hot reload) on :5173, exposed on your LAN |
| `pnpm dev:server` | Multiplayer server on :2567 (auto-restarts on change) |
| `pnpm dev:all` | Both of the above |
| `pnpm test` | Unit tests (Vitest): core simulation, AI, missions, travel, server validation (set `TEST_DATABASE_URL` to also test PostgreSQL) |
| `pnpm test:pg` | Unit tests including PostgreSQL (defaults to `postgres://postgres@localhost:5432/galactic_test`) |
| `pnpm test:e2e` | Browser tests (Playwright): desktop Chrome + emulated iPad — gameplay, saves, PWA/offline, touch layout, starship round trip |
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
`VITE_SERVER_URL` at build time (see `apps/web/.env.example`). Server env vars (see `apps/server/.env.example`): `PORT`, `DATABASE_URL`, `DATA_DIR`,
`ALLOWED_ORIGINS` (comma-separated), `FLUSH_MS`, `MAX_ROOMS`.

## Free deployment (terms checked Nov 2026 — re-check before relying on them)

Nothing is deployed automatically. Every step below needs **your** free account and your clicks; none needs a card.
If any dashboard asks for payment details, stop — something is set to a paid plan.

### 1. GitHub (source + free CI)
Create an empty repository, then from `~/Projects/galactic-universe`:
```bash
git remote add origin https://github.com/<you>/galactic-universe.git
```
```bash
git push -u origin main
```
`.github/workflows/ci.yml` then runs lint, type checks, unit tests (with a Postgres service) and browser tests on
every push — free for public repos; private repos use the monthly free Actions allowance.

### 2. Database → Neon (free plan)
Free plan (Neon FAQ, Nov 2026): no card, 1 GB storage per project, 100 compute-hours/month per project,
scales to zero after 5 idle minutes (first query after sleep takes a moment). The server only queries while
players are online, so the database can sleep the rest of the time.
1. Create a project at https://neon.com (choose a region close to your Render region).
2. Copy the **connection string** (it contains `sslmode=require`). It is a secret: never commit it or put it in the frontend.
3. Tables are created automatically on first server start (`schema_version` + migrations in `apps/server/src/store.ts`).

### 3. Multiplayer server → Render (free web service)
`render.yaml` is a ready Blueprint (plan: free). In Render: New → Blueprint → pick the repo. Then set env vars:
- `DATABASE_URL` = the Neon connection string (secret)
- `ALLOWED_ORIGINS` = your Pages URL, e.g. `https://galactic-universe.pages.dev`
Free-plan behaviour: sleeps after 15 minutes without traffic, ~1 minute to wake (the join screen explains this);
750 free instance-hours/month; the local disk is wiped on sleep/restart — **which is why saves go to Neon**:
the server writes changed chunks and player records every 5 s, on leave and on shutdown. A crash loses at most
~5 s (tested with `kill -9`). Without `DATABASE_URL` the server falls back to a local JSON file (dev only).
Check `https://<app>.onrender.com/health` → `"storage":"postgres"`.

### 4a. Frontend → Vercel (free Hobby plan — personal, non-commercial use)
`vercel.json` holds the install/build commands, output folder (`apps/web/dist`) and headers, so nothing needs typing:
Vercel → **Add New → Project → Import** `galactic-universe` → **Deploy**. Optional env var for multiplayer:
`VITE_SERVER_URL=wss://<your-render-app>.onrender.com/ws` (then redeploy). Address: `https://<project>.vercel.app`.
Use either Vercel **or** Cloudflare Pages — not both.

### 4b. Frontend → Cloudflare Pages (free)
500 builds/month, unlimited static bandwidth. Workers & Pages → Create → Pages → connect the repo:
- Build command: `pnpm install --frozen-lockfile && pnpm --filter @galactic/web build`
- Output directory: `apps/web/dist`
- Env vars: `NODE_VERSION=24`, `VITE_SERVER_URL=wss://<your-render-app>.onrender.com/ws`
`apps/web/public/_headers` sets security headers and keeps `sw.js` uncached so updates arrive reliably.
The deployed HTTPS URL is what you open on the iPad to install the PWA.

### Secrets checklist
Only `DATABASE_URL` is secret, and it lives only in Render's environment settings. `VITE_SERVER_URL` is public
by design. Account passwords are scrypt-hashed; session tokens are stored only as SHA-256 hashes.

## Testing on real devices (still required)
Automated tests run on desktop Chromium and an *emulated* iPad; WebKit could not be downloaded in the cloud
development environment. Follow [docs/IPAD-TESTING.md](docs/IPAD-TESTING.md) on the real iPad 10th gen and record results.

## Resuming development
1. `git log --oneline` and read the newest CHANGELOG.md entry + ROADMAP.md "Next up".
2. `pnpm install && pnpm test && pnpm test:e2e` — all green means a known-good state.
3. Pick the next unchecked item in ROADMAP.md. Commit in small, tested steps.
