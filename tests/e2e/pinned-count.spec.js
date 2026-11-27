const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const tab = (page, name) => page.getByText(name, { exact: true }).last().click();
const chip = page => page.getByRole('switch', { name: /^Pinned first/ });
const expectCount = async (page, n) => {
  await expect(chip(page)).toHaveAccessibleName(`Pinned first, ${n} pinned`);
  await expect(chip(page).getByText(String(n), { exact: true })).toBeVisible();
};
const css = locator => locator.evaluate(el => { const s = getComputedStyle(el); return [s.color, s.fontSize, s.fontWeight, s.minWidth]; });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await tab(page, 'Notes');
});

test('count follows pin, unpin, archive and restore', async ({ page }) => {
  await expectCount(page, 1);
  await page.getByRole('button', { name: 'Pin note', exact: true }).first().click();
  await expectCount(page, 2);
  await page.getByRole('button', { name: 'Unpin note' }).last().click();
  await expectCount(page, 1);

  // The pinned starter note: archiving it takes the count to zero, restoring brings it back.
  const title = 'Ideas for the weekend';
  await page.getByText(title).click();
  await page.getByText('Archive', { exact: true }).last().click();
  await expectCount(page, 0);
  await page.getByRole('button', { name: 'View archived notes' }).click();
  await page.getByText(title).click();
  await page.getByText('Restore', { exact: true }).click();
  await page.getByRole('button', { name: 'View active notes' }).click();
  await expectCount(page, 1);
});

test('search and tag filters leave the count alone', async ({ page }) => {
  await page.getByPlaceholder('Search all your thoughts').fill('zzz');
  await expect(page.getByText('No matches')).toBeVisible();
  await expectCount(page, 1);
  await page.getByRole('button', { name: 'Clear search' }).click();
  for (const name of [/^Work \d/, /^Learning \d/, /^All \d/]) {
    await page.getByRole('button', { name }).click();
    await expectCount(page, 1);
  }
});

test('count is styled like the tag chip counts, off and on', async ({ page }) => {
  const mine = chip(page).getByText('1', { exact: true });
  const tagCount = name => page.getByRole('button', { name }).getByText(/^\d+$/);
  expect(await css(mine)).toEqual(await css(tagCount(/^Work \d/))); // inactive
  await chip(page).click();
  // No toBeChecked: react-native-web 0.19 drops accessibilityState, so assert the green style instead.
  const activeCss = await css(tagCount(/^All \d/));
  await expect.poll(() => css(mine)).toEqual(activeCss);
});
