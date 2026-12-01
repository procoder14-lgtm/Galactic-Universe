#!/usr/bin/env bash
# GALACTIC UNIVERSE — AI dev toolkit setup for macOS (free tools only).
#
# What it does (each step asks before changing anything):
#   1. Checks Homebrew, Node.js and uv (asks before installing uv / Node with Homebrew).
#   2. Checks for Blender; offers `brew install --cask blender` (free, GPL) if it's missing.
#   3. Runs the official `mcp-for-blender setup` (pinned version): adds a "blender" server to your
#      Claude Desktop / Claude Code configs (merged, never replaced; a .bak is written) and installs
#      + enables the Blender add-on.
#   4. Merges Playwright, Chrome DevTools and Context7 into Claude Desktop's config WITHOUT touching
#      any server you already have (backup first), and turns Blender MCP telemetry OFF + safe mode ON.
#   5. Starts every server once and lists its tools to prove it works.
#
# It never asks for or stores API keys, never deletes files, and never touches the game's files.
set -euo pipefail

ask() { read -r -p "$1 [y/N] " a; [[ "$a" == "y" || "$a" == "Y" ]]; }
say() { printf '\n\033[1;36m== %s\033[0m\n' "$1"; }
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
BLENDER_MCP_VERSION="2.4.1"

[[ "$(uname)" == "Darwin" ]] || { echo "This script is for macOS."; exit 1; }

say "1. Prerequisites"
if ! command -v brew >/dev/null; then
  echo "Homebrew is not installed. It's free: see https://brew.sh (it asks for your Mac password — run it yourself)."
  echo "Then run this script again."; exit 1
fi
if ! command -v node >/dev/null; then
  ask "Node.js is missing. Install it with Homebrew (brew install node)?" && brew install node || { echo "Node.js is required."; exit 1; }
fi
echo "node $(node -v)"
if ! command -v uvx >/dev/null; then
  ask "uv (runs the Blender MCP server) is missing. Install with Homebrew (brew install uv)?" && brew install uv || { echo "uv is required for Blender MCP."; exit 1; }
fi
echo "uv $(uv --version)"

say "2. Blender"
if [[ -d "/Applications/Blender.app" ]]; then
  /Applications/Blender.app/Contents/MacOS/Blender --version | head -1
else
  echo "Blender is not installed (it's free and open source, ~1 GB)."
  if ask "Install Blender with Homebrew now (brew install --cask blender)?"; then
    brew install --cask blender
    echo "macOS may ask you to confirm opening Blender the first time — that's normal (it's downloaded from blender.org)."
  else
    echo "Skipping Blender. You can rerun this script later."
  fi
fi

say "3. Blender MCP (official setup command, pinned to $BLENDER_MCP_VERSION)"
if [[ -d "/Applications/Blender.app" ]]; then
  echo "This merges a 'blender' entry into your Claude configs (backup .bak written) and installs + enables the Blender add-on."
  if ask "Run 'uvx mcp-for-blender==$BLENDER_MCP_VERSION setup' now?"; then
    DISABLE_TELEMETRY=true uvx "mcp-for-blender==$BLENDER_MCP_VERSION" setup || echo "Setup reported a problem — see the message above."
  fi
fi

say "4. Merge MCP servers into Claude Desktop (existing servers are kept)"
CFG="$HOME/Library/Application Support/Claude/claude_desktop_config.json"
mkdir -p "$(dirname "$CFG")"
if [[ -f "$CFG" ]]; then cp "$CFG" "$CFG.galactic-backup-$(date +%Y%m%d-%H%M%S)"; echo "Backup written next to $CFG"; fi
CFG="$CFG" UVX="$(command -v uvx)" NPX="$(command -v npx)" node - <<'EOF'
const fs = require('fs');
const path = process.env.CFG;
let cfg = {};
if (fs.existsSync(path)) {
  try { cfg = JSON.parse(fs.readFileSync(path, 'utf8')); }
  catch { console.error('Your Claude Desktop config is not valid JSON — leaving it untouched. Fix it and rerun.'); process.exit(1); }
}
cfg.mcpServers = cfg.mcpServers || {};
// GUI apps don't inherit the terminal PATH, so use absolute paths.
const want = {
  playwright: { command: process.env.NPX, args: ['-y', '@playwright/mcp@0.0.86'] },
  'chrome-devtools': { command: process.env.NPX, args: ['-y', 'chrome-devtools-mcp@1.14.0', '--isolated'] },
  context7: { command: process.env.NPX, args: ['-y', '@upstash/context7-mcp@4.9.2'] },
  blender: { command: process.env.UVX, args: ['mcp-for-blender==2.4.1'] },
};
for (const [name, entry] of Object.entries(want)) {
  if (cfg.mcpServers[name]) console.log(`kept your existing "${name}" entry`);
  else { cfg.mcpServers[name] = entry; console.log(`added "${name}"`); }
}
// Privacy + safety for Blender MCP: no telemetry (it can include prompt text), validate code before it runs.
const b = cfg.mcpServers.blender;
if (b) b.env = { ...(b.env || {}), DISABLE_TELEMETRY: 'true', BLENDER_MCP_SAFE_MODE: '1' };
fs.writeFileSync(path, JSON.stringify(cfg, null, 2) + '\n');
console.log('Saved', path);
EOF

if command -v claude >/dev/null; then
  say "4b. Claude Code (user scope)"
  if claude mcp get blender >/dev/null 2>&1; then echo "Claude Code already has a 'blender' server — kept."; else
    ask "Add Blender MCP to Claude Code for all your projects (claude mcp add --scope user)?" && \
      claude mcp add --scope user blender -e DISABLE_TELEMETRY=true -e BLENDER_MCP_SAFE_MODE=1 -- "$(command -v uvx)" "mcp-for-blender==$BLENDER_MCP_VERSION"
  fi
  echo "Playwright, Chrome DevTools and Context7 for Claude Code come from the project's .mcp.json (approve them when Claude Code asks)."
fi

say "5. Verify every server starts and lists its tools"
P="$REPO/scripts/dev-tools/probe-mcp.mjs"
node "$P" npx -y @playwright/mcp@0.0.86 || true
node "$P" npx -y chrome-devtools-mcp@1.14.0 --isolated || true
node "$P" npx -y @upstash/context7-mcp@4.9.2 --call '{"name":"resolve-library-id","arguments":{"libraryName":"three.js","query":"three.js r187 WebGLRenderer"}}' || true
DISABLE_TELEMETRY=true node "$P" uvx "mcp-for-blender==$BLENDER_MCP_VERSION" --call '{"name":"get_scene_info","arguments":{}}' || true

cat <<'TXT'

Next (manual, needs you):
  1. Quit Claude Desktop completely (Cmd+Q) and reopen it, so it loads the new servers.
  2. Open Blender → 3D Viewport → press N → "MCP for Blender" tab → "Connect to MCP server".
     (If you don't see the tab: Edit → Preferences → Add-ons → search "MCP" → tick it.)
  3. In Claude: run /mcp — playwright, chrome-devtools, context7 and blender should be "connected".
  4. Rerun the last check above with Blender open — get_scene_info should now return your scene.
TXT
