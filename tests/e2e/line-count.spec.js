const { test, expect } = require('@playwright/test');
const { countLines } = require('../../src/lib/notes');

const T = { timeout: 60_000 };
const note = (id, title, body) => ({ id, title, body, tagId: null, updatedAtMs: 1000 - Number(id), pinned: false, archived: false, reminder: 'No reminder', items: [], photos: [], locked: false });
const NOTES = [note('1', 'Poem', 'Roses are red\nViolets are blue\n\nSugar is sweet')];

const dialog = page => page.getByRole('dialog');
const meta = (page, text) => dialog(page).getByText(text, { exact: true });

test('countLines: every \\n-separated line counts, blank or trailing; empty or whitespace is 0', () => {
  expect(countLines('')).toBe('0 lines');
  expect(countLines('  \n ')).toBe('0 lines');
  expect(countLines('Hello')).toBe('1 line');
  expect(countLines('a\nb')).toBe('2 lines');
  expect(countLines('a\n\nb')).toBe('3 lines');
  expect(countLines('a\n')).toBe('2 lines');
});

test.describe('editor', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(n => { if (!localStorage.getItem('@morrow/notes-v2')) localStorage.setItem('@morrow/notes-v2', JSON.stringify(n)); }, NOTES);
    await page.goto('/');
    await expect(page.getByText('Poem').last()).toBeVisible(T);
    await page.getByRole('tab', { name: 'Notes' }).click();
  });

  test('cards show no line count; an existing note shows it last, before Edit, in the meta style', async ({ page }) => {
    await expect(page.getByText(/^\d+ lines?$/)).toHaveCount(0);
    await page.getByText('Poem', { exact: true }).last().click();
    await expect(meta(page, '4 lines')).toBeVisible();
    const row = meta(page, '9 words').locator('xpath=..');
    const parts = async () => (await row.locator(':scope > *').allTextContents()).map(t => t.replace(/[-]/g, '')).filter(Boolean); // drop icon glyphs
    await expect.poll(parts).toEqual(['9 words', '·', '1 min read', '·', '46 characters', '·', '2 paragraphs', '·', '1 sentence', '·', '4 lines', 'Edit']);
    const style = text => meta(page, text).evaluate(el => { const s = getComputedStyle(el); return [s.color, s.fontSize, s.fontWeight]; });
    expect(await style('4 lines')).toEqual(await style('1 sentence'));
    await expect(meta(page, '·')).toHaveCount(5);
    for (const dot of await meta(page, '·').all()) expect(await dot.getAttribute('aria-hidden')).toBe('true');
  });

  test('a new note starts at 0 lines and updates on each keystroke, Enter included', async ({ page }) => {
    await page.getByLabel('Create a new note').click();
    await expect(meta(page, '0 lines')).toBeVisible();
    const body = dialog(page).getByPlaceholder('Write freely...');
    await body.pressSequentially('H');
    await expect(meta(page, '1 line')).toBeVisible();
    await body.pressSequentially('ello');
    await expect(meta(page, '1 line')).toBeVisible();
    await body.press('Enter');
    await expect(meta(page, '2 lines')).toBeVisible();
    await body.pressSequentially('World');
    await expect(meta(page, '2 lines')).toBeVisible();
  });

  test('320px: the wrapped row is not clipped and Edit stays visible in view mode', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByText('Poem', { exact: true }).last().click();
    const sheet = await dialog(page).boundingBox();
    for (const text of ['9 words', '4 lines']) {
      const box = await meta(page, text).boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(sheet.x);
      expect(box.x + box.width).toBeLessThanOrEqual(sheet.x + sheet.width);
    }
    const edit = dialog(page).getByRole('button', { name: 'Edit note text' });
    await expect(edit).toBeVisible();
    await edit.click();
    await expect(dialog(page).getByPlaceholder('Write freely...')).toBeFocused();
  });
});
