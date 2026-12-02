const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const now = Date.now();
const note = (id, title, extra = {}) => ({ id, title, body: '', tag: 'Personal', updatedAtMs: now - Number(id), pinned: false, archived: false, reminder: 'No reminder', ...extra });
const tab = (page, name) => page.getByText(name, { exact: true }).last().click();
const toast = page => page.getByTestId('undo-toast');
const undo = page => page.getByRole('button', { name: 'Undo archive' });
const archiveCount = page => page.getByTestId('archive-toggle');
const archive = async (page, title) => {
  await page.getByText(title, { exact: true }).click();
  await page.getByText('Archive', { exact: true }).click();
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
};

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(n => localStorage.setItem('@morrow/notes-v2', JSON.stringify(n)),
    [note('1', 'First note'), note('2', 'Second note'), note('3', 'Old note', { archived: true })]);
  await page.goto('/');
  await expect(page.getByText('First note')).toBeVisible(T);
  await tab(page, 'Notes');
});

test('archiving shows the toast; Undo restores the note and the count', async ({ page }) => {
  await expect(archiveCount(page)).toHaveText('Archive · 1');
  await archive(page, 'First note');
  await expect(toast(page).getByText('Note archived', { exact: true })).toBeVisible();
  await expect(archiveCount(page)).toHaveText('Archive · 2');
  await undo(page).click();
  await expect(toast(page)).toHaveCount(0);
  await expect(page.getByText('First note', { exact: true })).toBeVisible();
  await expect(archiveCount(page)).toHaveText('Archive · 1');
});

test('toast hides after about 5 s and the note stays archived', async ({ page }) => {
  await archive(page, 'First note');
  await page.clock.runFor(3000);
  await expect(toast(page)).toBeVisible();
  await page.clock.runFor(2500);
  await expect(toast(page)).toHaveCount(0);
  await expect(page.getByText('First note', { exact: true })).toHaveCount(0);
  await expect(archiveCount(page)).toHaveText('Archive · 2');
});

test('switching tab hides the toast for good; toggling the archive view does not', async ({ page }) => {
  await archive(page, 'First note');
  await archiveCount(page).click();
  await expect(undo(page)).toBeVisible();
  await tab(page, 'Today');
  await expect(toast(page)).toHaveCount(0);
  await tab(page, 'Notes');
  await expect(toast(page)).toHaveCount(0);
});

test('a second archive replaces the toast, restarts the timer, and Undo restores the second note', async ({ page }) => {
  await archive(page, 'First note');
  await page.clock.runFor(3000);
  await archive(page, 'Second note');
  await page.clock.runFor(3000);
  await expect(toast(page)).toHaveCount(1);
  await undo(page).click();
  await expect(page.getByText('Second note', { exact: true })).toBeVisible();
  await expect(page.getByText('First note', { exact: true })).toHaveCount(0);
});

test('no stale Undo once the note is restored from the editor; delete replaces it with the Trash toast', async ({ page }) => {
  await archive(page, 'First note');
  await archiveCount(page).click();
  await page.getByText('First note', { exact: true }).click();
  await page.getByText('Restore', { exact: true }).click();
  await expect(toast(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'View active notes' }).click();
  await page.getByText('Second note', { exact: true }).click();
  await page.getByText('Delete', { exact: true }).click();
  await expect(page.getByText('Second note', { exact: true })).toHaveCount(0);
  await expect(toast(page).getByText('Moved to Trash', { exact: true })).toBeVisible();
  await expect(undo(page)).toHaveCount(0);
});

test('archive then delete: one toast, the latest one', async ({ page }) => {
  await archive(page, 'First note');
  await page.getByText('Second note', { exact: true }).click();
  await page.getByText('Delete', { exact: true }).click();
  await expect(toast(page)).toHaveCount(1);
  await expect(toast(page).getByText('Moved to Trash', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo delete' }).click();
  await expect(page.getByText('Second note', { exact: true })).toBeVisible();
  // First note stays archived.
  await expect(archiveCount(page)).toHaveText('Archive · 2');
});

test('on a 320 wide screen the toast stays clear of the + button', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await archive(page, 'First note');
  const bar = await toast(page).boundingBox();
  const fab = await page.getByLabel('Create a new note').boundingBox();
  expect(bar.x + bar.width).toBeLessThanOrEqual(fab.x - 11);
  expect(bar.height).toBeLessThanOrEqual(57);
});
