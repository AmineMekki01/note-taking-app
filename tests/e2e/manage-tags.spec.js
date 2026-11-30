const { test, expect } = require('@playwright/test');

const NOTES = '@morrow/notes-v2';
const TAGS = '@morrow/tags';
const SCHEMA = '@morrow/schema';
const T = { timeout: 60_000 };
const BUILT_IN = [{ id: 'personal', name: 'Personal', color: 'softGreen' }, { id: 'work', name: 'Work', color: 'tagWork' }, { id: 'ideas', name: 'Ideas', color: 'tagIdeas' }, { id: 'learning', name: 'Learning', color: 'tagLearning' }];
const note = (id, title, tagId, extra = {}) => ({ id, title, body: '', tagId, updatedAtMs: 1000 - Number(id), pinned: false, archived: false, reminder: 'No reminder', items: [], ...extra });
const NOTES_V3 = [note('1', 'Quarterly plan', 'work'), note('2', 'Hiring loop', 'work'), note('3', 'Old budget', 'work', { archived: true }), note('4', 'App idea', 'ideas')];
const TEAL = 'rgb(205, 237, 232)'; // light tagTeal

// Seed only on the first load so reloads see whatever the app left behind.
const seed = (page, notes = NOTES_V3, tags = BUILT_IN) => page.addInitScript(e => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  Object.entries(e).forEach(([k, v]) => localStorage.setItem(k, v));
}, { [NOTES]: JSON.stringify(notes), [TAGS]: JSON.stringify(tags), [SCHEMA]: '3' });
const stored = async page => JSON.parse(await page.evaluate(k => localStorage.getItem(k), NOTES));
const storedTags = async page => JSON.parse(await page.evaluate(k => localStorage.getItem(k), TAGS));
const open = async page => { await page.goto('/'); await expect(page.getByTestId('quick-add')).toBeVisible(T); };
const openTags = async page => {
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /^Tags, / }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Tags', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true);
  return sheet;
};
const closeTags = async sheet => { await sheet.getByRole('button', { name: 'Close tags' }).click(); await expect(sheet).toHaveCount(0); };
const bg = locator => locator.evaluate(el => getComputedStyle(el).backgroundColor);
const card = (page, title) => page.locator('div').filter({ has: page.getByText(title, { exact: true }) }).filter({ has: page.getByRole('button', { name: /Pin note|Unpin note/ }) }).last();
// The whole card, including the meta row with the tag label.
const cardWith = (page, title, label) => page.locator('div').filter({ has: page.getByText(title, { exact: true }) }).filter({ has: page.getByText(label, { exact: true }) }).last();

