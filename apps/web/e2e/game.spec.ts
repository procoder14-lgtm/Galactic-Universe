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
