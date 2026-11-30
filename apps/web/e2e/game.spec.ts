import { expect, test } from '@playwright/test';

type G = {
  pitch: number; target: { x: number; y: number; z: number } | null;
  input: { mining: boolean }; inventory: { snapshot(): unknown[] };
  world: { getBlock(x: number, y: number, z: number): number };
};
declare global { interface Window { __game: G } }

test('create a world, mine a block, save and reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug=1');
  await expect(page.getByText('GALACTIC')).toBeVisible();
  await page.getByText('New World').click();
  await page.locator('input[maxlength="32"]').fill('e2e-seed');
  await page.getByText('Create & Play').click();
  await expect(page.locator('.hotbar')).toBeVisible({ timeout: 60_000 });

  const target = await page.evaluate(async () => {
    const g = window.__game;
    g.pitch = -1.5;
    await new Promise((r) => setTimeout(r, 300));
    const t = g.target && { ...g.target };
    g.input.mining = true;
    await new Promise((r) => setTimeout(r, 2000));
    g.input.mining = false;
    return t;
  });
  expect(target).not.toBeNull();
  expect(await page.evaluate((t) => window.__game.world.getBlock(t!.x, t!.y, t!.z), target)).toBe(0);
  expect(await page.evaluate(() => window.__game.inventory.snapshot().filter(Boolean).length)).toBeGreaterThan(0);

  await page.evaluate(() => (window.__game as unknown as { uiAction(a: string): void }).uiAction('pause'));
  await page.getByText('Save & quit to menu').click();
  await page.getByText(/Continue/).click();
  await expect(page.locator('.hotbar')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(500);
  expect(await page.evaluate((t) => window.__game.world.getBlock(t!.x, t!.y, t!.z), target)).toBe(0);
  expect(errors).toEqual([]);
});

test('PWA manifest and service worker are served', async ({ page, request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.name).toBe('GALACTIC UNIVERSE');
  expect(manifest.display).toBe('standalone');
  expect((await request.get('/sw.js')).ok()).toBe(true);
  await page.goto('/');
  const registered = await page.evaluate(async () => {
    for (let i = 0; i < 40; i++) {
      if ((await navigator.serviceWorker.getRegistrations()).length) return true;
      await new Promise((r) => setTimeout(r, 250));
    }
    return false;
  });
  expect(registered).toBe(true);
});

test('menu works offline after first visit', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('New World')).toBeVisible();
  await expect(page.getByText(/Offline/)).toBeVisible();
  await context.setOffline(false);
});

test('touch: hotbar taps work and layout fits portrait + landscape', async ({ page, browserName }, info) => {
  test.skip(info.project.name !== 'ipad-emulated', 'touch-only test');
  void browserName;
  await page.goto('/?debug=1');
  await page.getByText('New World').tap();
  await page.getByText('Creative').tap();
  await page.getByText('Create & Play').tap();
  await expect(page.locator('.touch')).toBeVisible({ timeout: 60_000 });
  await page.locator('.hotbar .slot').nth(4).tap();
  expect(await page.evaluate(() => (window.__game as unknown as { inventory: { selected: number } }).inventory.selected)).toBe(4);
  for (const vp of [{ width: 810, height: 1080 }, { width: 1080, height: 810 }]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(300);
    const boxes = await page.evaluate(() => ['.hotbar', '.stick', '.touch-actions'].map((s) => {
      const r = document.querySelector(s)!.getBoundingClientRect();
      return { s, l: r.left, r: r.right, t: r.top, b: r.bottom };
    }));
    const [hot, stick, act] = boxes;
    const overlap = (a: typeof hot, b: typeof hot) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
    expect(overlap(hot, stick), `hotbar vs stick at ${vp.width}x${vp.height}`).toBe(false);
    expect(overlap(hot, act), `hotbar vs actions at ${vp.width}x${vp.height}`).toBe(false);
    for (const b of boxes) expect(b.r).toBeLessThanOrEqual(vp.width + 1);
    await page.screenshot({ path: `test-results/ipad-${vp.width}x${vp.height}.png` });
  }
});
