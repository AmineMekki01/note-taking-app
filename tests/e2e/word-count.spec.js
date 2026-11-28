const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
// The title's parent holds one card's title, body and word count.
const card = (page, title) => page.getByText(title, { exact: true }).locator('xpath=..');
const count = (page, title, text) => expect(card(page, title).getByText(text, { exact: true })).toBeVisible();

async function addNote(page, title, body) {
  await page.getByLabel('Create a new note').click();
  await page.getByPlaceholder('Title').fill(title);
  await page.getByPlaceholder('Write freely...').fill(body);
  await page.getByText('Save note', { exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
});

test('a starter note card shows its word count', async ({ page }) => {
  await count(page, 'Ideas for the weekend', '14 words');
});

test('new cards say "1 word" and "0 words", and editing the body updates the count', async ({ page }) => {
  await page.getByText('Notes', { exact: true }).last().click(); // Today has no floating create button

  await addNote(page, 'Single', 'Hello');
  await count(page, 'Single', '1 word');
  await addNote(page, 'Blank', '');
  await count(page, 'Blank', '0 words');

  await page.getByText('Single', { exact: true }).click();
  await page.getByRole('button', { name: 'Edit note text' }).click();
  await page.getByPlaceholder('Write freely...').fill('Now there are five words');
  await page.getByText('Save changes', { exact: true }).click();
  await count(page, 'Single', '5 words');
});
