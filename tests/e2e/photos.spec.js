const { test, expect } = require('@playwright/test');
const { PNG } = require('pngjs');

const NOTES = '@morrow/notes-v2';
const TAGS = '@morrow/tags';
const SCHEMA = '@morrow/schema';
const T = { timeout: 60_000 };
const now = Date.now();
const note = (id, title, extra = {}) => ({ id, title, body: '', tagId: 'personal', updatedAtMs: now - Number(id) * 1000, pinned: false, archived: false, reminder: 'No reminder', items: [], photos: [], ...extra });
// A solid w×h PNG, so each test image is real and its size is known.
const png = (w, h, [r, g, b]) => { const img = new PNG({ width: w, height: h }); for (let i = 0; i < w * h; i++) img.data.set([r, g, b, 255], i * 4); return PNG.sync.write(img); };
const dataUri = buf => `data:image/png;base64,${buf.toString('base64')}`;
const RED = png(64, 48, [200, 40, 40]);
const BLUE = png(30, 60, [40, 60, 200]);
const P1 = { id: 'p1', uri: dataUri(RED), width: 64, height: 48 };
const P2 = { id: 'p2', uri: dataUri(BLUE), width: 30, height: 60 };

// Seed only on the first load so reloads see whatever the app left behind.
// window.__storageFull makes every notes write throw, like a full localStorage.
const seed = (page, notes) => page.addInitScript(e => {
  const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) { if (window.__storageFull && k === '@morrow/notes-v2') throw new DOMException('full', 'QuotaExceededError'); return setItem.call(this, k, v); };
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  Object.entries(e).forEach(([k, v]) => localStorage.setItem(k, v));
}, { [NOTES]: JSON.stringify(notes), [TAGS]: JSON.stringify([{ id: 'personal', name: 'Personal', color: 'softGreen' }]), [SCHEMA]: '4' });
const stored = async page => JSON.parse(await page.evaluate(k => localStorage.getItem(k), NOTES));
const open = async page => { await page.goto('/'); await expect(page.getByTestId('quick-add')).toBeVisible(T); };
const editor = page => page.getByRole('dialog').first();
const openNote = async (page, title) => {
  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByText(title, { exact: true }).click();
  await expect(editor(page).getByText('PHOTOS', { exact: true })).toBeVisible();
};
const choose = async (page, buffer, name = 'photo.png') => {
  const chooser = page.waitForEvent('filechooser');
  await editor(page).getByRole('button', { name: 'Add photo' }).click();
  await (await chooser).setFiles({ name, mimeType: 'image/png', buffer });
};
const tile = (page, name) => editor(page).getByRole('button', { name, exact: true });
// The tile's image has loaded (natural size known), not just its box.
const loaded = locator => expect.poll(() => locator.locator('img').evaluate(img => img.complete && img.naturalWidth)).toBeGreaterThan(0);

test('choose an image, Save, reload: the photo shows in the note', async ({ page }) => {
  await seed(page, [note('1', 'Whiteboard')]);
  await open(page);
  await openNote(page, 'Whiteboard');
  await expect(editor(page).getByRole('button', { name: /^Photo / })).toHaveCount(0);
  await choose(page, RED);
  await loaded(tile(page, 'Photo 1 of 1'));
  await editor(page).getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const [saved] = await stored(page);
  expect(saved.photos).toEqual([{ id: expect.any(String), uri: dataUri(RED), width: 64, height: 48 }]);

  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await openNote(page, 'Whiteboard');
  await loaded(tile(page, 'Photo 1 of 1'));
});

test('new note: Save & add another saves the photo and starts the next note with none', async ({ page }) => {
  await seed(page, []);
  await open(page);
  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByRole('button', { name: 'Create a new note' }).click();
  await expect(editor(page).getByText('PHOTOS', { exact: true })).toBeVisible();
  await choose(page, RED);
  await expect(tile(page, 'Photo 1 of 1')).toBeVisible();
  await editor(page).getByPlaceholder('Title').fill('Receipt');
  await editor(page).getByText('Save & add another').click();
  await expect(editor(page).getByPlaceholder('Title')).toHaveValue('');
  await expect(editor(page).getByRole('button', { name: /^Photo / })).toHaveCount(0);
  expect((await stored(page)).find(n => n.title === 'Receipt').photos).toHaveLength(1);
});

