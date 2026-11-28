const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const note = (id, title, extra = {}) => ({ id, title, body: '', tag: 'Personal', updatedAtMs: 1000 - Number(id), pinned: false, archived: false, reminder: 'No reminder', items: [], ...extra });
const NOTES = [note('1', 'Groceries', { body: 'From the market', items: [{ id: 'a', text: 'Milk', done: true }] }), note('2', 'Title only')];
const TEXT = 'Groceries\n\nFrom the market\n\n- [x] Milk';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const dialog = page => page.getByRole('dialog');
const share = page => dialog(page).getByRole('button', { name: 'Share note', exact: true });
const toast = page => dialog(page).getByTestId('copy-toast');
const clipboard = page => page.evaluate(() => navigator.clipboard.readText());
const shares = page => page.evaluate(() => window.__shares);
const open = async (page, title) => {
  await page.getByText(title, { exact: true }).last().click();
  await expect(share(page)).toBeVisible();
};
/* mode: 'ok' resolves, 'pending' never settles, otherwise rejects with an error of that name */
const stub = (page, mode) => page.evaluate(m => {
  window.__shares = [];
  navigator.share = data => { window.__shares.push({ ...data }); return m === 'ok' ? Promise.resolve() : m === 'pending' ? new Promise(() => {}) : Promise.reject(new DOMException('no', m)); };
}, mode);

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(n => localStorage.setItem('@morrow/notes-v2', JSON.stringify(n)), NOTES);
  await page.goto('/');
  await expect(page.getByText('Groceries').last()).toBeVisible(T);
  await page.evaluate(() => navigator.clipboard.writeText('untouched'));
});

test('calls navigator.share with the title and note text, no toast', async ({ page }) => {
  await stub(page, 'ok');
  await open(page, 'Groceries');
  await share(page).click();
  await expect.poll(() => shares(page)).toEqual([{ title: 'Groceries', text: TEXT }]);
  await expect(toast(page)).toHaveCount(0);
  expect(await clipboard(page)).toBe('untouched');
  await expect(share(page)).toBeVisible();
});

test('shares unsaved edits', async ({ page }) => {
  await stub(page, 'ok');
  await open(page, 'Groceries');
  await dialog(page).getByPlaceholder('Title').fill('  Draft  ');
  await share(page).click();
  await expect.poll(() => shares(page)).toEqual([{ title: 'Draft', text: 'Draft\n\nFrom the market\n\n- [x] Milk' }]);
});

test('without navigator.share it copies and shows Copied', async ({ page }) => {
  await page.evaluate(() => { delete Navigator.prototype.share; delete navigator.share; });
  await open(page, 'Groceries');
  await share(page).click();
  await expect(toast(page)).toHaveText('Copied');
  expect(await clipboard(page)).toBe(TEXT);
});

test('a cancelled share (AbortError) does nothing', async ({ page }) => {
  await stub(page, 'AbortError');
  await open(page, 'Groceries');
  await share(page).click();
  await expect.poll(() => shares(page)).toHaveLength(1);
  await page.clock.runFor(100);
  await expect(toast(page)).toHaveCount(0);
  expect(await clipboard(page)).toBe('untouched');
});

test('any other share error falls back to the clipboard', async ({ page }) => {
  await stub(page, 'NotAllowedError');
  await open(page, 'Groceries');
  await share(page).click();
  await expect(toast(page)).toHaveText('Copied');
  expect(await clipboard(page)).toBe(TEXT);
});

test('an empty draft shows Nothing to share and opens nothing', async ({ page }) => {
  await stub(page, 'ok');
  await open(page, 'Title only');
  await dialog(page).getByPlaceholder('Title').fill('');
  await share(page).click();
  await expect(toast(page)).toHaveText('Nothing to share');
  expect(await shares(page)).toEqual([]);
  expect(await clipboard(page)).toBe('untouched');
});

test('a second press while the sheet is open is ignored', async ({ page }) => {
  await stub(page, 'pending');
  await open(page, 'Groceries');
  await share(page).click();
  await share(page).click();
  await page.clock.runFor(100);
  expect(await shares(page)).toHaveLength(1);
});

test('Share follows Copy in the Tab order and Enter opens it', async ({ page }) => {
  await stub(page, 'ok');
  await open(page, 'Groceries');
  await expect(dialog(page).getByRole('button', { name: 'Copy note', exact: true })).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Copy note', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(share(page)).toBeFocused();
  await expect(share(page)).toHaveText('Share');
  await page.keyboard.press('Enter');
  await expect.poll(() => shares(page)).toEqual([{ title: 'Groceries', text: TEXT }]);
});
