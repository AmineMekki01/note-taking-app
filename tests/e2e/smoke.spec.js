const { test, expect } = require('@playwright/test');

test('Today screen renders the quick-add input', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible({ timeout: 60_000 });
});