test('photos have n-of-total labels; the viewer opens, Esc closes only it and focus returns', async ({ page }) => {
  await seed(page, [note('1', 'Two photos', { photos: [P1, P2] })]);
  await open(page);
  await openNote(page, 'Two photos');
  await expect(tile(page, 'Photo 1 of 2')).toBeVisible();
  await expect(tile(page, 'Photo 2 of 2')).toBeVisible();
  await tile(page, 'Photo 2 of 2').click();
  const close = page.getByRole('button', { name: 'Close photo' });
  await expect(close).toBeFocused();
  await expect(page.getByText('2 of 2', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Photo 2 of 2' })).toBeVisible();
  // Esc with a dirty draft: the viewer closes, the editor stays without asking.
  await page.keyboard.press('Escape');
  await expect(close).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(editor(page).getByText('PHOTOS', { exact: true })).toBeVisible();
  await expect(tile(page, 'Photo 2 of 2')).toBeFocused();
  // ✕ closes it too; one photo hides the counter.
  await tile(page, 'Photo 1 of 2').click();
  await page.getByRole('button', { name: 'Close photo' }).click();
  await expect(close).toHaveCount(0);
});

test('Remove asks first, the tile goes, Save keeps it gone after reload; Cancel keeps it', async ({ page }) => {
  await seed(page, [note('1', 'Two photos', { photos: [P1, P2] })]);
  await open(page);
  // The real browser confirm, not a stub: it takes focus from the page, which a sync stub hides (QA #45).
  const asked = [];
  let answer = false;
  page.on('dialog', d => { asked.push(d.message()); answer ? d.accept() : d.dismiss(); });
  const remove = () => page.getByRole('button', { name: 'Remove photo' }).click();

  await openNote(page, 'Two photos');
  await tile(page, 'Photo 1 of 2').click();
  await remove();
  await expect.poll(() => asked).toEqual(['Remove photo?\n\nIt will be removed from this note when you save.']);
  await expect(page.getByRole('button', { name: 'Close photo' })).toBeVisible();
  await expect(tile(page, 'Photo 1 of 2')).toHaveCount(1);

  answer = true;
  await remove();
  await expect(page.getByRole('button', { name: 'Close photo' })).toHaveCount(0);
  await expect(tile(page, 'Photo 1 of 1')).toBeVisible();
  await expect(tile(page, 'Add photo')).toBeFocused();
  await page.waitForTimeout(500); // and it stays there once the viewer's fade-out ends
  await expect(tile(page, 'Add photo')).toBeFocused();
  await tile(page, 'Photo 1 of 1').click();
  await expect(page.getByText(/ of /)).toHaveCount(0); // no '1 of 1' counter
  await page.getByRole('button', { name: 'Close photo' }).click();
  await editor(page).getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  expect((await stored(page))[0].photos).toEqual([P2]);
  await openNote(page, 'Two photos');
  await expect(tile(page, 'Photo 1 of 1')).toBeVisible();
});

test('320x640, real confirm: removing the last of 3 photos leaves focus on Add photo, not Save (QA #45)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seed(page, [note('1', 'Three photos', { photos: [P1, P2, { ...P1, id: 'p3' }] })]);
  await open(page);
  page.on('dialog', d => d.accept());
  await openNote(page, 'Three photos');
  await tile(page, 'Photo 3 of 3').click();
  await page.getByRole('button', { name: 'Remove photo' }).click();
  await expect(tile(page, 'Photo 2 of 2')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(tile(page, 'Add photo')).toBeFocused();
});

test('only photos changed: closing asks to discard, and Discard keeps the saved photos', async ({ page }) => {
  await seed(page, [note('1', 'One photo', { photos: [P1] }), note('2', 'No photo')]);
  await open(page);
  await openNote(page, 'No photo');
  await choose(page, BLUE);
  await expect(tile(page, 'Photo 1 of 1')).toBeVisible();
  await editor(page).getByRole('button', { name: 'Close editor' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Discard changes?' })).toBeVisible();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.evaluate(() => { window.confirm = () => true; });
  await page.getByText('One photo', { exact: true }).click();
  await tile(page, 'Photo 1 of 1').click();
  await page.getByRole('button', { name: 'Remove photo' }).click();
  await editor(page).getByRole('button', { name: 'Close editor' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Discard changes?' })).toBeVisible();
  await page.getByRole('button', { name: 'Discard' }).click();

  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  const notes = await stored(page);
  expect(notes.find(n => n.id === '1').photos).toEqual([P1]);
  expect(notes.find(n => n.id === '2').photos).toEqual([]);
});

test('storage full on Save: a message, the editor stays open with the draft', async ({ page }) => {
  await seed(page, [note('1', 'Whiteboard', { body: 'Keep this text' })]);
  await open(page);
  await openNote(page, 'Whiteboard');
  await choose(page, RED);
  await expect(tile(page, 'Photo 1 of 1')).toBeVisible();
  await page.evaluate(() => { window.__storageFull = true; });
  await editor(page).getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByTestId('copy-toast')).toHaveText("Couldn't save: storage is full. Remove a photo and try again.");
  await expect(editor(page).getByText('Keep this text')).toBeVisible();
  await expect(tile(page, 'Photo 1 of 1')).toBeVisible();
  await page.evaluate(() => { window.__storageFull = false; });
  await editor(page).getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await stored(page))[0].photos).toHaveLength(1);
});

test('a missing photo shows as unavailable and can still be opened and removed', async ({ page }) => {
  await seed(page, [note('1', 'Lost photo', { photos: [{ id: 'gone', uri: 'file:///nowhere/gone.jpg', width: 1, height: 1 }, P2] })]);
  await open(page);
  await openNote(page, 'Lost photo');
  await expect(tile(page, 'Photo 1 of 2, unavailable')).toBeVisible();
  await expect(tile(page, 'Photo 2 of 2')).toBeVisible();
  await tile(page, 'Photo 1 of 2, unavailable').click();
  await expect(page.getByRole('button', { name: 'Remove photo' })).toBeVisible();
});

test('Duplicate gives the copy its own photo ids', async ({ page }) => {
  await seed(page, [note('1', 'Original', { photos: [P1] })]);
  await open(page);
  await openNote(page, 'Original');
  await editor(page).getByText('Duplicate', { exact: true }).click();
  await expect.poll(async () => (await stored(page)).length).toBe(2);
  const copy = (await stored(page)).find(n => n.title === 'Original (copy)');
  expect(copy.photos).toEqual([{ ...P1, id: expect.any(String) }]);
  expect(copy.photos[0].id).not.toBe('p1');
});

test('storage full on Duplicate: a message, no copy, and later changes still save (QA #45)', async ({ page }) => {
  await seed(page, [note('1', 'Original', { photos: [P1] })]);
  await open(page);
  await openNote(page, 'Original');
  await page.evaluate(() => { window.__storageFull = true; });
  await editor(page).getByText('Duplicate', { exact: true }).click();
  await expect(page.getByTestId('copy-toast')).toHaveText("Couldn't duplicate: storage is full. Remove a photo and try again.");
  await expect(editor(page).getByText('PHOTOS', { exact: true })).toBeVisible(); // the editor stays open
  await page.evaluate(() => { window.__storageFull = false; });
  await editor(page).getByRole('button', { name: 'Close editor' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0); // slid out: its focus trap would take the quick-add Enter
  await expect(page.getByText('Original (copy)')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.getByTestId('quick-add').fill('Buy milk after duplicate');
  await page.getByTestId('quick-add').press('Enter');
  await expect.poll(async () => (await stored(page)).map(n => n.title)).toEqual(['Buy milk after duplicate', 'Original']);
});

test('a file that is not an image: "Couldn\'t add photo", no tile (QA #45)', async ({ page }) => {
  await seed(page, [note('1', 'Books')]);
  await open(page);
  await openNote(page, 'Books');
  const chooser = page.waitForEvent('filechooser');
  await editor(page).getByRole('button', { name: 'Add photo' }).click();
  await (await chooser).setFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a photo') });
  await expect(page.getByTestId('copy-toast')).toHaveText("Couldn't add photo");
  await expect(editor(page).getByRole('button', { name: /^Photo / })).toHaveCount(0);
});
