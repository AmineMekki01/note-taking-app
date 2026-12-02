const { test, expect } = require('@playwright/test');
const { PNG } = require('pngjs');

const NOTES = '@morrow/notes-v2';
const T = { timeout: 60_000 };
const now = Date.now();
const note = (id, title, extra = {}) => ({ id, title, body: 'Body text', tagId: 'personal', updatedAtMs: now - Number(id) * 1000, pinned: false, archived: false, reminder: 'No reminder', items: [], photos: [], ...extra });
const png = (w, h, [r, g, b]) => { const img = new PNG({ width: w, height: h }); for (let i = 0; i < w * h; i++) img.data.set([r, g, b, 255], i * 4); return PNG.sync.write(img); };
const dataUri = buf => `data:image/png;base64,${buf.toString('base64')}`;
const photo = (id, rgb) => ({ id, uri: dataUri(png(40, 30, rgb)), width: 40, height: 30 });
const THREE = [photo('p1', [200, 40, 40]), photo('p2', [40, 60, 200]), photo('p3', [40, 160, 60])];

const seed = (page, notes) => page.addInitScript(e => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  Object.entries(e).forEach(([k, v]) => localStorage.setItem(k, v));
}, { [NOTES]: JSON.stringify(notes), '@morrow/tags': JSON.stringify([{ id: 'personal', name: 'Personal', color: 'softGreen' }]), '@morrow/schema': '4' });
const stored = async page => JSON.parse(await page.evaluate(k => localStorage.getItem(k), NOTES));
const open = async page => { await page.goto('/'); await expect(page.getByTestId('quick-add')).toBeVisible(T); await page.getByRole('tab', { name: 'Notes' }).click(); };
// The card: the nearest ancestor of the title that also holds the Pin button.
const card = (page, title) => page.getByText(title, { exact: true }).locator('xpath=ancestor::*[.//*[@aria-label="Pin note" or @aria-label="Unpin note"]][1]');
const loaded = locator => expect.poll(() => locator.locator('img').evaluate(img => img.complete && img.naturalWidth)).toBeGreaterThan(0);

test('cards: 3 photos show one thumbnail and +2; 1 photo has no pill; no photos has no image', async ({ page }) => {
  await seed(page, [note('1', 'Three', { photos: THREE }), note('2', 'One', { photos: [THREE[0]] }), note('3', 'None')]);
  await open(page);

  const three = card(page, 'Three').getByRole('img', { name: '3 photos', exact: true });
  await expect(three).toHaveCount(1);
  await loaded(three);
  await expect(three.locator('img')).toHaveAttribute('src', THREE[0].uri);
  await expect(three.getByText('+2', { exact: true })).toBeVisible();

  const one = card(page, 'One').getByRole('img', { name: '1 photo', exact: true });
  await expect(one).toHaveCount(1);
  await expect(one.getByText(/^\+/)).toHaveCount(0);

  await expect(card(page, 'None').getByRole('img')).toHaveCount(0);

  // Thumbnail is part of the card: tapping it opens the note.
  await three.click();
  await expect(page.getByRole('dialog').getByText('PHOTOS', { exact: true })).toBeVisible();
});

test('a broken photo shows the placeholder icon and still the +N pill', async ({ page }) => {
  await seed(page, [note('1', 'Broken', { photos: [{ id: 'x', uri: 'file:///missing.jpg', width: 1, height: 1 }, THREE[1]] })]);
  await open(page);
  const thumb = card(page, 'Broken').getByRole('img', { name: '2 photos', exact: true });
  await expect(thumb.locator('img')).toHaveCount(0);
  await expect(thumb.getByText('+1', { exact: true })).toBeVisible();
});

test('320x640: thumbnail fits and the star stays visible and tappable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seed(page, [note('1', 'A very long title that will not fit in the narrow card at all', { body: 'Long body '.repeat(30), photos: THREE })]);
  await open(page);
  const c = card(page, 'A very long title that will not fit in the narrow card at all');
  const pin = c.getByRole('button', { name: 'Pin note' });
  const [cb, pb, tb] = await Promise.all([c.boundingBox(), pin.boundingBox(), c.getByRole('img').boundingBox()]);
  expect(tb.width).toBe(48);
  expect(pb.x + pb.width).toBeLessThanOrEqual(cb.x + cb.width);
  expect(pb.x).toBeGreaterThanOrEqual(tb.x + tb.width);
  await pin.click();
  await expect(c.getByRole('button', { name: 'Unpin note' })).toBeVisible();
});

test('Duplicate, then Delete forever the copy: the original keeps its photos', async ({ page }) => {
  await seed(page, [note('1', 'Original', { photos: THREE })]);
  await open(page);
  await page.getByText('Original', { exact: true }).click();
  await page.getByRole('dialog').getByText('Duplicate', { exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card(page, 'Original (copy)').getByRole('img', { name: '3 photos' })).toBeVisible();

  // Trash the copy, then Delete forever.
  await page.getByText('Original (copy)', { exact: true }).click();
  await page.getByRole('dialog').getByText('Delete', { exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.evaluate(() => { window.confirm = () => true; });
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /^Trash, / }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete Original (copy) forever' }).click();
  await expect.poll(async () => (await stored(page)).map(n => n.title)).toEqual(['Original']);
  await page.getByRole('dialog').getByRole('button', { name: /^Close/ }).first().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Notes' }).click();
  const thumb = card(page, 'Original').getByRole('img', { name: '3 photos', exact: true });
  await loaded(thumb);
  await expect(thumb.getByText('+2', { exact: true })).toBeVisible();
  await page.getByText('Original', { exact: true }).click();
  const editor = page.getByRole('dialog');
  for (const n of [1, 2, 3]) await loaded(editor.getByRole('button', { name: `Photo ${n} of 3`, exact: true }));
  await expect(editor.getByRole('button', { name: /unavailable/ })).toHaveCount(0);
  expect((await stored(page))[0].photos).toEqual(THREE);
});
