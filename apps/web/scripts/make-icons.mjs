// Renders public/icons/icon.svg into the PNG sizes the PWA manifest and iOS need.
// Uses the Playwright Chromium already required for e2e tests (no extra dependencies).
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const svg = await readFile(join(dir, 'icon.svg'), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
const targets = [
  ['icon-192.png', 192, false], ['icon-512.png', 512, false], ['apple-touch-icon.png', 180, false],
  ['icon-maskable-512.png', 512, true],
];
for (const [name, size, maskable] of targets) {
  await page.setViewportSize({ width: size, height: size });
  const inner = maskable ? `<div style="width:100%;height:100%;background:#0b1026;display:flex;align-items:center;justify-content:center"><div style="width:80%;height:80%">${svg}</div></div>` : svg;
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:100%;height:100%;display:block}</style>${inner}`);
  await page.screenshot({ path: join(dir, name), omitBackground: !maskable });
  console.log('wrote', name);
}
await browser.close();
