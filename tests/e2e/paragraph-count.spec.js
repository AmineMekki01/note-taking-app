const { test, expect } = require('@playwright/test');
const { countParagraphs } = require('../../src/lib/notes');

const T = { timeout: 60_000 };
const note = (id, title, body) => ({ id, title, body, tagId: null, updatedAtMs: 1000 - Number(id), pinned: false, archived: false, reminder: 'No reminder', items: [], photos: [], locked: false });
const NOTES = [note('1', 'Essay', 'First para.\n\nSecond para.\n\n\nThird para.')];

const dialog = page => page.getByRole('dialog');
const meta = (page, text) => dialog(page).getByText(text, { exact: true });

test('countParagraphs: blank lines split, single newlines do not, singular for 1', () => {
  expect(countParagraphs('')).toBe('0 paragraphs');
  expect(countParagraphs('  \n \t\n ')).toBe('0 paragraphs');
  expect(countParagraphs('One')).toBe('1 paragraph');
  expect(countParagraphs('a\nb')).toBe('1 paragraph');
  expect(countParagraphs('a\n\nb')).toBe('2 paragraphs');
  expect(countParagraphs('a\n   \nb')).toBe('2 paragraphs');
  expect(countParagraphs('\n\n a\n\nb \n\n\n')).toBe('2 paragraphs');
  expect(countParagraphs('# Head\n- one\n- two')).toBe('1 paragraph');
});

test.describe('editor', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(n => { if (!localStorage.getItem('@morrow/notes-v2')) localStorage.setItem('@morrow/notes-v2', JSON.stringify(n)); }, NOTES);
    await page.goto('/');
    await expect(page.getByText('Essay').last()).toBeVisible(T);
    await page.getByRole('tab', { name: 'Notes' }).click();
  });

  test('cards show no paragraph count; an existing note shows it last, before Edit, in the meta style', async ({ page }) => {
    await expect(page.getByText(/paragraph/)).toHaveCount(0);
    await page.getByText('Essay', { exact: true }).last().click();
    await expect(meta(page, '3 paragraphs')).toBeVisible();
    const row = meta(page, '6 words').locator('xpath=..');
    const parts = async () => (await row.locator(':scope > *').allTextContents()).map(t => t.replace(/[-]/g, '')).filter(Boolean);
    await expect.poll(parts).toEqual(['6 words', '·', '1 min read', '·', '39 characters', '·', '3 paragraphs', '·', '3 sentences', '·', '6 lines', 'Edit']);
    const style = text => meta(page, text).evaluate(el => { const s = getComputedStyle(el); return [s.color, s.fontSize, s.fontWeight]; });
    expect(await style('3 paragraphs')).toEqual(await style('6 words'));
    await expect(meta(page, '·')).toHaveCount(5);
    for (const dot of await meta(page, '·').all()) expect(await dot.getAttribute('aria-hidden')).toBe('true');
  });

  test('a new note starts at 0 and updates live while typing, before saving', async ({ page }) => {
    await page.getByLabel('Create a new note').click();
    await expect(meta(page, '0 paragraphs')).toBeVisible();
    const body = dialog(page).getByPlaceholder('Write freely...');
    for (const [text, shown] of [['   \n  ', '0 paragraphs'], ['One', '1 paragraph'], ['a\nb', '1 paragraph'], ['a\n\nb', '2 paragraphs'], ['a\n   \nb', '2 paragraphs'], ['\n\na\n\n', '1 paragraph']]) {
      await body.fill(text);
      await expect(meta(page, shown)).toBeVisible();
    }
    await body.fill('a');
    await body.press('End');
    await body.press('Enter');
    await body.press('Enter');
    await body.pressSequentially('b');
    await expect(meta(page, '2 paragraphs')).toBeVisible();
    await expect(meta(page, '2 words')).toBeVisible();
  });
});
