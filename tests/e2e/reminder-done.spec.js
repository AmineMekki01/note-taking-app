const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const tab = (page, name) => page.getByText(name, { exact: true }).last().click();
const stat = (page, label) => page.getByText(label, { exact: true }).locator('xpath=preceding-sibling::*[1]');
const done = page => page.getByRole('button', { name: 'Mark reminder done' });
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('@morrow/notes-v2')));
const FIRST = 'Ideas for the weekend';
const SECOND = 'Project Atlas kickoff';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
});

test('Done is only on Reminders cards', async ({ page }) => {
  await expect(done(page)).toHaveCount(0);
  await tab(page, 'Notes');
  await expect(page.getByText(FIRST)).toBeVisible();
  await expect(done(page)).toHaveCount(0);
  await page.getByText(FIRST).click();
  await page.getByText('Archive', { exact: true }).last().click();
  await page.getByRole('button', { name: 'View archived notes' }).click();
  await expect(page.getByText(FIRST)).toBeVisible();
  await expect(done(page)).toHaveCount(0);
  await tab(page, 'Reminders');
  await expect(done(page)).toHaveCount(1);
});

test('Done clears only the reminder, updates Today, and survives reload', async ({ page }) => {
  await expect(stat(page, 'reminders')).toHaveText('2');
  await expect.poll(() => saved(page)).toHaveLength(3);
  const before = await saved(page);
  await tab(page, 'Reminders');
  await done(page).first().click();

  await expect(page.getByText(FIRST)).toHaveCount(0);
  await expect(page.getByText(SECOND)).toBeVisible();
  await expect(done(page)).toHaveCount(1);
  await expect(page.getByText('EDIT NOTE')).toHaveCount(0);
  // Title, body, tag, pin, archived and updatedAtMs are all untouched.
  await expect.poll(() => saved(page)).toEqual([{ ...before[0], reminder: 'No reminder', remindAt: null }, before[1], before[2]]);

  await tab(page, 'Today');
  await expect(stat(page, 'reminders')).toHaveText('1');
  await expect(page.getByText(`Tomorrow morning · Work`)).toBeVisible();

  await page.reload();
  await expect(stat(page, 'reminders')).toHaveText('1', T);
  await tab(page, 'Reminders');
  await expect(done(page)).toHaveCount(1);
  await expect(page.getByText(FIRST)).toHaveCount(0);

  await tab(page, 'Notes');
  await expect(page.getByText(before[0].body)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unpin note' })).toHaveCount(1);
  await page.getByText(FIRST).click();
  const colour = name => page.getByText(name, { exact: true }).last().evaluate(el => getComputedStyle(el.parentElement).backgroundColor);
  await expect.poll(() => colour('No reminder')).toBe('rgb(229, 241, 231)');
  expect(await colour('Later today')).not.toBe('rgb(229, 241, 231)');
});

test('search with its last match done shows No matches; all done shows the empty state', async ({ page }) => {
  await tab(page, 'Reminders');
  const search = page.getByPlaceholder('Search all your thoughts');
  await search.fill('Atlas');
  await done(page).click();
  await expect(page.getByText('No matches')).toBeVisible();
  await expect(search).toHaveValue('Atlas');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await done(page).click();
  await expect(page.getByText('Your day is clear')).toBeVisible();
  await tab(page, 'Today');
  await expect(stat(page, 'reminders')).toHaveText('0');
  await expect(page.getByText('A FRESH PAGE')).toBeVisible();
});

test('a stored notificationId is removed', async ({ page }) => {
  await expect.poll(() => saved(page)).toHaveLength(3);
  await page.evaluate(() => {
    const notes = JSON.parse(localStorage.getItem('@morrow/notes-v2'));
    notes[0].notificationId = 'abc';
    localStorage.setItem('@morrow/notes-v2', JSON.stringify(notes));
  });
  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await tab(page, 'Reminders');
  await done(page).first().click();
  await expect.poll(async () => 'notificationId' in (await saved(page))[0]).toBe(false);
});

test('at 320px the button stays inside the card, right-aligned', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => localStorage.setItem('@morrow/notes-v2', JSON.stringify(
    [{ id: 'a', title: 'Narrow', body: '', tag: 'Learning', updatedAtMs: 1, pinned: false, archived: false, reminder: 'Tomorrow morning' }])));
  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await tab(page, 'Reminders');
  const button = await done(page).boundingBox();
  const star = await page.getByRole('button', { name: 'Pin note' }).boundingBox();
  expect(Math.abs((button.x + button.width) - (star.x + star.width))).toBeLessThanOrEqual(1);
  expect(button.x + button.width).toBeLessThanOrEqual(320);
});
