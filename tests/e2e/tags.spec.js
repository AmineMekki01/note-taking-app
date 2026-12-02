const { test, expect } = require('@playwright/test');

const NOTES = '@morrow/notes-v2';
const TAGS = '@morrow/tags';
const SCHEMA = '@morrow/schema';
const T = { timeout: 60_000 };
const note = (id, title, tag, updatedAtMs) => ({ id, title, body: '', tag, updatedAtMs, pinned: false, archived: false, reminder: 'No reminder', items: [] });
// v1 data: no schema key, note.tag is a name; 'Garden' isn't a built-in.
const V1 = [note('w', 'Quarterly plan', 'Work', 400), note('i', 'App idea', 'Ideas', 300), note('g', 'Tomatoes', 'Garden', 200), note('l', 'Spanish verbs', 'Learning', 100)];
// Light palette dot colours from before tags were data.
const DOT = { Personal: 'rgb(229, 241, 231)', Work: 'rgb(207, 230, 248)', Ideas: 'rgb(243, 216, 232)', Learning: 'rgb(248, 229, 183)', Garden: 'rgb(229, 241, 231)' };

// Seed only on the first load so reloads see whatever the app left behind.
const seed = (page, entries) => page.addInitScript(e => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  Object.entries(e).forEach(([k, v]) => localStorage.setItem(k, v));
}, entries);
const get = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
const stored = async page => ({ notes: JSON.parse(await get(page, NOTES)), tags: JSON.parse(await get(page, TAGS)) });
const card = (page, title, tag) => page.locator('div').filter({ has: page.getByText(title, { exact: true }) }).filter({ has: page.getByText(tag, { exact: true }) }).last();
const open = async page => { await page.goto('/'); await expect(page.getByTestId('quick-add')).toBeVisible(T); };
const notesTab = page => page.getByRole('tab', { name: 'Notes' }).click();

test('v1 notes with Work, Ideas, Learning and an unknown Garden: 5 tags, every note keeps its tag after reload', async ({ page }) => {
  await seed(page, { [NOTES]: JSON.stringify(V1) });
  await open(page);
  await expect.poll(() => get(page, SCHEMA)).toBe('4');
  const { notes, tags } = await stored(page);
  expect(tags.map(t => t.name)).toEqual(['Personal', 'Work', 'Ideas', 'Learning', 'Garden']);
  for (const n of V1) expect(tags.find(t => t.id === notes.find(s => s.id === n.id).tagId).name).toBe(n.tag);

  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  expect(await stored(page)).toEqual({ notes, tags });
  await notesTab(page);
  for (const n of V1) await expect(card(page, n.title, n.tag)).toBeVisible();
});

