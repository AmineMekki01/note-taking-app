const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const TABS = ['Today', 'Notes', 'Reminders', 'Settings'];

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
});

test('tab bar exposes tabs and the selected one', async ({ page }) => {
  await expect(page.getByRole('tablist').getByRole('tab')).toHaveCount(TABS.length);
  for (const current of [...TABS.slice(1), 'Today']) {
    await page.getByRole('tab', { name: current, exact: true }).click();
    for (const name of TABS) {
      await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', String(name === current));
    }
  }
  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(page.getByText('Your library')).toBeVisible();
});

test('sort control and create button are findable by role', async ({ page }) => {
  await page.getByRole('tab', { name: 'Notes' }).click();
  const sort = name => page.getByRole('button', { name: `Sort notes, currently ${name}`, exact: true });
  for (const [from, to] of [['Newest', 'Oldest'], ['Oldest', 'Title A–Z'], ['Title A–Z', 'Title Z–A'], ['Title Z–A', 'Pinned'], ['Pinned', 'Newest']]) {
    await sort(from).click();
    await expect(sort(to)).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Create a new note' })).toBeVisible();
});
