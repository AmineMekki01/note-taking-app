const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const note = (id, title, extra = {}) => ({ id, title, body: '', tag: 'Personal', updatedAtMs: 1000 - Number(id), pinned: false, archived: false, reminder: 'No reminder', items: [], ...extra });
const items = [{ id: 'a', text: 'Milk', done: true }, { id: 'b', text: '   ', done: false }, { id: 'c', text: 'Eggs', done: false }];
const NOTES = [note('1', 'Groceries', { body: 'From the market', items }), note('2', 'Title only')];

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const dialog = page => page.getByRole('dialog');
const copy = page => dialog(page).getByRole('button', { name: 'Copy note', exact: true });
const toast = page => dialog(page).getByTestId('copy-toast');
const clipboard = page => page.evaluate(() => navigator.clipboard.readText());
const stored = page => page.evaluate(() => localStorage.getItem('@morrow/notes-v2'));
const open = async (page, title) => {
  await page.getByText(title, { exact: true }).last().click();
  await expect(copy(page)).toBeVisible();
};

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(n => localStorage.setItem('@morrow/notes-v2', JSON.stringify(n)), NOTES);
  await page.goto('/');
  await expect(page.getByText('Groceries').last()).toBeVisible(T);
  await page.evaluate(() => navigator.clipboard.writeText('untouched'));
});

test('copies title, body and checklist in stored order', async ({ page }) => {
  await open(page, 'Groceries');
  await copy(page).click();
  await expect(toast(page)).toHaveText('Copied');
  expect(await clipboard(page)).toBe('Groceries\n\nFrom the market\n\n- [x] Milk\n- [ ] Eggs');
});

test('empty parts are left out', async ({ page }) => {
  await open(page, 'Title only');
  await copy(page).click();
  await expect(toast(page)).toHaveText('Copied');
  expect(await clipboard(page)).toBe('Title only');
});

test('copies unsaved edits without saving them', async ({ page }) => {
  const before = await stored(page);
  await open(page, 'Groceries');
  await dialog(page).getByPlaceholder('Title').fill('Draft title');
  await dialog(page).getByRole('button', { name: 'Edit note text' }).click();
  await dialog(page).getByPlaceholder('Write freely...').fill('Draft body\n\n');
  await copy(page).click();
  await expect(toast(page)).toHaveText('Copied');
  expect(await clipboard(page)).toBe('Draft title\n\nDraft body\n\n- [x] Milk\n- [ ] Eggs');
  expect(await stored(page)).toBe(before);
});

test('toast hides after 2 s, a second copy restarts it, and the editor stays open', async ({ page }) => {
  await open(page, 'Groceries');
  await copy(page).click();
  await expect(toast(page)).toHaveAttribute('aria-live', 'polite');
  await expect(toast(page)).toBeVisible();
  await page.clock.runFor(1500);
  await copy(page).click();
  await page.waitForTimeout(200); // let the second write and re-render land before moving the clock
  await page.clock.runFor(1500);
  await expect(toast(page)).toBeVisible();
  await page.clock.runFor(1000);
  await expect(toast(page)).toHaveCount(0);
  await expect(copy(page)).toBeVisible();
});

test('closing the editor clears the toast', async ({ page }) => {
  await open(page, 'Groceries');
  await copy(page).click();
  await expect(toast(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await open(page, 'Title only');
  await expect(toast(page)).toHaveCount(0);
});

test('a failed write says so', async ({ page }) => {
  await open(page, 'Groceries');
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('denied')); });
  await copy(page).click();
  await expect(toast(page)).toHaveText("Couldn't copy");
  expect(await clipboard(page)).toBe('untouched');
});

test('a blank draft leaves the clipboard alone', async ({ page }) => {
  await open(page, 'Title only');
  await dialog(page).getByPlaceholder('Title').fill('  ');
  await copy(page).click();
  await expect(toast(page)).toHaveText('Nothing to copy');
  expect(await clipboard(page)).toBe('untouched');
});

test('the new-note editor has no Copy', async ({ page }) => {
  await page.getByText('New note', { exact: true }).click();
  await expect(dialog(page).getByPlaceholder('Title')).toBeVisible();
  await expect(copy(page)).toHaveCount(0);
});

test('at 320 wide the toast sits at the top, leaves Close clear and moves nothing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole('tab', { name: 'Notes' }).click(); // on Today the tab bar covers the cards at this size
  await open(page, 'Groceries');
  const heading = dialog(page).getByText('Refine your thought');
  await expect.poll(async () => (await heading.boundingBox()).y).toBeLessThan(400); // slide-in finished
  await page.waitForTimeout(500);
  await copy(page).scrollIntoViewIfNeeded(); // measure after scrolling, so only the toast could move things
  const title = dialog(page).getByPlaceholder('Title');
  const before = await title.boundingBox();
  // Six actions wrap at 320 since Lock (#53); Duplicate and Copy stay on the first row.
  const row = await Promise.all(['Duplicate', 'Copy'].map(name => dialog(page).getByText(name, { exact: true }).boundingBox()));
  expect(new Set(row.map(box => box.y)).size).toBe(1);
  await copy(page).click();
  const bar = await toast(page).boundingBox();
  expect(bar.height).toBeLessThanOrEqual(49);
  const head = await heading.boundingBox();
  expect(bar.y).toBeLessThan(head.y + head.height); // over the heading,
  expect(bar.y + bar.height).toBeLessThan((await copy(page).boundingBox()).y); // well clear of the actions
  expect(await title.boundingBox()).toEqual(before);
  await dialog(page).getByRole('button', { name: 'Close editor' }).click(); // the X button; fails if the toast covers it
  await expect(dialog(page)).toHaveCount(0);
});
