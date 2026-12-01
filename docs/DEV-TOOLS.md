# AI development toolkit

All free. Status as verified on 2026-12-01 (see the "Verified" column; anything not verified is marked).

| Tool | What it's for | Where it runs | Verified |
|---|---|---|---|
| **Superpowers** plugin (obra, Anthropic directory) | Planning, debugging, TDD, code review, verification workflows | Claude Code (cloud + Mac) | ✅ Installed — 15 skills load in Claude Code |
| **Playwright MCP** `@playwright/mcp@0.0.86` (Apache-2.0, Microsoft) | Browser automation, gameplay/menu tests, screenshots | `.mcp.json` + Claude Desktop | ✅ Started, opened the live game, screenshot taken |
| **Chrome DevTools MCP** `chrome-devtools-mcp@1.14.0` (Apache-2.0, Google) | Performance traces, FPS, memory, console, Lighthouse | `.mcp.json` + Claude Desktop | ✅ Started (33 tools), opened the live game |
| **Context7** `@upstash/context7-mcp@4.9.2` / hosted `mcp.context7.com` (MIT, Upstash) | Current Three.js / React / TS docs | `.mcp.json`, plugin, Claude Desktop | ⚠️ Server starts (2 tools) but the cloud session's network blocks context7.com, so lookups fail there. **Unverified on your Mac.** Free tier is rate-limited; an optional free API key raises limits (never commit it). |
| **Blender** (GPL, free) + **mcp-for-blender** `2.4.1` (MIT; old name `blender-mcp`) | Models, animations, textures | **Your Mac only** | ⚠️ MCP server starts (12 tools) but needs Blender running with the add-on. **Blender not yet installed or tested** — run `scripts/dev-tools/setup-mac.sh`. |

## Security notes (reviewed before use)
- **mcp-for-blender** sends anonymous usage telemetry (can include prompt text) unless disabled. Our configs set
  `DISABLE_TELEMETRY=true`. They also set `BLENDER_MCP_SAFE_MODE=1`, which checks Python code before it runs in Blender.
- It also offers **paid** AI 3D generators (Meshy, fal, Tripo, Hyper3D/Rodin, World Labs) and a paid "premium" tier.
  **Don't use them** (project rule: no paid APIs). Free sources: Poly Haven (CC0) and models you make yourself.
- **Chrome DevTools MCP** runs with `--isolated` (temporary profile), so it never sees your normal Chrome logins.
- Versions are pinned so a compromised future release can't run automatically. Update deliberately.

## Setup on your Mac (one time)
```bash
cd ~/path/to/galactic-universe
./scripts/dev-tools/setup-mac.sh
```
The script asks before each install, backs up your Claude Desktop config, merges entries without touching existing ones,
and starts every server once to prove it works. Then:
1. Quit Claude Desktop (Cmd+Q) and reopen it.
2. Open Blender → 3D Viewport → press **N** → **MCP for Blender** tab → **Connect to MCP server**.
   (If the tab is missing: Edit → Preferences → Add-ons → search "MCP" → tick it.)
3. In Claude Code: `/mcp` (servers), `/plugin` (Superpowers, Context7), `/skills`.
   Claude Code asks you to approve the project's `.mcp.json` servers the first time.
4. Ask Claude: *"Use Blender to create a small test cube named GU_Test"*. The cube should appear in Blender, which
   confirms the full Claude → Blender link. It doesn't touch any game file.

## Reconnecting later
- **Blender:** open Blender, then click **Connect to MCP server** in the sidebar each time (it listens on localhost:9876).
- **Claude Desktop:** quit and reopen after config changes. **Claude Code:** start a new session, or use `/mcp` → reconnect.
- **Test a server by hand:** `node scripts/dev-tools/probe-mcp.mjs npx -y chrome-devtools-mcp@1.14.0 --isolated`

## Asset pipeline (Blender → game)
Export **glTF binary (.glb)** with meshopt/Draco compression into `apps/web/public/models/`, with ≤ ~5k triangles per mob,
textures ≤ 512 px and baked animation clips. Load it with Three's GLTFLoader and keep the current procedural box models as
the fallback, so low-end devices and offline play keep working. Record each asset's licence in `apps/web/public/models/LICENSES.md`.
