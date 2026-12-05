const { test, expect } = require('@playwright/test');
const { readingTime, countWords } = require('../../src/lib/notes');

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
    expect(await meta(page, '·').getAttribute('aria-hidden')).toBe('true');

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
});
