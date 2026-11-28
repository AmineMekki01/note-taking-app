const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
// Trailing spaces and the blank line must survive a Save untouched.
const BODY = '# Trip\n## Packing\nBring **boots** and *socks*, **_both_**\n- tent\n- stove\n1. book\n2. pack\n\nSee [example](https://example.com) or [bad](javascript:alert)  \nsecond line';
const LONG_URL = `https://example.com/${'a'.repeat(200)}`;
const note = (id, title, body) => ({ id, title, body, tag: 'Personal', updatedAtMs: 1000 - Number(id), pinned: false, archived: false, reminder: 'No reminder', items: [] });
const NOTES = [note('1', 'Weekend', BODY), note('2', 'Blank', ''), note('3', 'Long link', `Read ${LONG_URL} later`)];

const dialog = page => page.getByRole('dialog');
const input = page => dialog(page).getByPlaceholder('Write freely...');
const edit = page => dialog(page).getByRole('button', { name: 'Edit note text', exact: true });
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('@morrow/notes-v2')));
const caretAtEnd = page => expect.poll(() => page.evaluate(() => { const el = document.activeElement; return el.tagName === 'TEXTAREA' && el.selectionStart === el.value.length && el.selectionEnd === el.value.length; })).toBe(true);
const open = async (page, title) => {
  await page.getByText(title, { exact: true }).last().click();
  await expect(dialog(page).getByPlaceholder('Title')).toHaveValue(title);
};

test.beforeEach(async ({ page }) => {
  await page.context().route('https://example.com/**', route => route.fulfill({ body: 'ok' }));
  await page.addInitScript(n => { if (!localStorage.getItem('@morrow/notes-v2')) localStorage.setItem('@morrow/notes-v2', JSON.stringify(n)); }, NOTES);
  await page.goto('/');
  await expect(page.getByText('Weekend').last()).toBeVisible(T);
  await page.getByRole('tab', { name: 'Notes' }).click();
});

test('an existing note opens formatted: headings, bold, italic, list markers', async ({ page }) => {
  await open(page, 'Weekend');
  await expect(input(page)).toHaveCount(0);
  await expect(dialog(page).getByRole('heading', { name: 'Trip', level: 1 })).toBeVisible();
  await expect(dialog(page).getByRole('heading', { name: 'Packing', level: 2 })).toBeVisible();
  const style = text => dialog(page).getByText(text, { exact: true }).evaluate(el => { const s = getComputedStyle(el); return [s.fontWeight, s.fontStyle]; });
  expect(await style('boots')).toEqual(['700', 'normal']);
  expect(await style('socks')).toEqual(['400', 'italic']);
  expect(await style('both')).toEqual(['700', 'italic']);
  for (const marker of ['1.', '2.']) await expect(dialog(page).getByText(marker, { exact: true })).toBeVisible();
  await expect(dialog(page).getByText('•', { exact: true })).toHaveCount(2);
  await expect(dialog(page).getByText(/See .* or bad\s+second line/).first()).toBeVisible();
  await expect(edit(page)).toBeVisible();
});

test('tapping the body shows the raw Markdown with the caret at the end, and Save keeps it byte-for-byte', async ({ page }) => {
  await open(page, 'Weekend');
  await dialog(page).getByText('Packing', { exact: true }).click();
  await expect(input(page)).toHaveValue(BODY);
  await caretAtEnd(page);
  await expect(edit(page)).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect((await stored(page)).find(n => n.id === '1').body).toBe(BODY);
});

test('the Edit control switches to the input by keyboard; open, read, close asks nothing', async ({ page }) => {
  await open(page, 'Weekend');
  await dialog(page).getByRole('button', { name: 'Close editor' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await open(page, 'Weekend');
  await edit(page).focus();
  await page.keyboard.press('Enter');
  await expect(input(page)).toHaveValue(BODY);
  await caretAtEnd(page);
  await dialog(page).getByRole('button', { name: 'Close editor' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await open(page, 'Weekend'); // view mode again on every open
  await expect(input(page)).toHaveCount(0);
});

test('a safe link opens in a new tab without entering edit mode; a javascript: link is plain text', async ({ page }) => {
  await open(page, 'Weekend');
  const link = dialog(page).getByRole('link', { name: 'example', exact: true });
  await expect(link).toHaveAttribute('href', 'https://example.com');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  const [popup] = await Promise.all([page.waitForEvent('popup'), link.click()]);
  await expect(popup).toHaveURL('https://example.com/');
  await expect(input(page)).toHaveCount(0);
  await expect(dialog(page).getByRole('link')).toHaveCount(1);
  await expect(dialog(page).locator('a[href^="javascript"], [href*="alert"]')).toHaveCount(0);
  await dialog(page).getByText('bad', { exact: true }).click(); // plain body text: taps through to edit
  await expect(input(page)).toHaveValue(BODY);
});

test('a new note opens in edit mode with the body focused', async ({ page }) => {
  await page.getByRole('button', { name: 'Create a new note' }).click();
  await expect(input(page)).toBeFocused();
  await expect(edit(page)).toHaveCount(0);
});

test('an empty body shows the placeholder, and Edit opens the input', async ({ page }) => {
  await open(page, 'Blank');
  await expect(dialog(page).getByText('Write freely...', { exact: true })).toBeVisible();
  await expect(dialog(page).getByText('0 words')).toBeVisible();
  await edit(page).click();
  await expect(input(page)).toBeFocused();
  await expect(input(page)).toHaveValue('');
});

test('320px: Edit sits right on the word-count row with a 44px target, and a long URL wraps', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, 'Long link');
  const box = await edit(page).boundingBox();
  const sheet = await dialog(page).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x + box.width).toBeLessThanOrEqual(sheet.x + sheet.width);
  const label = edit(page).getByText('Edit', { exact: true });
  expect(await label.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const link = dialog(page).getByRole('link', { name: LONG_URL });
  expect((await link.boundingBox()).width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
