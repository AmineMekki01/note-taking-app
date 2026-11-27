const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const tab = (page, name) => page.getByText(name, { exact: true }).last().click();
const toggle = page => page.getByTestId('archive-toggle');
const expectCount = async (page, n) => {
  await expect(toggle(page)).toHaveText(`Archive · ${n}`);
  await expect(toggle(page)).toHaveAccessibleName(`View archived notes, ${n} archived`);
};
const archive = async (page, title) => {
  await page.getByText(title).click();
  await page.getByText('Archive', { exact: true }).last().click();
};
const expectSettings = async (page, text) => {
  await tab(page, 'Settings');
  await expect(page.getByText(`${text} safely stored away`)).toBeVisible();
  await tab(page, 'Notes');
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await tab(page, 'Notes');
});

test('count follows archive and restore, matches Settings and survives reload', async ({ page }) => {
  await expectCount(page, 0);
  await expectSettings(page, '0 notes');

  await archive(page, 'Ideas for the weekend');
  await expectCount(page, 1);
  await archive(page, 'Project Atlas kickoff');
  await expectCount(page, 2);
  await expectSettings(page, '2 notes');

  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await tab(page, 'Notes');
  await expectCount(page, 2);

  await page.getByRole('button', { name: 'View archived notes' }).click();
  await expect(toggle(page)).toHaveText('View active');
  await expect(toggle(page)).toHaveAccessibleName('View active notes');
  await page.getByText('Project Atlas kickoff').click();
  await page.getByText('Restore', { exact: true }).click();
  await page.getByRole('button', { name: 'View active notes' }).click();
  await expectCount(page, 1);
  await expectSettings(page, '1 note');
});

test('search and tag filters leave the count alone', async ({ page }) => {
  await archive(page, 'Ideas for the weekend');
  await page.getByPlaceholder('Search all your thoughts').fill('zzz');
  await expect(page.getByText('No matches')).toBeVisible();
  await expectCount(page, 1);
  await page.getByRole('button', { name: 'Clear search' }).click();
  for (const name of [/^Work \d/, /^Learning \d/, /^All \d/]) {
    await page.getByRole('button', { name }).click();
    await expectCount(page, 1);
  }
});
