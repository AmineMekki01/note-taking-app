const { test, expect } = require('@playwright/test');
const { readingTime, countWords, countChars } = require('../../src/lib/notes');

const T = { timeout: 60_000 };
const words = n => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');
const note = (id, title, body) => ({ id, title, body, tagId: null, updatedAtMs: 1000 - Number(id), pinned: false, archived: false, reminder: 'No reminder', items: [], photos: [], locked: false });
const NOTES = [note('1', 'Long read', words(450)), note('2', 'Short', 'one two three four five')];

const dialog = page => page.getByRole('dialog');
const meta = (page, text) => dialog(page).getByText(text, { exact: true });

test('readingTime: 200 words a minute, rounded up, at least 1 min', () => {
  expect(readingTime('')).toBe('1 min read');
  expect(readingTime('   \n ')).toBe('1 min read');
  expect(readingTime(words(5))).toBe('1 min read');
  expect(readingTime(words(200))).toBe('1 min read');
  expect(readingTime(words(201))).toBe('2 min read');
  expect(readingTime(words(450))).toBe('3 min read');
  expect(readingTime(words(12000))).toBe('60 min read');
  expect(countWords(words(450))).toBe('450 words'); // unchanged
  expect(countChars('')).toBe('0 characters');
  expect(countChars('a')).toBe('1 character');
  expect(countChars('Hello world')).toBe('11 characters');
  expect(countChars('😀')).toBe('1 character');
});

test.describe('editor', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(n => { if (!localStorage.getItem('@morrow/notes-v2')) localStorage.setItem('@morrow/notes-v2', JSON.stringify(n)); }, NOTES);
    await page.goto('/');
    await expect(page.getByText('Long read').last()).toBeVisible(T);
    await page.getByRole('tab', { name: 'Notes' }).click();
  });

  test('an existing note shows the reading time in view and edit mode, in the muted meta style', async ({ page }) => {
    await page.getByText('Long read', { exact: true }).last().click();
    await expect(dialog(page).getByPlaceholder('Title')).toHaveValue('Long read');
    await expect(meta(page, '450 words')).toBeVisible();
    await expect(meta(page, '3 min read')).toBeVisible();
    const style = text => meta(page, text).evaluate(el => { const s = getComputedStyle(el); return [s.color, s.fontSize, s.fontWeight]; });
    expect(await style('3 min read')).toEqual(await style('450 words'));
    await expect(meta(page, '·')).toHaveCount(5);
    for (const dot of await meta(page, '·').all()) expect(await dot.getAttribute('aria-hidden')).toBe('true');

    await dialog(page).getByRole('button', { name: 'Edit note text' }).click();
    await expect(dialog(page).getByPlaceholder('Write freely...')).toBeVisible();
    await expect(meta(page, '450 words')).toBeVisible();
    await expect(meta(page, '3 min read')).toBeVisible();
  });

  test('a 5-word note reads in 1 min; cards show only the word count', async ({ page }) => {
    const card = page.getByText('Long read', { exact: true }).last().locator('xpath=..');
    await expect(card.getByText('450 words', { exact: true })).toBeVisible();
    await expect(page.getByText(/min read/)).toHaveCount(0);
    await page.getByText('Short', { exact: true }).last().click();
    await expect(meta(page, '5 words')).toBeVisible();
    await expect(meta(page, '1 min read')).toBeVisible();
  });

  test('a new note updates live while typing, before saving', async ({ page }) => {
    await page.getByLabel('Create a new note').click();
    await expect(meta(page, '0 words')).toBeVisible();
    await expect(meta(page, '1 min read')).toBeVisible();
    const body = dialog(page).getByPlaceholder('Write freely...');
    await body.fill(words(200));
    await expect(meta(page, '1 min read')).toBeVisible();
    await body.fill(words(201));
    await expect(meta(page, '2 min read')).toBeVisible();
    await body.fill(words(401));
    await expect(meta(page, '401 words')).toBeVisible();
    await expect(meta(page, '3 min read')).toBeVisible();
    await body.fill('');
    await expect(meta(page, '1 min read')).toBeVisible();
  });

  test('character count: plain text, code points, singular, live', async ({ page }) => {
    await page.getByLabel('Create a new note').click();
    await expect(meta(page, '0 characters')).toBeVisible();
    const body = dialog(page).getByPlaceholder('Write freely...');
    for (const [text, shown] of [['Hello world', '11 characters'], ['a', '1 character'], ['**hi**', '2 characters'], ['😀', '1 character'], [' a\nb ', '5 characters'], ['', '0 characters']]) {
      await body.fill(text);
      await expect(meta(page, shown)).toBeVisible();
    }
    await body.pressSequentially('abc');
    await expect(meta(page, '3 characters')).toBeVisible();
    await body.press('Backspace');
    await expect(meta(page, '2 characters')).toBeVisible();

    await dialog(page).getByPlaceholder('Title').fill('A long title here');
    await page.getByRole('button', { name: 'Add item', exact: true }).click();
    await expect(page.locator('input[aria-label="Item text"]:focus')).toHaveValue('');
    await page.keyboard.type('checklist item');
    await expect(meta(page, '2 characters')).toBeVisible();
  });

  test('row reads words · min read · characters; screen readers skip the dots; cards have no count', async ({ page }) => {
    await expect(page.getByText(/characters?$/)).toHaveCount(0);
    await page.getByText('Short', { exact: true }).last().click();
    const row = meta(page, '5 words').locator('xpath=..');
    const parts = async () => (await row.locator(':scope > *').allTextContents()).map(t => t.replace(/[\uE000-\uF8FF]/g, '')).filter(Boolean); // drop icon glyphs
    await expect.poll(parts).toEqual(['5 words', '·', '1 min read', '·', '23 characters', '·', '1 paragraph', '·', '1 sentence', '·', '1 line', 'Edit']);
    for (const dot of await meta(page, '·').all()) expect(await dot.getAttribute('aria-hidden')).toBe('true');
  });

  test('at 320px a long note in view and edit mode keeps the row inside the dialog', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByText('Long read', { exact: true }).last().click();
    const row = meta(page, '450 words').locator('xpath=..');
    const fits = async () => {
      const [r, d] = [await row.boundingBox(), await dialog(page).boundingBox()];
      expect(r.x + r.width).toBeLessThanOrEqual(d.x + d.width);
      for (const t of ['450 words', '3 min read', '2139 characters', '1 paragraph', '1 sentence']) { const b = await meta(page, t).boundingBox(); expect(b.x + b.width).toBeLessThanOrEqual(r.x + r.width + 0.5); }
    };
    await expect(meta(page, '2139 characters')).toBeVisible();
    await fits();
    await dialog(page).getByRole('button', { name: 'Edit note text' }).click();
    await expect(dialog(page).getByPlaceholder('Write freely...')).toBeVisible();
    await fits();
  });
});
