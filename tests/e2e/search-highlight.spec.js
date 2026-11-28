const { test, expect } = require('@playwright/test');
const { segments, snippet } = require('../../src/lib/highlight');

const T = { timeout: 60_000 };
const NOTES_KEY = '@morrow/notes-v2';
const item = (text, done = false) => ({ id: text, text, done });
const note = (title, updatedAtMs, extra) => ({ id: title, title, body: '', tag: 'Work', pinned: false, archived: false, reminder: 'No reminder', updatedAtMs, ...extra });
const LONG = `${'Walk the dog and water the plants. '.repeat(6)}Then visit the zebra at the zoo.`;
const SEED = [
  note('Errands', 300, { body: 'Try the new farmers market, then home.' }),
  note('Long', 200, { body: LONG }),
  note('Shop', 100, { items: [item('Milk', true), item('Eggs'), item('Bread'), item('Jam'), item('Tea leaves')] }),
];

const search = page => page.getByPlaceholder('Search all your thoughts');
const marks = page => page.getByRole('mark');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [NOTES_KEY, JSON.stringify(SEED)]);
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await page.getByRole('tab', { name: 'Notes' }).click();
});

test('segments: case-insensitive, literal regex characters, repeated matches', () => {
  expect(segments('aaaa', 'aa')).toEqual([{ text: 'aa', match: true }, { text: 'aa', match: true }]);
  expect(segments('Say (A) or (a)', '(a')).toEqual([
    { text: 'Say ', match: false }, { text: '(A', match: true }, { text: ') or ', match: false }, { text: '(a', match: true }, { text: ')', match: false },
  ]);
  expect(segments('a.b', '.*')).toEqual([{ text: 'a.b', match: false }]);
  expect(segments('Farm', ' ')).toEqual([{ text: 'Farm', match: false }]);
});

test('snippet: unchanged near the start, else a … snippet from a word start before the match', () => {
  expect(snippet('the farmers market', 'farm')).toBe('the farmers market');
  expect(snippet('one\ntwo\nthree farm', 'farm')).toBe('one two three farm'); // third line, but starts at 0
  expect(snippet(LONG, 'zebra')).toBe('…the plants. Then visit the zebra at the zoo.');
  expect(snippet(LONG, 'nothing')).toBe(LONG);
});

test("searching 'farm' marks 'farm' in the 'farmers market' card", async ({ page }) => {
  await search(page).fill('farm');
  await expect(marks(page)).toHaveText(['farm']);
  await expect(marks(page)).toHaveCSS('background-color', 'rgb(246, 220, 154)');
});

test('a match after 200 characters shows a … snippet that contains it', async ({ page }) => {
  await search(page).fill('ZEBRA');
  await expect(marks(page)).toHaveText(['zebra']);
  await expect(marks(page).locator('xpath=..')).toHaveText(/^…the plants\. Then visit the zebra/);
});

test('checklist matches are highlighted and shown first', async ({ page }) => {
  await search(page).fill('tea');
  await expect(marks(page)).toHaveText(['Tea']);
  const rows = await page.getByRole('checkbox').evaluateAll(els => els.map(el => el.getAttribute('aria-label')));
  expect(rows).toEqual(['Tea leaves', 'Eggs', 'Bread']);
});

test("searching '(a' doesn't crash and the list renders", async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e));
  await search(page).fill('(a');
  await expect(page.getByText('No matches')).toBeVisible();
  await search(page).fill('a');
  await expect(page.getByText('Errands', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('clearing the search removes the marks and snippets', async ({ page }) => {
  await search(page).fill('zebra');
  await expect(marks(page)).toHaveCount(1);
  await page.getByLabel('Clear search').click();
  await expect(marks(page)).toHaveCount(0);
  await expect(page.getByText(/^Walk the dog/)).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(3);
  const rows = await page.getByRole('checkbox').evaluateAll(els => els.map(el => el.getAttribute('aria-label')));
  expect(rows).toEqual(['Eggs', 'Bread', 'Jam']);
});
