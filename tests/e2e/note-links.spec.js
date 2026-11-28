const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const note = (id, title, body, extra = {}) => ({ id, title, body, tag: 'Personal', updatedAtMs: 1000 + Number(id), pinned: false, archived: false, reminder: 'No reminder', items: [], ...extra });
const NOTES = [
  note('1', 'A', 'see **[[Atlas]]** and [[ Moon ]]'),
  note('2', 'Atlas', 'The atlas note'),
  note('3', 'Project Atlas kickoff', 'Not the target'),
  note('4', 'Old', 'also [[atlas]]', { archived: true }),
];

const dialog = page => page.getByRole('dialog');
const title = page => dialog(page).getByPlaceholder('Title');
const open = async (page, name) => {
  await page.getByText(name, { exact: true }).last().click();
  await expect(title(page)).toHaveValue(name);
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(n => { if (!localStorage.getItem('@morrow/notes-v2')) localStorage.setItem('@morrow/notes-v2', JSON.stringify(n)); }, NOTES);
  await page.goto('/');
  await expect(page.getByText('Atlas', { exact: true }).last()).toBeVisible(T);
  await page.getByRole('tab', { name: 'Notes' }).click();
});

test('[[Atlas]] opens the note titled exactly Atlas, in view mode, and it shows Linked from: A', async ({ page }) => {
  await open(page, 'A');
  const link = dialog(page).getByRole('link', { name: 'Open note "Atlas"' });
  await expect(link).toHaveText('Atlas');
  await link.click();
  await expect(title(page)).toHaveValue('Atlas');
  await expect(dialog(page).getByRole('button', { name: 'Edit note text' })).toBeVisible();
  await expect(dialog(page).getByText('LINKED FROM')).toBeVisible();
  // The archived linker 'Old' doesn't count.
  await expect(dialog(page).getByRole('button', { name: /^Open linked note/ })).toHaveCount(1);
  await dialog(page).getByRole('button', { name: 'Open linked note "A"' }).click();
  await expect(title(page)).toHaveValue('A');
});

test('an unmatched link offers Create, prefills the title and saves only on Save', async ({ page }) => {
  await open(page, 'A');
  await dialog(page).getByRole('link', { name: 'Create note "Moon"' }).click();
  await expect(dialog(page).getByText('NEW NOTE')).toBeVisible();
  await expect(title(page)).toHaveValue('Moon');
  await expect(dialog(page).getByPlaceholder('Write freely...')).toHaveValue('');
  // Untouched: ✕ closes with no prompt and nothing is saved.
  await dialog(page).getByRole('button', { name: 'Close editor' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Moon', { exact: true })).toHaveCount(0);

  await open(page, 'A');
  await dialog(page).getByRole('link', { name: 'Create note "Moon"' }).click();
  await dialog(page).getByRole('button', { name: 'Save note' }).click();
  await expect(page.getByText('Moon', { exact: true }).last()).toBeVisible();
  await open(page, 'A');
  await expect(dialog(page).getByRole('link', { name: 'Open note "Moon"' })).toBeVisible();
});

test('a deleted linking note no longer shows under Linked from', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await open(page, 'A');
  await dialog(page).getByText('Delete', { exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await open(page, 'Atlas');
  await expect(dialog(page).getByText('Delete', { exact: true })).toBeVisible();
  await expect(dialog(page).getByText('LINKED FROM')).toHaveCount(0);
});

test('a dirty draft asks before following a link; Keep editing stays, Discard goes on', async ({ page }) => {
  await open(page, 'A');
  await dialog(page).getByText('Work', { exact: true }).click();
  const link = dialog(page).getByRole('link', { name: 'Open note "Atlas"' });
  await link.click();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(title(page)).toHaveValue('A');
  await link.click();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(title(page)).toHaveValue('Atlas');
});

test('web: note links take Tab focus and open with Enter', async ({ page }) => {
  await open(page, 'A');
  const link = dialog(page).getByRole('link', { name: 'Open note "Atlas"' });
  await expect(link).toHaveAttribute('tabindex', '0');
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveValue('Atlas');
});
