const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const BODY = '# Plan\n- **milk**\n- [shop](https://x.y)';
// The title's parent holds one card's title, body and word count.
const card = (page, title) => page.getByText(title, { exact: true }).locator('xpath=..');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await page.getByText('Notes', { exact: true }).last().click();
  await page.getByLabel('Create a new note').click();
  await page.getByPlaceholder('Title').fill('Groceries');
  await page.getByPlaceholder('Write freely...').fill(BODY);
  await page.getByText('Save note', { exact: true }).click();
});

test('a Markdown card shows plain text with no #, * or brackets', async ({ page }) => {
  const body = card(page, 'Groceries').getByText(/Plan/);
  await expect(body).toHaveText('Plan milk shop');
  for (const mark of ['#', '*', '[', ']', '(']) await expect(body).not.toContainText(mark);
  await expect(card(page, 'Groceries').getByText('3 words', { exact: true })).toBeVisible();
});

test('searching across bold text finds the note', async ({ page }) => {
  await page.getByLabel('Create a new note').click();
  await page.getByPlaceholder('Title').fill('Errand');
  await page.getByPlaceholder('Write freely...').fill('**Buy** milk');
  await page.getByText('Save note', { exact: true }).click();
  await page.getByPlaceholder('Search all your thoughts').fill('buy milk'); // only matches the plain text
  await expect(page.getByText('Errand', { exact: true })).toBeVisible();
  await expect(page.getByText('Groceries', { exact: true })).toHaveCount(0);
  await page.getByPlaceholder('Search all your thoughts').fill('https://x.y'); // the raw body still matches
  await expect(page.getByText('Groceries', { exact: true })).toBeVisible();
});

test('a note saved with no title takes it from the plain text', async ({ page }) => {
  await page.getByLabel('Create a new note').click();
  await page.getByPlaceholder('Write freely...').fill('## **Trip** notes\nbody');
  await page.getByText('Save note', { exact: true }).click();
  await expect(page.getByText('Trip notes', { exact: true })).toBeVisible();
});
