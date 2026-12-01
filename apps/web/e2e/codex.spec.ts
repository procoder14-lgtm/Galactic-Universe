import { expect, test } from '@playwright/test';

const CATS = ['Start Here', 'Story & Lore', 'Objectives', 'Planets', 'Creatures', 'Droids', 'Factions', 'Weapons', 'Vehicles', 'Blocks & Materials', 'Technology', 'Biomes', 'Survival', 'Glossary'];

test('Galactic Codex: every category, search, navigation, bookmarks and saved progress', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED/.test(m.text())) errors.push(m.text()); });
  await page.goto('/');
  // Every title-screen button is present.
  for (const name of ['Play', 'Multiplayer', 'Settings', 'Skins', 'Credits', 'Quit']) await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  await page.getByRole('button', { name: /GALACTIC CODEX/ }).click();
  await expect(page.locator('.cx-home')).toBeVisible();

  // Every category opens and lists pages; each first page opens.
  for (const c of CATS) {
    await page.locator('.cx-card', { hasText: c }).first().click();
    await expect(page.locator('.cx-cat h2')).toHaveText(c);
    const rows = page.locator('.cx-row');
    expect(await rows.count()).toBeGreaterThan(0);
    await rows.first().click();
    await expect(page.locator('.cx-entry h2')).toBeVisible();
    await page.locator('.cx-brand').click();
  }

  // Beginner guide: complete step 1, it moves on and is remembered.
  await page.getByRole('button', { name: /START HERE/ }).click();
  await expect(page.locator('.cx-entry h2')).toContainText('Welcome');
  await page.getByRole('button', { name: /Got it — next step/ }).click();
  await expect(page.locator('.cx-entry h2')).toContainText('Understanding your character');
  // Next / previous.
  await page.locator('.cx-pager button').last().click();
  await expect(page.locator('.cx-entry h2')).toContainText('controls');
  await page.locator('.cx-pager button').first().click();
  await expect(page.locator('.cx-entry h2')).toContainText('character');
  // Bookmark it.
  await page.getByRole('button', { name: '☆ Bookmark' }).click();

  // Search.
  await page.getByRole('searchbox', { name: 'Search the Codex' }).fill('saber');
  await expect(page.locator('.cx-row').first()).toContainText(/Saber/i);
  await page.getByRole('searchbox', { name: 'Search the Codex' }).fill('');

  // Progress survives a reload.
  await page.reload();
  await page.getByRole('button', { name: /GALACTIC CODEX/ }).click();
  await expect(page.locator('.cx-ring').first()).toContainText('1/11');
  await page.getByRole('button', { name: /Bookmarks/ }).click();
  await expect(page.locator('.cx-row')).toContainText('Understanding your character');
  // Close back to the title screen.
  await page.locator('.cx-icon').first().click();
  await page.locator('.cx-icon').first().click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
