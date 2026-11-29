const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { CURRENT_VERSION, migrate } = require('../../src/storage/migrate');

const NOTES = '@morrow/notes-v2';
const SCHEMA = '@morrow/schema';
const T = { timeout: 60_000 };
const DIR = path.join(__dirname, 'fixtures');
const FIXTURES = fs.readdirSync(DIR).filter(f => f.endsWith('.json'));

// Seed only on the first load so reloads see whatever the app left behind. A null value means the key is absent.
const seed = (page, entries) => page.addInitScript(e => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  Object.entries(e).forEach(([k, v]) => { if (v !== null) localStorage.setItem(k, v); });
}, entries);
const get = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
// Deepest element holding both the title and the tag: the note's card.
const card = (page, note) => page.locator('div').filter({ has: page.getByText(note.title, { exact: true }) }).filter({ has: page.getByText(note.tag, { exact: true }) }).last();

for (const file of FIXTURES) {
  test(`fixture ${file}: every note survives the upgrade and a reload`, async ({ page }) => {
    const fixture = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'));
    await seed(page, { [NOTES]: JSON.stringify(fixture.notes), [SCHEMA]: fixture.schema });
    await page.goto('/');
    await expect(page.getByTestId('quick-add')).toBeVisible(T);
    await expect.poll(() => get(page, SCHEMA)).toBe(String(CURRENT_VERSION));

    const stored = JSON.parse(await get(page, NOTES));
    expect(Array.isArray(stored)).toBe(true);
    expect(stored).toHaveLength(fixture.notes.length);
    // toMatchObject: every stored field, unknown ones included, is still there.
    fixture.notes.forEach(note => expect(stored.find(n => n.id === note.id)).toMatchObject(note));
    stored.forEach(n => { expect(Array.isArray(n.items)).toBe(true); expect(Number.isFinite(n.updatedAtMs)).toBe(true); });

    await page.reload();
    await expect(page.getByTestId('quick-add')).toBeVisible(T);
    await page.getByRole('tab', { name: 'Notes' }).click();
    await expect(page.getByTestId('storage-banner')).toBeHidden();
    for (const note of fixture.notes) {
      const c = card(page, note);
      await expect(c).toBeVisible();
      await expect(c).toContainText(note.body);
      await expect(c).toContainText(`◷ ${note.reminder}`);
      for (const item of note.items ?? []) {
        const box = c.getByRole('checkbox', { name: item.text, exact: true });
        await (item.done ? expect(box).toBeChecked() : expect(box).not.toBeChecked());
      }
    }
  });
}

test('a schema version newer than this build: banner, nothing written', async ({ page }) => {
  const notes = JSON.stringify([{ id: 'n', title: 'From the future', body: '', tag: 'Work', updatedAtMs: 1, reminder: 'No reminder' }]);
  await seed(page, { [NOTES]: notes, [SCHEMA]: String(CURRENT_VERSION + 1) });
  await page.goto('/');
  await expect(page.getByTestId('storage-banner')).toBeVisible(T);
  await page.getByTestId('quick-add').fill('Should not persist');
  await page.getByTestId('quick-add').press('Enter');
  await page.reload();
  await expect(page.getByTestId('storage-banner')).toBeVisible(T);
  expect(await get(page, NOTES)).toBe(notes);
  expect(await get(page, SCHEMA)).toBe(String(CURRENT_VERSION + 1));
});

// No page: each step's input and expected output.
test.describe('migrate()', () => {
  const realNow = Date.now;
  test.beforeEach(() => { Date.now = () => 5000; });
  test.afterEach(() => { Date.now = realNow; });

  // Warm passes every step unchanged, so these cases only test the notes steps.
  const prefs = { notifications: false, theme: 'Warm', sort: 'Oldest' };
  const done = { id: 'i1', text: 'Milk', done: true };
  const cases = [
    ['v1: adds items and keeps unknown fields', 1,
      [{ id: 'a', title: 'A', updatedAtMs: 10, color: 'red', meta: { k: 1 } }],
      [{ id: 'a', title: 'A', updatedAtMs: 10, color: 'red', meta: { k: 1 }, items: [] }]],
    ['v1: fills a missing updatedAtMs from now, newest first', 1,
      [{ id: 'a', updatedAt: 'Today' }, { id: 'b', updatedAtMs: 'x' }],
      [{ id: 'a', updatedAt: 'Today', items: [], updatedAtMs: 5000 }, { id: 'b', items: [], updatedAtMs: 4999 }]],
    ['v1: cleans items (drops non-text, fills id and done)', 1,
      [{ id: 'a', updatedAtMs: 1, items: [done, { text: 'Eggs' }, { id: 'bad' }, null] }],
      [{ id: 'a', updatedAtMs: 1, items: [done, { id: expect.any(String), text: 'Eggs', done: false }] }]],
    ['v1: data already in v1 shape is unchanged', 1,
      [{ id: 'a', updatedAtMs: 1, items: [done] }],
      [{ id: 'a', updatedAtMs: 1, items: [done] }]],
    ['v1: missing notes stay null', 1, null, null],
  ];
  for (const [name, version, notes, expected] of cases) {
    test(name, () => {
      expect(migrate({ notes, prefs, version })).toEqual({ notes: expected, prefs, version: CURRENT_VERSION });
    });
  }

  const light = { notifications: true, theme: 'Light', sort: 'Newest' };
  test("v2: a v1 'Light' (the old default) becomes 'System'", () => {
    expect(migrate({ notes: [], prefs: light, version: 1 }).prefs).toEqual({ ...light, theme: 'System' });
  });
  test("v2: 'Light' saved at v2 is a real choice and stays", () => {
    expect(migrate({ notes: [], prefs: light, version: 2 }).prefs).toEqual(light);
  });
  test('v2: missing prefs stay null', () => {
    expect(migrate({ notes: [], prefs: null, version: 1 }).prefs).toBeNull();
  });
});
