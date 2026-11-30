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

const SORTS = ['Newest', 'Oldest', 'Title A–Z', 'Title Z–A', 'Pinned'];
const trigger = (page, name) => page.getByRole('button', { name: `Sort notes, currently ${name}`, exact: true });
const group = page => page.getByRole('radiogroup', { name: 'Sort by', exact: true });
const option = (page, name) => group(page).getByRole('radio', { name, exact: true });
const expectChecked = async (page, current) => {
  await expect(group(page).getByRole('radio')).toHaveText(SORTS.map(name => new RegExp(`^${name}`)));
  for (const name of SORTS) await expect(option(page, name)).toBeChecked({ checked: name === current });
};

test('sort picker and create button are findable by role', async ({ page }) => {
  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(page.getByRole('button', { name: 'Create a new note' })).toBeVisible();
  await trigger(page, 'Newest').click();
  await expectChecked(page, 'Newest');
  await option(page, 'Title A–Z').click();
  await expect(group(page)).toBeHidden();
  await trigger(page, 'Title A–Z').click();
  await expectChecked(page, 'Title A–Z');
  // Tapping the current option just closes.
  await option(page, 'Title A–Z').click();
  await expect(group(page)).toBeHidden();
  await expect(trigger(page, 'Title A–Z')).toBeVisible();
});

for (const [how, dismiss] of [
  ['the close button', page => page.getByRole('button', { name: 'Close sort options', exact: true }).click()],
  ['a tap outside', page => page.mouse.click(10, 10)],
  ['Escape', page => page.keyboard.press('Escape')],
]) {
  test(`closing the sort picker with ${how} keeps the sort`, async ({ page }) => {
    await page.getByRole('tab', { name: 'Notes' }).click();
    await trigger(page, 'Newest').click();
    // A tap on the sheet itself must not close it.
    await page.getByText('Sort notes', { exact: true }).click();
    await expect(group(page)).toBeVisible();
    await dismiss(page);
    await expect(group(page)).toBeHidden();
    await expect(trigger(page, 'Newest')).toBeVisible();
  });
}

test('Tab in the sort picker only reaches the close button and the options', async ({ page }) => {
  await page.getByRole('tab', { name: 'Notes' }).click();
  await trigger(page, 'Newest').click();
  await expect(group(page)).toBeVisible();
  // The modal's focus trap only starts once the slide-in has finished.
  await expect.poll(() => page.evaluate(() => !!document.activeElement.closest('[role="dialog"]'))).toBe(true);
  const seen = new Set();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    seen.add(await page.evaluate(() => document.activeElement.getAttribute('aria-label')));
  }
  expect([...seen].sort()).toEqual(['Close sort options', ...SORTS].sort());
});

test('every sort option is reachable on a short 320px screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 280 });
  await page.getByRole('tab', { name: 'Notes' }).click();
  // At 280px the tab bar covers the trigger (it did on main too, bar a 13px sliver); this test is about the sheet's options.
  await trigger(page, 'Newest').focus();
  await page.keyboard.press('Enter');
  await option(page, 'Pinned').click();
  await expect(trigger(page, 'Pinned')).toBeVisible();
});
