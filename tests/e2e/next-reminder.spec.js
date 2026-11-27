const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const FIRST = 'Ideas for the weekend';
const SECOND = 'Project Atlas kickoff';
const hero = page => page.getByText(/^(NEXT REMINDER|A FRESH PAGE)$/).locator('xpath=../..');
const note = (id, title, reminder, updatedAtMs) => ({ id, title, body: '', tag: 'Work', updatedAtMs, pinned: false, archived: false, reminder });

const open = async page => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
};
const seed = async (page, notes) => {
  await page.addInitScript(v => localStorage.setItem('@morrow/notes-v2', v), JSON.stringify(notes));
  await open(page);
};

test('starter data shows the Later today note', async ({ page }) => {
  await open(page);
  await expect(hero(page)).toContainText(FIRST);
  await expect(hero(page)).toContainText('Later today · Personal');
});

test('a newer Next week note does not take over the hero', async ({ page }) => {
  await open(page);
  await hero(page).getByText('New note').click();
  await page.getByPlaceholder('Title').fill('Far away');
  await page.getByText('Next week', { exact: true }).last().click();
  await page.getByText('Save note').click();
  await expect(page.getByText('Far away').last()).toBeVisible();
  await expect(hero(page)).toContainText(FIRST);
});

test('clearing the soonest reminder moves the hero to the next one', async ({ page }) => {
  await open(page);
  await page.getByText(FIRST).last().click();
  await page.getByText('No reminder', { exact: true }).last().click();
  await page.getByText('Save changes').click();
  await expect(hero(page)).toContainText(SECOND);
  await expect(hero(page)).toContainText('Tomorrow morning · Work');
});

test('due time wins over stored order', async ({ page }) => {
  await seed(page, [note('a', 'Week', 'Next week', 3), note('b', 'Tomorrow', 'Tomorrow morning', 2), note('c', 'Today soon', 'Later today', 1)]);
  await expect(hero(page)).toContainText('Today soon');
});

test('on a tie the most recently updated note wins', async ({ page }) => {
  await seed(page, [note('a', 'Older', 'Later today', 1), note('b', 'Newer', 'Later today', 2), note('c', 'Oldest', 'Later today', 0)]);
  await expect(hero(page)).toContainText('Newer');
});

test('no reminders shows the fresh page hero', async ({ page }) => {
  await seed(page, [note('a', 'Plain', 'No reminder', 1)]);
  await expect(hero(page)).toContainText('Capture what matters.');
});
