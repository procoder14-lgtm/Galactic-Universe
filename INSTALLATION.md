# Installation

Everything here is free. Nothing requires payment details.

## 1. One-command check (macOS)

```bash
bash scripts/setup-mac.sh
```

The script reports your macOS version, chip (Apple Silicon/Intel), memory and disk; checks each tool; and **asks
before** installing anything. It never runs `sudo` itself. Anything needing your password or a macOS approval
dialog is explained when it comes up.

## 2. Tools (official sources only)

| Tool | Why | How |
| --- | --- | --- |
| Xcode Command Line Tools | git, compilers | `xcode-select --install` (macOS dialog → *Install*) |
| Node.js **24 LTS** (22+ works) | runs everything | macOS installer from https://nodejs.org/en/download |
| pnpm | monorepo package manager | `corepack enable pnpm` (bundled with Node) |
| Git | version control | included with the Command Line Tools · https://git-scm.com/downloads |
| VS Code (optional) | editor | https://code.visualstudio.com/download |
| Claude Code (optional) | AI pair programmer | `curl -fsSL https://claude.ai/install.sh \| bash`, then `claude` and sign in with Claude Pro · docs: https://code.claude.com/docs/en/setup |

Recommended VS Code extensions (offered automatically via `.vscode/extensions.json`): ESLint, Prettier, Error Lens, GitLens.

Verify:

```bash
node --version && npm --version && pnpm --version && git --version && claude --version
```

## 3. Put the project in place

If you received `galactic-universe.bundle` (a git bundle with full history):

```bash
mkdir -p ~/Projects && cd ~/Projects
git clone galactic-universe.bundle galactic-universe
cd galactic-universe
git config user.name "Your Name" && git config user.email "you@example.com"
pnpm install
```

## 4. Run

```bash
pnpm dev          # → http://localhost:5173
```

On the same Wi-Fi, your iPad can open `http://<your-mac-ip>:5173` (Vite prints the Network URL).
*Note:* service workers/PWA install need HTTPS, so **install-to-home-screen only works on the deployed
site** (or `localhost`), not via a LAN IP. Gameplay itself works over the LAN URL.

## 4b. (Optional) Local PostgreSQL for multiplayer persistence tests

Without `DATABASE_URL` the server stores everything in `apps/server/data/galactic-db.json` — fine for development.
To run the PostgreSQL tests locally (free): `brew install postgresql@16 && brew services start postgresql@16`,
`createdb galactic_test`, then `TEST_DATABASE_URL=postgres://localhost/galactic_test pnpm test`.
(Homebrew itself: https://brew.sh — optional; skip this section if you don't want it.)

## 5. Install on iPad (from the deployed HTTPS site)

1. Open GALACTIC UNIVERSE in **Safari**.
2. Tap **Share**.
3. Choose **Add to Home Screen**.
4. Confirm the name and tap **Add**.

It launches full-screen and starts offline once loaded once. Saves live in Safari's storage for the app —
use **Your Worlds → Export** for backups.