test('filter chips, counts and card dots look as before; the editor chips list the tags and keep the note\'s tag', async ({ page }) => {
  await seed(page, { [NOTES]: JSON.stringify(V1) });
  await open(page);
  await notesTab(page);
  const chips = page.getByRole('button', { name: /^(All|Personal|Work|Ideas|Learning|Garden) \d+ notes$/ });
  await expect(chips).toHaveText(['All4', 'Personal0', 'Work1', 'Ideas1', 'Learning1', 'Garden1']);
  for (const n of V1) {
    const dot = card(page, n.title, n.tag).getByText(n.tag[0], { exact: true });
    await expect(dot).toBeVisible();
    expect(await dot.evaluate(el => getComputedStyle(el.parentElement).backgroundColor)).toBe(DOT[n.tag]);
  }

  await page.getByRole('button', { name: 'Ideas 1 notes' }).click();
  await expect(page.getByText('App idea', { exact: true })).toBeVisible();
  await expect(page.getByText('Quarterly plan', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'All 4 notes' }).click();

  // Editor: chips come from the tag list; a new note in Garden saves its id and quick add then reuses it (lastTag is an id).
  await page.getByRole('button', { name: 'Create a new note' }).click();
  const dialog = page.getByRole('dialog');
  for (const name of ['Personal', 'Work', 'Ideas', 'Learning', 'Garden']) await expect(dialog.getByText(name, { exact: true })).toBeVisible();
  await dialog.getByPlaceholder('Title').fill('Seed list');
  await dialog.getByText('Garden', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Save note' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.getByTestId('quick-add').fill('Water the beans');
  await page.getByTestId('quick-add').press('Enter');
  await expect.poll(async () => (await stored(page)).notes.find(n => n.title === 'Water the beans')?.tagId).toBeTruthy();
  const { notes, tags } = await stored(page);
  const garden = tags.find(t => t.name === 'Garden').id;
  expect(notes.find(n => n.title === 'Seed list').tagId).toBe(garden);
  expect(notes.find(n => n.title === 'Water the beans').tagId).toBe(garden);
  expect(notes.every(n => !('tag' in n))).toBe(true);
});

test('searching for a tag name finds its notes', async ({ page }) => {
  await seed(page, { [NOTES]: JSON.stringify(V1) });
  await open(page);
  await notesTab(page);
  const search = page.getByPlaceholder('Search all your thoughts');
  await search.fill('garden');
  await expect(page.getByText('Tomatoes', { exact: true })).toBeVisible();
  await expect(page.getByText('Quarterly plan', { exact: true })).toHaveCount(0);
  await search.fill('Work');
  await expect(page.getByText('Quarterly plan', { exact: true })).toBeVisible();
  await expect(page.getByText('Tomatoes', { exact: true })).toHaveCount(0);
});

test('corrupt tags with readable notes: banner, notes and tags never overwritten', async ({ page }) => {
  const entries = { [NOTES]: JSON.stringify(V1), [TAGS]: '{"not":"a list"}', [SCHEMA]: '3' };
  await seed(page, entries);
  await open(page);
  await expect(page.getByTestId('storage-banner')).toBeVisible(T);
  await page.getByTestId('quick-add').fill('Should not persist');
  await page.getByTestId('quick-add').press('Enter');
  await expect(page.getByText('Should not persist').first()).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('storage-banner')).toBeVisible(T);
  for (const [k, v] of Object.entries(entries)) expect(await get(page, k)).toBe(v);
});

// v3 data: tags and notes already migrated.
const V3_TAGS = [{ id: 'personal', name: 'Personal', color: 'softGreen' }, { id: 'work', name: 'Work', color: 'tagWork' }, { id: 'ideas', name: 'Ideas', color: 'tagIdeas' }, { id: 'learning', name: 'Learning', color: 'tagLearning' }, { id: 'g1', name: 'Garden', color: 'softGreen' }];
const v3 = (id, title, tagId, reminder = 'No reminder') => ({ id, title, body: '', tagId, updatedAtMs: 100, pinned: false, archived: false, reminder, items: [] });

test("corrupt tags: a note whose tag can't be read shows no tag label, not 'No tag'", async ({ page }) => {
  await seed(page, { [NOTES]: JSON.stringify([v3('g', 'Tomatoes', 'g1', 'Later today')]), [TAGS]: '{not json', [SCHEMA]: '3' });
  await open(page);
  await expect(page.getByTestId('storage-banner')).toBeVisible(T);
  await expect(page.getByText('Later today', { exact: true })).toBeVisible(); // hero copy is just the reminder
  await expect(page.getByText(/No tag/)).toHaveCount(0);
  await notesTab(page);
  await expect(page.getByText('Tomatoes', { exact: true })).toBeVisible();
  await expect(page.getByText(/No tag/)).toHaveCount(0);
});

test('a very long tag name truncates on the filter chip and the card pill at 375px', async ({ page }) => {
  const LONG = 'A very long tag name that someone typed into an old build of the app';
  await page.setViewportSize({ width: 375, height: 812 });
  await seed(page, { [NOTES]: JSON.stringify([v3('x', 'Long tag note', 'long', 'Tomorrow morning')]), [TAGS]: JSON.stringify([...V3_TAGS, { id: 'long', name: LONG, color: 'softGreen' }]), [SCHEMA]: '3' });
  await open(page);
  await notesTab(page);
  const chip = page.getByRole('button', { name: `${LONG} 1 notes` });
  await chip.scrollIntoViewIfNeeded(); // the filter row scrolls sideways (#38)
  const box = await chip.boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  await expect(chip.getByText('1', { exact: true })).toBeInViewport({ ratio: 1 });
  const pill = page.getByText(LONG, { exact: true }).last();
  const reminder = page.getByText('◷ Tomorrow morning', { exact: true });
  const [p, r] = [await pill.boundingBox(), await reminder.boundingBox()];
  expect(p.height).toBeLessThan(25); // one line
  expect(r.height).toBeLessThan(20); // reminder not squeezed onto two lines
});
