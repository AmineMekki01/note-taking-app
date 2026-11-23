const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const now = Date.now();
const note = (id, title, extra = {}) => ({ id, title, body: '', tag: 'Personal', updatedAtMs: now - Number(id), pinned: false, archived: false, reminder: 'No reminder', ...extra });
const seed = (page, notes) => page.addInitScript(n => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  localStorage.setItem('@morrow/notes-v2', JSON.stringify(n));
}, notes);
const tab = (page, name) => page.getByText(name, { exact: true }).last().click();
const stat = (page, label) => page.getByText(label, { exact: true }).locator('xpath=preceding-sibling::*[1]');

test('archive a pinned note, view it, restore it: pin kept, counts and lists follow', async ({ page }) => {
  await seed(page, [note('1', 'Pinned reminder', { pinned: true, reminder: 'Tomorrow morning' }), note('2', 'Plain note')]);
  await page.goto('/');
  await expect(stat(page, 'active notes')).toHaveText('2', T);
  await expect(stat(page, 'reminders')).toHaveText('1');
  await expect(stat(page, 'starred')).toHaveText('1');

  // Archive from the editor.
  await page.getByText('Pinned reminder').last().click();
  await page.getByText('Archive', { exact: true }).click();

  await expect(stat(page, 'active notes')).toHaveText('1');
  await expect(stat(page, 'reminders')).toHaveText('0');
  await expect(stat(page, 'starred')).toHaveText('0');
  await expect(page.getByText('Pinned reminder')).toHaveCount(0);
  await tab(page, 'Reminders');
  await expect(page.getByText('Pinned reminder')).toHaveCount(0);
  await tab(page, 'Notes');
  await expect(page.getByText('Pinned reminder')).toHaveCount(0);
  await expect(page.getByText('Plain note')).toBeVisible();

  // Archived view lists it, still starred.
  await page.getByRole('button', { name: 'View archived notes' }).click();
  await expect(page.getByText('Pinned reminder')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unpin note' })).toHaveCount(1);
  await expect(page.getByText('Plain note')).toHaveCount(0);

  // Restore: back in the main list, still pinned.
  await page.getByText('Pinned reminder').click();
  await page.getByText('Restore', { exact: true }).click();
  await expect(page.getByText('Nothing in your archive')).toBeVisible();
  await page.getByRole('button', { name: 'View active notes' }).click();
  await expect(page.getByText('Pinned reminder')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unpin note' })).toHaveCount(1);
  await tab(page, 'Today');
  await expect(stat(page, 'active notes')).toHaveText('2');
  await expect(stat(page, 'starred')).toHaveText('1');
});

test('empty archive shows its empty state; toggle returns to active; search wins', async ({ page }) => {
  await seed(page, [note('1', 'Only note')]);
  await page.goto('/');
  await tab(page, 'Notes');
  await page.getByRole('button', { name: 'View archived notes' }).click();
  await expect(page.getByText('Nothing in your archive')).toBeVisible(T);
  await page.getByPlaceholder('Search all your thoughts').fill('zzz');
  await expect(page.getByText('No matches')).toBeVisible();
  await expect(page.getByText('Nothing in your archive')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await page.getByRole('button', { name: 'View active notes' }).click();
  await expect(page.getByText('Only note')).toBeVisible();
  await expect(page.getByText('Nothing in your archive')).toHaveCount(0);
});

test('Settings > Archive opens the archived view', async ({ page }) => {
  await seed(page, [note('1', 'Shelved', { archived: true, pinned: true })]);
  await page.goto('/');
  await tab(page, 'Settings');
  await page.getByText('Archive', { exact: true }).click();
  await expect(page.getByText('Shelved')).toBeVisible(T);
  await expect(page.getByRole('button', { name: 'Unpin note' })).toHaveCount(1);
});
