const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const tab = (page, name) => page.getByText(name, { exact: true }).last().click();
const chip = page => page.getByRole('switch', { name: /^Pinned first/ });
const expectCount = async (page, n) => {
  await expect(chip(page)).toHaveAccessibleName(`Pinned first, ${n} pinned`);
  await expect(chip(page).getByText(String(n), { exact: true })).toBeVisible();
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await tab(page, 'Notes');
});

test('count follows pin, unpin, archive and restore', async ({ page }) => {
  await expectCount(page, 1);
  await page.getByRole('button', { name: 'Pin note', exact: true }).first().click();
  await expectCount(page, 2);
  await page.getByRole('button', { name: 'Unpin note' }).last().click();
  await expectCount(page, 1);

  // The pinned starter note: archiving it takes the count to zero, restoring brings it back.
  const title = 'Ideas for the weekend';
  await page.getByText(title).click();
  await page.getByText('Archive', { exact: true }).last().click();
  await expectCount(page, 0);
  await page.getByRole('button', { name: 'View archived notes' }).click();
  await page.getByText(title).click();
  await page.getByText('Restore', { exact: true }).click();
  await page.getByRole('button', { name: 'View active notes' }).click();
  await expectCount(page, 1);
});

test('search and tag filters leave the count alone', async ({ page }) => {
  await page.getByPlaceholder('Search all your thoughts').fill('zzz');
  await expect(page.getByText('No matches')).toBeVisible();
  await expectCount(page, 1);
  await page.getByRole('button', { name: 'Clear search' }).click();
  for (const name of [/^Work \d/, /^Learning \d/, /^All \d/]) {
    await page.getByRole('button', { name }).click();
    await expectCount(page, 1);
  }
});

test('chip has its own gold colours and reports its state, off and on', async ({ page }) => {
  const paint = () => chip(page).evaluate(el => {
    const [icon, label, count] = [...el.children].map(child => getComputedStyle(child));
    const box = getComputedStyle(el);
    return { bg: box.backgroundColor, border: box.borderTopColor, icon: icon.color, label: label.color, count: count.color, weight: label.fontWeight };
  });
  const tags = () => page.getByRole('button', { name: /^(All|Work) \d/ }).evaluateAll(els => els.map(el =>
    [el, ...el.children].map(node => { const s = getComputedStyle(node); return [s.color, s.backgroundColor, s.borderTopColor, s.fontWeight]; })));
  const size = locator => locator.evaluate(el => { const s = getComputedStyle(el); return [s.fontSize, s.minWidth]; });
  const colours = (bg, border, text, weight) => ({ bg, border, icon: text, label: text, count: text, weight });
  const off = colours('rgb(255, 255, 255)', 'rgb(232, 201, 143)', 'rgb(138, 95, 20)', '600');
  const on = colours('rgb(255, 244, 221)', 'rgb(213, 150, 53)', 'rgb(122, 84, 16)', '800');
  const tagsBefore = await tags();

  expect(await size(chip(page).getByText('1', { exact: true }))).toEqual(await size(page.getByRole('button', { name: /^Work \d/ }).getByText(/^\d+$/)));
  await expect(chip(page)).not.toBeChecked();
  await expect.poll(paint).toEqual(off);
  await chip(page).click();
  await expect(chip(page)).toBeChecked();
  await expect.poll(paint).toEqual(on);
  expect(await tags()).toEqual(tagsBefore);
  await chip(page).click();
  await expect(chip(page)).not.toBeChecked();
  await expect.poll(paint).toEqual(off);
});

test('at 320px a 3-digit count keeps the sort label and chip on one line', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('@morrow/notes-v2', JSON.stringify(
    Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, title: `Note ${i}`, body: '', tag: 'Work', pinned: true, archived: false, createdAt: i, updatedAt: i })))));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await tab(page, 'Notes');
  await expectCount(page, 100);
  const sort = await page.getByText(/^Sorted by/).boundingBox();
  const pin = await chip(page).boundingBox();
  expect(sort.height).toBeLessThan(20);
  expect(pin.height).toBeLessThanOrEqual(36);
  // Same row: the label is top-aligned in the bar (sortRow alignSelf), so check overlap rather than centres.
  expect(sort.y).toBeGreaterThanOrEqual(pin.y - 1);
  expect(sort.y + sort.height).toBeLessThanOrEqual(pin.y + pin.height + 1);
  expect(pin.x).toBeGreaterThan(sort.x + sort.width);
  expect(pin.x + pin.width).toBeLessThanOrEqual(320);
});
