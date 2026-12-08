const { test, expect } = require('@playwright/test');
const { countSentences } = require('../../src/lib/notes');

const T = { timeout: 60_000 };
const note = (id, title, body) => ({ id, title, body, tagId: null, updatedAtMs: 1000 - Number(id), pinned: false, archived: false, reminder: 'No reminder', items: [], photos: [], locked: false });
const NOTES = [note('1', 'Story', 'Hi. How are you? Great! Wait... what?! Pi is 3.14 today.')];

const dialog = page => page.getByRole('dialog');
const meta = (page, text) => dialog(page).getByText(text, { exact: true });

test('countSentences: . ! ? before whitespace or the end, runs count once, trailing text counts', () => {
  expect(countSentences('')).toBe('0 sentences');
  expect(countSentences('  \n\t ')).toBe('0 sentences');
  expect(countSentences('...')).toBe('0 sentences');
  expect(countSentences('Hello.')).toBe('1 sentence');
  expect(countSentences('Hello world')).toBe('1 sentence');
  expect(countSentences('Hi. How are you? Great!')).toBe('3 sentences');
  expect(countSentences('Wait... what?!')).toBe('2 sentences');
  expect(countSentences('Pi is 3.14 today.')).toBe('1 sentence');
  expect(countSentences('see example.com now')).toBe('1 sentence');
  expect(countSentences('One. Two')).toBe('2 sentences');
  expect(countSentences('One.\nTwo.\n\nThree!')).toBe('3 sentences');
  expect(countSentences('- milk\n- eggs')).toBe('1 sentence');
});

test.describe('editor', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(n => { if (!localStorage.getItem('@morrow/notes-v2')) localStorage.setItem('@morrow/notes-v2', JSON.stringify(n)); }, NOTES);
    await page.goto('/');
    await expect(page.getByText('Story').last()).toBeVisible(T);
    await page.getByRole('tab', { name: 'Notes' }).click();
  });

  test('cards show no sentence count; an existing note shows it last, before Edit, in the meta style', async ({ page }) => {
    await expect(page.getByText(/sentence/)).toHaveCount(0);
    await page.getByText('Story', { exact: true }).last().click();
    await expect(meta(page, '6 sentences')).toBeVisible();
    const row = meta(page, '11 words').locator('xpath=..');
    const parts = async () => (await row.locator(':scope > *').allTextContents()).map(t => t.replace(/[-]/g, '')).filter(Boolean); // drop icon glyphs
    await expect.poll(parts).toEqual(['11 words', '·', '1 min read', '·', '56 characters', '·', '1 paragraph', '·', '6 sentences', '·', '1 line', 'Edit']);
    const style = text => meta(page, text).evaluate(el => { const s = getComputedStyle(el); return [s.color, s.fontSize, s.fontWeight]; });
    expect(await style('6 sentences')).toEqual(await style('11 words'));
    await expect(meta(page, '·')).toHaveCount(5);
    for (const dot of await meta(page, '·').all()) expect(await dot.getAttribute('aria-hidden')).toBe('true');
  });

  test('a new note starts at 0 and updates live while typing, before saving', async ({ page }) => {
    await page.getByLabel('Create a new note').click();
    await expect(meta(page, '0 sentences')).toBeVisible();
    const body = dialog(page).getByPlaceholder('Write freely...');
    for (const [text, shown] of [['...', '0 sentences'], ['Hello.', '1 sentence'], ['Hi. How are you? Great!', '3 sentences'], ['Wait... what?!', '2 sentences'], ['Pi is 3.14 today.', '1 sentence'], ['One. Two', '2 sentences']]) {
      await body.fill(text);
      await expect(meta(page, shown)).toBeVisible();
    }
    await body.fill('');
    await body.pressSequentially('Hi');
    await expect(meta(page, '1 sentence')).toBeVisible();
    await body.pressSequentially('. Yo');
    await expect(meta(page, '2 sentences')).toBeVisible();
  });
});
