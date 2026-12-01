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
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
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
  await page.getByRole('button', { name: 'Play', exact: true }).click();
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
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(page.getByText(/Offline/)).toBeVisible();
  await context.setOffline(false);
});

test('touch: hotbar taps work and layout fits portrait + landscape', async ({ page, browserName }, info) => {
  test.skip(info.project.name !== 'ipad-emulated', 'touch-only test');
  void browserName;
  await page.goto('/?debug=1');
  await page.getByRole('button', { name: 'Play', exact: true }).tap();
  await page.getByText('New World').tap();
  await page.getByText('Creative').tap();
  await page.getByText('Create & Play').tap();
  await expect(page.locator('.touch')).toBeVisible({ timeout: 60_000 });
  await page.locator('.hotbar .slot:not(.offhand)').nth(4).tap();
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

test('starship: deploy, board, reach orbit, jump to Helios Station and back home', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chrome', 'desktop only (long test)');
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug=1');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByText('New World').click();
  await page.locator('input[maxlength="32"]').fill('e2e-space');
  await page.getByText('Create & Play').click();
  await expect(page.locator('.hotbar')).toBeVisible({ timeout: 60_000 });
  type G = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const mark = await page.evaluate(async () => {
    const g = (window as unknown as { __game: G }).__game;
    const x = Math.floor(g.body.x) + 2, z = Math.floor(g.body.z) - 6, y = g.world.surfaceY(x, z);
    g.world.setBlock(x, y, z, 18);
    g.inventory.slots[0] = { item: 'starship', count: 1 }; g.inventory.add('energy_cell', 4); g.selectSlot(0);
    g.yaw = 0; g.pitch = -0.6;
    await new Promise((r) => setTimeout(r, 300));
    g.input.pressed.add('use');
    await new Promise((r) => setTimeout(r, 300));
    const b = g.ship.body;
    g.body.x = b.x; g.body.y = b.y; g.body.z = b.z + 4;
    g.yaw = 0; g.pitch = 0;
    await new Promise((r) => setTimeout(r, 300));
    g.input.pressed.add('use');
    await new Promise((r) => setTimeout(r, 300));
    g.input.jumpHeld = true; g.pitch = 0.6; g.input.joy.y = 1;
    return [x, y, z];
  });
  await expect(page.getByText('Orbit — choose a destination')).toBeVisible({ timeout: 45_000 });
  await page.locator('svg.starmap text', { hasText: 'Helios Station' }).click();
  await page.getByRole('button', { name: 'Jump to Helios Station' }).click();
  await page.waitForFunction(() => { const g = (window as unknown as { __game: G }).__game; return g?.world.planet === 'helios' && !g.hud.loading; }, null, { timeout: 60_000 });
  await page.evaluate(() => { const g = (window as unknown as { __game: G }).__game; g.input.jumpHeld = true; g.input.joy.y = 1; g.pitch = 0.6; });
  await expect(page.getByText('Orbit — choose a destination')).toBeVisible({ timeout: 45_000 });
  await page.locator('svg.starmap text', { hasText: 'Verdania' }).click();
  await page.getByRole('button', { name: 'Jump to Verdania' }).click();
  await page.waitForFunction(() => { const g = (window as unknown as { __game: G }).__game; return g?.world.planet === 'verdania' && !g.hud.loading; }, null, { timeout: 60_000 });
  await page.waitForTimeout(1000);
  const back = await page.evaluate((m) => { const g = (window as unknown as { __game: G }).__game; return { block: g.world.getBlock(m[0], m[1], m[2]), cells: g.inventory.count('energy_cell') }; }, mark);
  expect(back).toEqual({ block: 18, cells: 0 });
  expect(errors).toEqual([]);
});

test('exosuit: double jump, dash, slam kills, Suit Bay unlock/equip, survey operation, saved progression', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chrome', 'desktop only (long test)');
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug=1');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByText('New World').click();
  await page.locator('input[maxlength="32"]').fill('e2e-exo');
  await page.getByText('Create & Play').click();
  await expect(page.locator('.hotbar')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.ability')).toHaveCount(3);
  type G = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = await page.evaluate(async () => {
    const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
    const g = (window as unknown as { __game: G }).__game, w = g.world;
    const bx = Math.floor(g.body.x), bz = Math.floor(g.body.z), Y = 72;
    for (let x = bx - 8; x <= bx + 8; x++) for (let z = bz - 8; z <= bz + 8; z++) { w.setBlock(x, Y - 1, z, 3); for (let y = Y; y < Y + 5; y++) w.setBlock(x, y, z, 0); }
    g.body.x = bx + 0.5; g.body.y = Y; g.body.z = bz + 0.5; g.body.vx = g.body.vy = g.body.vz = 0; g.yaw = 0;
    await sleep(400);
    g.input.pressed.add('jump'); let top = 0, did = false;
    for (let i = 0; i < 40; i++) { await sleep(25); top = Math.max(top, g.body.y - Y); if (!did && g.body.vy < 1) { g.input.pressed.add('jump'); did = true; } }
    await sleep(700);
    const z0 = g.body.z; g.useAbility(0); await sleep(400);
    const dash = z0 - g.body.z;
    g.combat.energy = 999; g.combat.cooldowns = {};
    const s = g.creatureSim.spawnAt('scuttler', g.body.x + 2, Y, g.body.z); s.health = 4;
    g.useAbility(1); await sleep(300);
    const slamKill = !g.creatureSim.get(s.id);
    g.missions.credits = 300; g.inventory.add('plasteel', 8);
    g.buySuit('bulwark'); g.equipSuit('bulwark');
    g.startOperation('exploration', 1);
    for (let i = 0; i < 40 && g.op.beacons.some((b: G) => !b.y); i++) {
      const b = g.op.beacons.find((x: G) => !x.y);
      g.flying = true; g.body.x = b.x + 0.5; g.body.z = b.z + 4; g.body.y = 90; await sleep(250);
    }
    for (const b of g.op.beacons) { g.body.x = b.x + 0.5; g.body.z = b.z + 0.5; g.body.y = b.y + 3; await sleep(250); }
    await sleep(300);
    return { top, dash, slamKill, suit: g.progression.activeSuit, op: g.op?.status, xp: g.progression.xp + g.progression.rank * 1000 };
  });
  expect(r.top).toBeGreaterThan(2);
  expect(r.dash).toBeGreaterThan(3);
  expect(r.slamKill).toBe(true);
  expect(r.suit).toBe('bulwark');
  expect(r.op).toBe('success');
  await page.evaluate(() => (window as unknown as { __game: G }).__game.uiAction('pause'));
  await page.getByText('Save & quit to menu').click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByText(/Continue/).click();
  await expect(page.locator('.hotbar')).toBeVisible({ timeout: 60_000 });
  const after = await page.evaluate(() => { const p = (window as unknown as { __game: G }).__game.progression; return { suit: p.activeSuit, suits: p.suits.length }; });
  expect(after).toEqual({ suit: 'bulwark', suits: 2 });
  expect(errors).toEqual([]);
});

test('gamepad controls and cinematic boss intro', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop-chrome', 'desktop only');
  test.setTimeout(120_000);
  await context.addInitScript(() => {
    const state = { buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
    (window as unknown as { __pad: typeof state }).__pad = state;
    navigator.getGamepads = () => [{ id: 'Test Pad', index: 0, connected: true, mapping: 'standard', buttons: state.buttons, axes: state.axes, timestamp: 0 } as unknown as Gamepad];
  });
  await page.goto('/?debug=1');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByText('New World').click();
  await page.locator('input[maxlength="32"]').fill('e2e-pad');
  await page.getByText('Create & Play').click();
  await expect(page.locator('.hotbar')).toBeVisible({ timeout: 60_000 });
  type G = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = await page.evaluate(async () => {
    const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
    const g = (window as unknown as { __game: G }).__game, p = (window as unknown as { __pad: G }).__pad;
    const z0 = g.body.z, slot0 = g.inventory.selected, yaw0 = g.yaw;
    p.axes[1] = -1; await sleep(500); p.axes[1] = 0;
    p.buttons[15].pressed = true; await sleep(80); p.buttons[15].pressed = false;
    p.axes[2] = 1; await sleep(250); p.axes[2] = 0;
    return { moved: z0 - g.body.z, slot: g.inventory.selected - slot0, turned: yaw0 - g.yaw };
  });
  expect(r.moved).toBeGreaterThan(1);
  expect(r.slot).toBe(1);
  expect(r.turned).toBeGreaterThan(0.1);
  // Boss operation → intro cinematic → boss bar.
  await page.evaluate(async () => {
    const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
    const g = (window as unknown as { __game: G }).__game;
    g.startOperation('boss', 1);
    const s = g.op; g.flying = true; g.body.x = s.site.x + 0.5; g.body.z = s.site.z + 14; g.body.y = 80;
    for (let i = 0; i < 80 && s.status === 'travel'; i++) { await sleep(100); g.combat.overshield = 40; }
  });
  await expect(page.locator('.cinematic .title-card')).toContainText('CRYSTAL WARDEN', { timeout: 15_000 });
  await page.locator('.cinematic').click();
  await expect(page.locator('.boss-bar')).toBeVisible({ timeout: 8_000 });
});

test('shaders menu: switch Off / Lite / Fancy / Ultra in game without errors', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chrome', 'desktop only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The title screen pings the multiplayer server for the live player count; none runs in this test environment.
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED/.test(m.text())) errors.push(m.text()); });
  await page.goto('/?debug=1');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByText('New World').click();
  await page.locator('input[maxlength="32"]').fill('shader-seed');
  await page.getByText('Create & Play').click();
  await expect(page.locator('.hotbar')).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() => (window.__game as unknown as { uiAction(a: string): void }).uiAction('pause'));
  await page.getByRole('button', { name: 'Settings' }).click();
  const level = () => page.evaluate(() => (window.__game as unknown as { hud: { shaderLevel: string } }).hud.shaderLevel);
  for (const l of ['Fancy', 'Ultra', 'Off', 'Lite']) {
    await page.getByRole('radiogroup', { name: 'Shader level' }).getByRole('radio', { name: new RegExp(`^${l}`) }).click();
    await page.waitForTimeout(1500);
    expect(await level()).toBe(l.toLowerCase());
  }
  // The separate Ultra Pro Max section: on (mirror water, painted sky) and back off, with no errors.
  await page.getByRole('button', { name: 'Turn on Ultra Pro Max' }).click();
  await page.waitForTimeout(2500);
  expect(await level()).toBe('max');
  await page.getByRole('button', { name: /Ultra Pro Max is ON/ }).click();
  await page.waitForTimeout(1500);
  expect(await level()).not.toBe('max');
  await page.getByRole('radiogroup', { name: 'Shader level' }).getByRole('radio', { name: /^Lite/ }).click();
  await page.waitForTimeout(1000);
  // Individual effect switch.
  await page.getByLabel('Water reflections').uncheck();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window.__game as unknown as { fx: { on: Record<string, boolean> } }).fx.on.water)).toBe(false);
  expect(errors).toEqual([]);
});
