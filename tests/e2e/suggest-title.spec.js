const { test, expect } = require('@playwright/test');
const { suggestTitle, deriveTitle } = require('../../src/lib/notes');

const T = { timeout: 60_000 };

test('suggestTitle: first non-empty plain line, cut at a word boundary within 40', () => {
  expect(suggestTitle('# Weekend plan\nmore')).toBe('Weekend plan');
  expect(suggestTitle('\n\n  **Buy** milk  \nlater')).toBe('Buy milk');
  expect(suggestTitle('Plan the weekend trip to the coast with everyone')).toBe('Plan the weekend trip to the coast with');
  expect(suggestTitle('x'.repeat(50))).toBe('x'.repeat(40));
  expect(suggestTitle('a'.repeat(40))).toBe('a'.repeat(40));
  expect(suggestTitle('   \n ')).toBe('');
  expect(deriveTitle('  ', '# Weekend plan\nmore', [])).toBe('Weekend plan');
  expect(deriveTitle('', '', [{ text: ' Milk ' }])).toBe('Milk');
});

test('the chip offers the suggestion, fills the title on tap and hides while the title has text', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await page.getByText('Notes', { exact: true }).last().click();
  await page.getByLabel('Create a new note').click();

  const chip = page.getByRole('button', { name: 'Use suggested title: Weekend plan' });
  await expect(page.getByRole('button', { name: /^Use suggested title/ })).toHaveCount(0);
  await page.getByPlaceholder('Write freely...').fill('# Weekend plan\nmore');
  await expect(chip.getByText('Use "Weekend plan"', { exact: true })).toBeVisible();

  await chip.click();
  await expect(page.getByPlaceholder('Title')).toHaveValue('Weekend plan');
  await expect(chip).toHaveCount(0);

  await page.getByPlaceholder('Title').fill('  ');
  await expect(chip).toBeVisible();
  await page.getByPlaceholder('Title').fill('Mine');
  await expect(chip).toHaveCount(0);
});

test('saving with an empty title stores the suggestion without Markdown marks', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await page.getByText('Notes', { exact: true }).last().click();
  await page.getByLabel('Create a new note').click();
  await page.getByPlaceholder('Write freely...').fill('# Weekend plan\nmore');
  await page.getByText('Save note', { exact: true }).click();
  await expect(page.getByText('Weekend plan', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Object.values(localStorage).join())).toContain('"title":"Weekend plan"');
});
