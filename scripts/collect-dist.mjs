// Copies the built web game (apps/web/dist) to a top-level dist/ folder, so hosts that expect
// "dist" at the repository root (Vercel's default) find it without extra configuration.
import { cpSync, existsSync, rmSync } from 'node:fs';
import process from 'node:process';

if (!existsSync('apps/web/dist/index.html')) {
  console.error('apps/web/dist is missing — the web build did not run');
  process.exit(1);
}
rmSync('dist', { recursive: true, force: true });
cpSync('apps/web/dist', 'dist', { recursive: true });
console.log('Copied apps/web/dist → dist');
