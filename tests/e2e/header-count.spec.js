const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const tab = (page, name) => page.getByText(name, { exact: true }).last().click();
const eyebrow = (page, n) => page.getByText(`${n} ${n === 1 ? 'THOUGHT' : 'THOUGHTS'} IN YOUR SPACE`, { exact: true });
const open = async (page, title) => { await tab(page, 'Today'); await page.getByText(title).last().click(); };

test('header counts active notes on Settings, Notes and Reminders, with a singular', async ({ page }) => {
  page.on('dialog', dialog => dialog.accept());
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await expect(page.getByText(/IN YOUR SPACE/)).toHaveCount(0); // Today shows the date

  for (const name of ['Settings', 'Notes', 'Reminders']) {
    await tab(page, name);
    await expect(eyebrow(page, 3)).toBeVisible();
  }

  // Archive and restore.
  await open(page, 'Project Atlas kickoff');
  await page.getByText('Archive', { exact: true }).click();
  await tab(page, 'Settings');
  await expect(eyebrow(page, 2)).toBeVisible();
  await page.getByText('Archive', { exact: true }).click();
  await page.getByText('Project Atlas kickoff').click();
  await page.getByText('Restore', { exact: true }).click();
  await tab(page, 'Settings');
  await expect(eyebrow(page, 3)).toBeVisible();

  // Delete down to one, then zero.
  for (const [title, left] of [['Ideas for the weekend', 2], ['Project Atlas kickoff', 1]]) {
    await open(page, title);
    await page.getByText('Delete', { exact: true }).click();
    await tab(page, 'Settings');
    await expect(eyebrow(page, left)).toBeVisible();
  }
  for (const name of ['Notes', 'Reminders']) {
    await tab(page, name);
    await expect(eyebrow(page, 1)).toBeVisible();
  }
  await open(page, 'Books I want to remember');
  await page.getByText('Delete', { exact: true }).click();
  await tab(page, 'Settings');
  await expect(eyebrow(page, 0)).toBeVisible();

  // Adding from Settings updates in place.
  await page.getByLabel('Create a new note').click();
  await page.getByPlaceholder('Title').fill('Fresh one');
  await page.getByText('Save note', { exact: true }).click();
  await expect(eyebrow(page, 1)).toBeVisible();
});
