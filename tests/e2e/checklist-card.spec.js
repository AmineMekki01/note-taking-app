const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const NOTES_KEY = '@morrow/notes-v2';
const item = (text, done = false) => ({ id: text, text, done });
const note = (title, updatedAtMs, extra) => ({ id: title, title, body: '', tag: 'Work', pinned: false, archived: false, reminder: 'No reminder', updatedAtMs, ...extra });

const LONG = 'an unbroken item '.repeat(10).trim();
const SEED = [
  note('Newer', 300, { body: 'Just text' }),
  note('Shop', 200, { items: [item('Milk', true), item('Eggs'), item('Bread', true), item('Jam'), item('Tea', true)] }),
  note('Older', 100, { items: [item(LONG)] }),
  note('Old list', 50, { archived: true, items: [item('Stamps')] }),
  note('Call', 40, { reminder: 'Tomorrow, 9:00 AM', items: [item('Dentist')] }),
];

// Seed only on the first load so reloads see whatever the app left behind.
async function load(page, tab = 'Notes') {
  await page.addInitScript(([key, value]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(key, value);
  }, [NOTES_KEY, JSON.stringify(SEED)]);
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await page.getByRole('tab', { name: tab }).click();
}

const box = (page, name) => page.getByRole('checkbox', { name, exact: true });
const rows = page => page.getByRole('checkbox').evaluateAll(els => els.map(el => el.getAttribute('aria-label')));
const shopRows = async page => (await rows(page)).filter(name => ['Milk', 'Eggs', 'Bread', 'Jam', 'Tea'].includes(name));
const titles = page => page.getByText(/^(Newer|Shop|Older)$/).allTextContents();
const editorClosed = page => expect(page.getByPlaceholder('Title')).toHaveCount(0);

test('a card shows progress and at most 3 items, open first', async ({ page }) => {
  await load(page);
  await expect(page.getByText('3/5 done', { exact: true })).toBeVisible();
  await expect(page.getByLabel('3 of 5 done')).toBeVisible();
  expect(await shopRows(page)).toEqual(['Eggs', 'Jam', 'Milk']);
  await expect(box(page, 'Milk')).toBeChecked();
  await expect(box(page, 'Eggs')).not.toBeChecked();
  await expect(page.getByText('Milk', { exact: true })).toHaveCSS('text-decoration-line', 'line-through');
  // Only the three notes with items get a label and rows; "Newer" has neither.
  await expect(page.getByText(/^\d+\/\d+ done$/)).toHaveCount(3);
  await expect(page.getByRole('checkbox')).toHaveCount(5);
  // No "0 words" above a checklist; the text note keeps its count.
  await expect(page.getByText('0 words')).toHaveCount(0);
  await expect(page.getByText('2 words')).toBeVisible();
});

test('ticking on the card re-sorts, saves, keeps the note in place and stays on the list', async ({ page }) => {
  await load(page);
  expect(await titles(page)).toEqual(['Newer', 'Shop', 'Older']);

  await box(page, 'Eggs').click();
  await expect(page.getByText('4/5 done', { exact: true })).toBeVisible();
  expect(await shopRows(page)).toEqual(['Jam', 'Milk', 'Eggs']);
  await expect(box(page, 'Eggs')).toBeChecked();
  await editorClosed(page);
  expect(await titles(page)).toEqual(['Newer', 'Shop', 'Older']);
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)).find(n => n.id === 'Shop'), NOTES_KEY))
    .toMatchObject({ updatedAtMs: 200, items: [{ id: 'Milk' }, { id: 'Eggs', done: true }, { id: 'Bread' }, { id: 'Jam' }, { id: 'Tea' }] });

  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(page.getByText('4/5 done', { exact: true })).toBeVisible();
  await expect(box(page, 'Eggs')).toBeChecked();
  expect(await titles(page)).toEqual(['Newer', 'Shop', 'Older']);

  // Unticking puts the item back in its stored place.
  await box(page, 'Eggs').click();
  expect(await shopRows(page)).toEqual(['Eggs', 'Jam', 'Milk']);
});

test('Enter on a card checkbox toggles it without opening the note', async ({ page }) => {
  await load(page);
  await box(page, 'Eggs').focus();
  await page.keyboard.press('Enter');
  await expect(box(page, 'Eggs')).toBeChecked();
  await editorClosed(page);
});

test('the space beside an item still opens the note', async ({ page }) => {
  await load(page);
  const row = await box(page, 'Eggs').boundingBox();
  await page.mouse.click(row.x + row.width + 40, row.y + row.height / 2);
  await expect(page.getByPlaceholder('Title')).toHaveValue('Shop');
});

test('long item text stays on one line inside a 320px card', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await load(page);
  await box(page, LONG).scrollIntoViewIfNeeded();
  const row = await box(page, LONG).boundingBox();
  const star = await page.getByRole('button', { name: 'Pin note' }).nth(2).boundingBox();
  expect(row.height).toBeLessThanOrEqual(34);
  expect(row.x + row.width).toBeLessThanOrEqual(star.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('ticking works on Today, Reminders and Archive', async ({ page }) => {
  await load(page, 'Today');
  await box(page, 'Eggs').click();
  await expect(box(page, 'Eggs')).toBeChecked();
  await editorClosed(page);

  await page.getByRole('tab', { name: 'Reminders' }).click();
  await box(page, 'Dentist').click();
  await expect(box(page, 'Dentist')).toBeChecked();
  await editorClosed(page);

  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByText(/^Archive/).first().click();
  await box(page, 'Stamps').click();
  await expect(box(page, 'Stamps')).toBeChecked(); // still listed, so still archived
  await editorClosed(page);
});
