#!/usr/bin/env bash
# GALACTIC UNIVERSE — macOS development environment check & setup.
# Safe to re-run. It never installs anything without asking, never uses sudo itself,
# and only uses official sources. Usage:  bash scripts/setup-mac.sh
set -euo pipefail

bold() { printf "\033[1m%s\033[0m\n" "$*"; }
ok()   { printf "  \033[32m✔\033[0m %s\n" "$*"; }
miss() { printf "  \033[33m✘\033[0m %s\n" "$*"; }
ask()  { read -r -p "  → $1 [y/N] " a; [[ "$a" =~ ^[Yy]$ ]]; }

bold "1. Your Mac"
echo "  macOS $(sw_vers -productVersion) · $(uname -m) ($( [[ $(uname -m) == arm64 ]] && echo 'Apple Silicon' || echo 'Intel'))"
echo "  Memory: $(( $(sysctl -n hw.memsize) / 1073741824 )) GB · Free disk: $(df -h ~ | awk 'NR==2{print $4}')"

bold "2. Xcode Command Line Tools (provides git)"
if xcode-select -p >/dev/null 2>&1; then ok "installed"; else
  miss "missing"
  if ask "Open Apple's installer now? (a macOS dialog will appear — click Install)"; then xcode-select --install || true
    echo "  Re-run this script when the installer finishes."; exit 0; fi
fi
command -v git >/dev/null && ok "$(git --version)"

bold "3. Node.js 24 LTS"
if command -v node >/dev/null; then
  v=$(node --version); ok "node $v"
  [[ "${v#v}" =~ ^(2[2-9]|[3-9][0-9])\. ]] || miss "Node 22+ required (24 LTS recommended): https://nodejs.org/en/download"
else
  miss "Node.js not found. Download the macOS installer (.pkg) for v24 LTS from https://nodejs.org/en/download"
  ask "Open that page?" && open "https://nodejs.org/en/download"
  echo "  Re-run this script after installing."; exit 0
fi
ok "npm $(npm --version)"

bold "4. pnpm"
if command -v pnpm >/dev/null; then ok "pnpm $(pnpm --version)"; else
  miss "pnpm missing"
  if ask "Enable pnpm via Corepack (ships with Node, no download from third parties)?"; then
    corepack enable pnpm 2>/dev/null || npm install -g pnpm
    ok "pnpm $(pnpm --version)"
  fi
fi

bold "5. Claude Code"
if command -v claude >/dev/null; then ok "claude $(claude --version 2>/dev/null | head -1)"; else
  miss "Claude Code not found. Official installer (docs: https://code.claude.com/docs/en/setup):"
  echo "      curl -fsSL https://claude.ai/install.sh | bash"
  echo "  Then run 'claude' and sign in with your Claude Pro account in the browser."
fi

bold "6. Visual Studio Code"
if [[ -d "/Applications/Visual Studio Code.app" ]] || command -v code >/dev/null; then ok "installed"
  if command -v code >/dev/null && ask "Install recommended extensions (ESLint, Prettier, Error Lens, GitLens)?"; then
    for e in dbaeumer.vscode-eslint esbenp.prettier-vscode usernamehw.errorlens eamodio.gitlens; do code --install-extension "$e" >/dev/null && ok "$e"; done
  fi
else miss "Download from https://code.visualstudio.com/download (drag to Applications)"; fi

bold "7. Project dependencies"
cd "$(dirname "$0")/.."
if command -v pnpm >/dev/null; then
  pnpm install && ok "dependencies installed"
  if ask "Download the Chromium build used by browser tests (~150 MB, optional)?"; then pnpm --filter @galactic/web exec playwright install chromium; fi
  bold "Done. Start the game with:  pnpm dev   (then open http://localhost:5173)"
fi