test('create Travel, colour it Teal, tag a note, reload: chip, card dot and filter show Travel in Teal', async ({ page }) => {
  await seed(page);
  await open(page);
  const sheet = await openTags(page);
  await sheet.getByLabel('New tag name').fill('  Travel ');
  await sheet.getByLabel('New tag name').press('Enter');
  await expect(sheet.getByText('Travel', { exact: true })).toBeVisible();
  await expect(sheet.getByLabel('New tag name')).toHaveValue('');
  await expect(sheet.getByLabel('New tag name')).toBeFocused();
  // First unused palette colour: Orange (the built-ins use Green, Blue, Pink, Yellow).
  await sheet.getByRole('button', { name: 'Colour for Travel, Orange' }).click();
  const colours = sheet.getByRole('radiogroup', { name: 'Colour for Travel' });
  await expect(colours.getByRole('radio')).toHaveCount(8);
  await expect(colours.getByRole('radio', { name: 'Orange' })).toHaveAttribute('aria-checked', 'true');
  await colours.getByRole('radio', { name: 'Teal' }).click();
  await expect(colours).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Colour for Travel, Teal' })).toBeVisible();
  await closeTags(sheet);
  await expect(page.getByRole('button', { name: 'Tags, 5 tags' })).toBeVisible();

  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByText('App idea', { exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('radiogroup', { name: 'Tag' }).getByRole('radio', { name: 'Travel' }).click();
  await editor.getByRole('button', { name: 'Save changes' }).click();
  await expect(editor).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  expect((await storedTags(page)).find(t => t.name === 'Travel').color).toBe('tagTeal');
  await page.getByRole('tab', { name: 'Notes' }).click();
  const chip = page.getByRole('button', { name: 'Travel 1 notes' });
  expect(await bg(chip.locator('div').first())).toBe(TEAL);
  expect(await bg(card(page, 'App idea').getByText('T', { exact: true }).locator('..'))).toBe(TEAL);
  await expect(cardWith(page, 'App idea', 'Travel')).toBeVisible();
  await chip.click();
  await expect(page.getByText('App idea', { exact: true })).toBeVisible();
  await expect(page.getByText('Quarterly plan', { exact: true })).toHaveCount(0);
  await page.getByText('App idea', { exact: true }).click();
  const travel = page.getByRole('dialog').getByRole('radio', { name: 'Travel' });
  await expect(travel).toHaveAttribute('aria-checked', 'true');
  expect(await bg(travel.locator('div').first())).toBe(TEAL);
});

test('rename Work to Job: every Work note shows Job and filtering Job lists them', async ({ page }) => {
  await seed(page);
  await open(page);
  const sheet = await openTags(page);
  await expect(sheet.getByText('3 notes', { exact: true })).toBeVisible(); // archived note counts
  await sheet.getByRole('button', { name: 'Rename Work' }).click();
  const field = sheet.getByLabel('Tag name', { exact: true });
  await expect(field).toBeFocused();
  await field.fill('Job');
  await field.press('Enter');
  await expect(sheet.getByText('Job', { exact: true })).toBeVisible();
  await expect(sheet.getByText('Work', { exact: true })).toHaveCount(0);
  // Escape while renaming cancels the rename, not the sheet.
  await sheet.getByRole('button', { name: 'Rename Ideas' }).click();
  await sheet.getByLabel('Tag name', { exact: true }).fill('Changed');
  await page.keyboard.press('Escape');
  await expect(sheet.getByLabel('Tag name', { exact: true })).toHaveCount(0);
  await expect(sheet.getByText('Ideas', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Notes' }).click();
  for (const title of ['Quarterly plan', 'Hiring loop']) await expect(cardWith(page, title, 'Job')).toBeVisible();
  await page.getByRole('button', { name: 'Job 2 notes' }).click();
  await expect(page.getByText('Quarterly plan', { exact: true })).toBeVisible();
  await expect(page.getByText('Hiring loop', { exact: true })).toBeVisible();
  await expect(page.getByText('App idea', { exact: true })).toHaveCount(0);
  expect((await stored(page)).filter(n => n.tagId === 'work')).toHaveLength(3);
});

test('delete a tag: confirm shows the note count, its notes go to Untagged and still exist, focus moves to the next row', async ({ page }) => {
  await seed(page);
  await open(page);
  // The deleted tag was the filter: it goes back to All.
  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByRole('button', { name: 'Work 2 notes' }).click();
  await expect(page.getByRole('button', { name: /^Untagged/ })).toHaveCount(0);
  const messages = [];
  page.on('dialog', d => { messages.push(d.message()); d.accept(); });
  const sheet = await openTags(page);
  await sheet.getByRole('button', { name: 'Delete Work' }).click();
  await expect(sheet.getByText('Work', { exact: true })).toHaveCount(0);
  expect(messages).toEqual(['Delete tag "Work"?\n\n3 notes will have no tag.']);
  await expect(sheet.getByRole('button', { name: 'Colour for Ideas, Pink' })).toBeFocused();
  await sheet.getByRole('button', { name: 'Delete Learning' }).click();
  expect(messages[1]).toBe('Delete tag "Learning"?\n\nNo notes use it.');
  await expect(sheet.getByRole('button', { name: 'Colour for Ideas, Pink' })).toBeFocused(); // last row: the one before it
  await closeTags(sheet);

  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(page.getByRole('button', { name: 'All 3 notes' })).toBeVisible();
  await page.getByRole('button', { name: 'Untagged 2 notes' }).click();
  await expect(page.getByText('Quarterly plan', { exact: true })).toBeVisible();
  await expect(page.getByText('Hiring loop', { exact: true })).toBeVisible();
  await expect(page.getByText('App idea', { exact: true })).toHaveCount(0);
  await expect(cardWith(page, 'Quarterly plan', 'No tag')).toBeVisible();
  const notes = await stored(page);
  expect(notes).toHaveLength(4);
  expect(notes.filter(n => n.tagId === null).map(n => n.id)).toEqual(['1', '2', '3']);
  expect((await storedTags(page)).map(t => t.id)).toEqual(['personal', 'ideas']);
});

test('empty or duplicate names are rejected inline in add, rename and the editor; changing only case is allowed', async ({ page }) => {
  await seed(page);
  await open(page);
  const sheet = await openTags(page);
  const field = sheet.getByLabel('New tag name');
  await field.fill('   ');
  await sheet.getByRole('button', { name: 'Add tag' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Give the tag a name.');
  await field.fill(' work ');
  await expect(sheet.getByRole('alert')).toHaveCount(0); // typing clears it
  await field.press('Enter');
  await expect(sheet.getByRole('alert')).toHaveText('You already have a tag called "Work".');
  expect(await storedTags(page)).toHaveLength(4);

  await sheet.getByRole('button', { name: 'Rename Ideas' }).click();
  await sheet.getByLabel('Tag name', { exact: true }).fill('LEARNING');
  await sheet.getByRole('button', { name: 'Save name' }).click();
  await expect(sheet.getByRole('alert').last()).toHaveText('You already have a tag called "Learning".');
  await sheet.getByLabel('Tag name', { exact: true }).fill('');
  await sheet.getByRole('button', { name: 'Save name' }).click();
  await expect(sheet.getByRole('alert').last()).toHaveText('Give the tag a name.');
  await sheet.getByLabel('Tag name', { exact: true }).fill('IDEAS');
  await sheet.getByRole('button', { name: 'Save name' }).click();
  await expect(sheet.getByText('IDEAS', { exact: true })).toBeVisible();
  await closeTags(sheet);

  // Editor: + New tag uses the same rules, then selects the new tag; No tag saves null.
  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByRole('button', { name: 'Create a new note' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByPlaceholder('Title').fill('Packing list');
  await editor.getByRole('button', { name: 'New tag' }).click();
  await editor.getByLabel('New tag name').fill('personal');
  await editor.getByRole('button', { name: 'Add tag' }).click();
  await expect(editor.getByRole('alert')).toHaveText('You already have a tag called "Personal".');
  await editor.getByLabel('New tag name').fill('Travel');
  await editor.getByLabel('New tag name').press('Enter');
  await expect(editor.getByLabel('New tag name')).toHaveCount(0);
  await expect(editor.getByRole('radio', { name: 'Travel' })).toHaveAttribute('aria-checked', 'true');
  await editor.getByRole('button', { name: 'Save note' }).click();
  await expect(editor).toHaveCount(0);
  const travel = (await storedTags(page)).find(t => t.name === 'Travel');
  expect(travel.color).toBe('tagOrange');
  expect((await stored(page)).find(n => n.title === 'Packing list').tagId).toBe(travel.id);

  await page.getByText('App idea', { exact: true }).click();
  await editor.getByRole('radio', { name: 'No tag' }).click();
  await expect(editor.getByRole('radio', { name: 'No tag' })).toHaveAttribute('aria-checked', 'true');
  await editor.getByRole('button', { name: 'Save changes' }).click();
  await expect(editor).toHaveCount(0);
  expect((await stored(page)).find(n => n.title === 'App idea').tagId).toBe(null);
});

test.describe('320px with 12 tags', () => {
  test.use({ viewport: { width: 320, height: 640 } });
  const TWELVE = [...BUILT_IN, ...['Travel', 'Garden', 'Recipes', 'Health', 'Finance', 'Reading', 'Family', 'A very long tag name here'].map((name, i) => ({ id: `t${i}`, name, color: ['tagOrange', 'tagPurple', 'tagTeal', 'tagGrey'][i % 4] }))];
  const notes = [...NOTES_V3, note('5', 'Loose thought', null), note('6', 'Long one', 't7')];

  test('sheet fits, every control is named and keyboard-usable; filter row stays one scrolling line', async ({ page }) => {
    await seed(page, notes, TWELVE);
    await open(page);
    await page.getByRole('tab', { name: 'Settings' }).click();
    const entry = page.getByRole('button', { name: 'Tags, 12 tags' });
    await entry.focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog');
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true);
    for (const t of TWELVE) for (const name of [new RegExp(`^Colour for ${t.name}, `), `Rename ${t.name}`, `Delete ${t.name}`]) await expect(sheet.getByRole('button', { name })).toHaveCount(1);
    // Icons never shrink and stay on screen, even beside the long name.
    for (const name of ['Rename A very long tag name here', 'Delete A very long tag name here', 'Delete Personal']) {
      const box = await sheet.getByRole('button', { name }).boundingBox();
      expect(box.width).toBe(44);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.screenshot({ path: test.info().outputPath('tags-sheet-320.png') });

    // Keyboard: reach the add field, add with Enter; open a colour row and pick with Enter.
    const add = sheet.getByLabel('New tag name');
    for (let i = 0; i < 5 && !(await add.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press('Tab');
    await expect(add).toBeFocused();
    await page.keyboard.type('Work trips');
    await page.keyboard.press('Enter');
    await expect(sheet.getByRole('button', { name: 'Rename Work trips' })).toHaveCount(1);
    await sheet.getByRole('button', { name: 'Colour for Work trips, Green' }).focus(); // all 8 taken: Green
    await page.keyboard.press('Enter');
    await sheet.getByRole('radio', { name: 'Purple' }).focus();
    await page.keyboard.press('Enter');
    await expect(sheet.getByRole('button', { name: 'Colour for Work trips, Purple' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    await page.getByRole('tab', { name: 'Notes' }).click();
    const chips = page.getByRole('button', { name: /\d+ notes$/ });
    await expect(chips).toHaveCount(15); // All, 13 tags, Untagged
    const ys = await chips.evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().y)));
    expect(new Set(ys).size).toBe(1);
    const untagged = page.getByRole('button', { name: 'Untagged 1 notes' });
    await untagged.scrollIntoViewIfNeeded();
    await untagged.click();
    await expect(page.getByText('Loose thought', { exact: true })).toBeVisible();
    // The long name truncates but its count stays visible.
    const long = page.getByRole('button', { name: 'A very long tag name here 1 notes' });
    await long.scrollIntoViewIfNeeded();
    expect((await long.boundingBox()).width).toBeLessThanOrEqual(200);
    await expect(long.getByText('1', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
