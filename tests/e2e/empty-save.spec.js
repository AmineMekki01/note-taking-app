const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };

for (const button of ['Save note', 'Save & add another']) {
  test(`"${button}" with an empty draft alerts, keeps the editor open and adds no note`, async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('quick-add')).toBeVisible(T);
    await page.getByText('Notes', { exact: true }).last().click();
    const noteCount = page.getByText(/^\d+ notes? to explore$/);
    const before = await noteCount.textContent();

    await page.getByLabel('Create a new note').click();
    // Whitespace only counts as empty, and proves the draft survives the dialog.
    await page.getByPlaceholder('Title').fill('  ');
    const dialogs = [];
    page.on('dialog', dialog => { dialogs.push([dialog.type(), dialog.message()]); dialog.dismiss(); });
    await page.getByText(button, { exact: true }).click();

    await expect.poll(() => dialogs).toEqual([['alert', 'Add a thought\n\nWrite a title or a note before saving.']]);
    await expect(page.getByText('Capture a thought')).toBeVisible();
    await expect(page.getByPlaceholder('Title')).toHaveValue('  ');
    await expect(noteCount).toHaveText(before);
  });
}
