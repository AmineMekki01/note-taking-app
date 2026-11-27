const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const NOTES_KEY = '@morrow/notes-v2';
const inputs = page => page.getByLabel('Item text');
const texts = page => inputs(page).evaluateAll(els => els.map(el => el.value));
const box = (page, name) => page.getByRole('dialog').getByRole('checkbox', { name, exact: true });
const save = (page, label = 'Save changes') => page.getByText(label, { exact: true }).click();
const open = (page, title) => page.getByText(title, { exact: true }).last().click();

async function load(page) {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await page.getByRole('tab', { name: 'Notes' }).click();
}

async function addItem(page, text) {
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await expect(page.locator('input[aria-label="Item text"]:focus')).toHaveValue('');
  await page.keyboard.type(text);
}

async function newList(page, title, items) {
  await page.getByLabel('Create a new note').click();
  await page.getByPlaceholder('Title').fill(title);
  for (const text of items) await addItem(page, text);
}

test('ticked items move below open ones, and unticking restores their place', async ({ page }) => {
  await load(page);
  await newList(page, 'Shop', ['Milk', 'Eggs', 'Bread']);

  await box(page, 'Milk').click();
  await expect(box(page, 'Milk')).toBeChecked();
  await expect(box(page, 'Eggs')).not.toBeChecked();
  expect(await texts(page)).toEqual(['Eggs', 'Bread', 'Milk']);
  await expect(inputs(page).last()).toHaveCSS('text-decoration-line', 'line-through');

  await addItem(page, 'Jam'); // last among open items, above finished ones
  expect(await texts(page)).toEqual(['Eggs', 'Bread', 'Jam', 'Milk']);

  await box(page, 'Milk').click();
  await expect(box(page, 'Milk')).not.toBeChecked();
  expect(await texts(page)).toEqual(['Milk', 'Eggs', 'Bread', 'Jam']);
});

test('items persist across reopen and reload; blank ones are dropped; removing sticks', async ({ page }) => {
  await load(page);
  await newList(page, 'Shop', ['Milk', 'Eggs', '   ', '']);
  await expect(box(page, 'Empty item')).toHaveCount(2);
  await box(page, 'Milk').click();
  await save(page, 'Save note');

  for (const reload of [false, true]) {
    if (reload) await load(page);
    await open(page, 'Shop');
    await expect(inputs(page)).toHaveCount(2);
    expect(await texts(page)).toEqual(['Eggs', 'Milk']);
    await expect(box(page, 'Milk')).toBeChecked();
    await expect(box(page, 'Eggs')).not.toBeChecked();
    await expect(page.locator('input:focus')).toHaveCount(0);
    await save(page);
  }

  await open(page, 'Shop');
  await page.getByRole('button', { name: 'Remove item Eggs' }).click();
  await page.getByRole('button', { name: 'Remove item Milk' }).click();
  await save(page);
  await open(page, 'Shop');
  await expect(inputs(page)).toHaveCount(0);
});

test('a checklist-only note saves, takes the first item as title, and is searchable', async ({ page }) => {
  await load(page);
  const long = 'Buy a very long list of things for the party on Saturday night';
  await newList(page, '', ['  ', long, 'Candles']);
  await box(page, long).click(); // the title follows stored order, ticked or not
  await save(page, 'Save note');
  await expect(page.getByText(long.slice(0, 40).trim(), { exact: true })).toBeVisible();

  await page.getByPlaceholder('Search all your thoughts').fill('candles');
  await expect(page.getByText('1 note to explore')).toBeVisible();
  await expect(page.getByText(long.slice(0, 40).trim(), { exact: true })).toBeVisible();
});

test('only blank items still counts as empty', async ({ page }) => {
  await load(page);
  await newList(page, '', ['  ']);
  const dialog = page.waitForEvent('dialog');
  page.once('dialog', d => d.dismiss());
  await save(page, 'Save note');
  expect((await dialog).message()).toBe('Add a thought\n\nWrite a title or a note before saving.');
});

test('"Save & add another" empties the checklist and Duplicate copies it', async ({ page }) => {
  await load(page);
  await newList(page, 'First', ['Milk']);
  await save(page, 'Save & add another');
  await expect(page.getByPlaceholder('Title')).toHaveValue('');
  await expect(inputs(page)).toHaveCount(0);
  await page.getByPlaceholder('Title').fill('Second');
  await save(page, 'Save note');

  await open(page, 'First');
  await save(page, 'Duplicate');
  await open(page, 'First (copy)');
  expect(await texts(page)).toEqual(['Milk']);
});

test('missing or bad stored items load without the banner', async ({ page }) => {
  const note = (id, items) => ({ id, title: `Note ${id}`, body: '', tag: 'Work', reminder: 'No reminder', pinned: false, archived: false, updatedAtMs: Number(id), items });
  const notes = [note('1'), note('2', 'nope'), note('3', { text: 'x' }), note('4', [null, 5, { text: 7 }, { text: 'Kept', done: 'yes' }])];
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [NOTES_KEY, JSON.stringify(notes)]);
  await load(page);
  await expect(page.getByTestId('storage-banner')).toHaveCount(0);
  for (const id of ['1', '2', '3']) {
    await open(page, `Note ${id}`);
    await expect(page.getByText('CHECKLIST')).toBeVisible();
    await expect(inputs(page)).toHaveCount(0);
    await save(page);
  }
  await open(page, 'Note 4');
  await expect(inputs(page)).toHaveCount(1);
  await expect(box(page, 'Kept')).toBeChecked();
});

test('a long checklist scrolls on a small screen and nothing is pushed sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 560 });
  await load(page);
  await newList(page, 'Big', ['a very long item '.repeat(8), 'two', 'three', 'four', 'five', 'six']);
  await expect(page.getByRole('button', { name: 'Remove item two' })).toBeInViewport();
  const remove = await page.getByRole('button', { name: /^Remove item a very long/ }).boundingBox();
  expect(remove.x + remove.width).toBeLessThanOrEqual(360);
  await expect(page.getByText('Capture a thought')).toBeInViewport();
  await page.getByText('Save note', { exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByText('Save note', { exact: true })).toBeInViewport();
  await expect(page.getByText('Capture a thought')).toBeInViewport(); // header stays fixed
  await save(page, 'Save note');
  await expect(page.getByText('Capture a thought')).toBeHidden();
});
