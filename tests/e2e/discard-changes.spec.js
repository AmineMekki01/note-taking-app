const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const NOTES = [{ id: '1', title: 'Groceries', body: 'From the market', tag: 'Personal', updatedAtMs: 1000, pinned: false, archived: false, reminder: 'No reminder', items: [{ id: 'a', text: 'Milk', done: false }] }];

const editor = page => page.getByRole('dialog');
const prompt = page => page.getByRole('alertdialog', { name: 'Discard changes?' });
const button = (page, name) => editor(page).getByRole('button', { name, exact: true });
const title = page => editor(page).getByPlaceholder('Title');
const body = page => editor(page).getByPlaceholder('Write freely...');
const close = page => button(page, 'Close editor').click();
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('@morrow/notes-v2')));
const focusInDialog = page => expect.poll(() => page.evaluate(() => !!document.activeElement.closest('[role=dialog]'))).toBe(true);
const openNote = async page => {
  await page.getByText('Groceries', { exact: true }).last().click();
  await expect(title(page)).toHaveValue('Groceries');
  await focusInDialog(page);
};
const openNew = async page => {
  await page.getByRole('button', { name: 'Create a new note' }).click();
  await expect(title(page)).toHaveValue('');
  await focusInDialog(page);
};
const closedWithoutPrompt = async page => {
  await expect(editor(page)).toHaveCount(0);
  await expect(prompt(page)).toHaveCount(0);
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(n => { if (!localStorage.getItem('@morrow/notes-v2')) localStorage.setItem('@morrow/notes-v2', JSON.stringify(n)); }, NOTES);
  await page.goto('/');
  await expect(page.getByText('Groceries').last()).toBeVisible(T);
  await page.getByRole('tab', { name: 'Notes' }).click();
});

for (const [name, open] of [['an existing', openNote], ['a new', openNew]]) {
  test(`untouched ${name} note closes at once with ✕ and with Esc`, async ({ page }) => {
    await open(page);
    await close(page);
    await closedWithoutPrompt(page);
    await open(page);
    await page.keyboard.press('Escape');
    await closedWithoutPrompt(page);
  });
}

const EDITS = {
  title: page => title(page).fill('Groceries '),
  body: async page => { await button(page, 'Edit note text').click(); await body(page).fill('Changed'); },
  'item text': page => editor(page).getByLabel('Item text').fill('Oat milk'),
  'item checked': page => editor(page).getByRole('checkbox', { name: 'Milk' }).click(),
  'added empty item': page => button(page, 'Add item').click(),
  collection: page => editor(page).getByText('Work', { exact: true }).click(),
  reminder: page => editor(page).getByText('Next week', { exact: true }).click(),
};
for (const [name, edit] of Object.entries(EDITS)) {
  test(`changed ${name}: ✕ asks first`, async ({ page }) => {
    await openNote(page);
    await edit(page);
    await close(page);
    await expect(prompt(page)).toBeVisible();
    await expect(button(page, 'Keep editing')).toBeFocused();
    await expect(button(page, 'Discard')).toBeVisible();
  });
}

test('Keep editing keeps every edit and returns focus to ✕', async ({ page }) => {
  await openNote(page);
  await title(page).fill('Draft title');
  await editor(page).getByLabel('Item text').fill('Oat milk');
  await close(page);
  await button(page, 'Keep editing').click();
  await expect(prompt(page)).toHaveCount(0);
  await expect(title(page)).toHaveValue('Draft title');
  await expect(editor(page).getByLabel('Item text')).toHaveValue('Oat milk');
  await expect(button(page, 'Close editor')).toBeFocused();
});

test('Discard closes and the stored note is unchanged', async ({ page }) => {
  const before = await stored(page);
  await openNote(page);
  await title(page).fill('Draft title');
  await editor(page).getByRole('checkbox', { name: 'Milk' }).click();
  await close(page);
  await button(page, 'Discard').click();
  await closedWithoutPrompt(page);
  expect(await stored(page)).toEqual(before);
  await openNote(page);
  await expect(editor(page).getByRole('checkbox', { name: 'Milk' })).not.toBeChecked();
  await expect(prompt(page)).toHaveCount(0);
});

test('discarding a new note creates nothing', async ({ page }) => {
  await openNew(page);
  await title(page).fill('Never saved');
  await close(page);
  await button(page, 'Discard').click();
  await closedWithoutPrompt(page);
  expect(await stored(page)).toHaveLength(1);
});

test('Esc asks, Esc again keeps editing and returns focus to the field', async ({ page }) => {
  await openNote(page);
  await button(page, 'Edit note text').click();
  await body(page).fill('Changed');
  for (let round = 0; round < 2; round++) {
    await page.keyboard.press('Escape');
    await expect(button(page, 'Keep editing')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(prompt(page)).toHaveCount(0);
    await expect(body(page)).toBeFocused();
    await expect(body(page)).toHaveValue('Changed');
  }
});

test('Tab and Shift+Tab stay on the two buttons; Enter activates them', async ({ page }) => {
  await openNote(page);
  await title(page).fill('Draft');
  await page.keyboard.press('Escape');
  const keep = button(page, 'Keep editing');
  const discard = button(page, 'Discard');
  await expect(keep).toBeFocused();
  for (const [key, target] of [['Tab', discard], ['Tab', keep], ['Tab', discard], ['Shift+Tab', keep], ['Shift+Tab', discard], ['Shift+Tab', keep]]) {
    await page.keyboard.press(key);
    await expect(target).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(prompt(page)).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(keep).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await closedWithoutPrompt(page);
});

test('changing a field back closes without a prompt', async ({ page }) => {
  await openNote(page);
  await title(page).fill('Other');
  await title(page).fill('Groceries');
  await editor(page).getByRole('checkbox', { name: 'Milk' }).click();
  await editor(page).getByRole('checkbox', { name: 'Milk' }).click();
  await button(page, 'Add item').click();
  await button(page, 'Remove empty item').click();
  await close(page);
  await closedWithoutPrompt(page);
});

test('after Save & add another the blank form closes without a prompt', async ({ page }) => {
  await openNew(page);
  await title(page).fill('First');
  await editor(page).getByText('Work', { exact: true }).click();
  await editor(page).getByText('Save & add another').click();
  await expect(title(page)).toHaveValue('');
  await close(page);
  await closedWithoutPrompt(page);
});

test('Save changes and Save note close without a prompt', async ({ page }) => {
  await openNote(page);
  await button(page, 'Edit note text').click();
  await body(page).fill('Changed');
  await editor(page).getByText('Save changes').click();
  await closedWithoutPrompt(page);
  await openNew(page);
  await title(page).fill('Fresh');
  await editor(page).getByText('Save note').click();
  await closedWithoutPrompt(page);
});

test('prompt covers a scrolled editor at 320x640 and keeps the scroll position', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openNew(page);
  await title(page).fill('Draft');
  for (let i = 0; i < 6; i++) await button(page, 'Add item').click();
  await editor(page).getByText('Next week', { exact: true }).click();
  const scrollTop = () => title(page).evaluate(input => { let el = input; while (el && !el.scrollTop) el = el.parentElement; return el?.scrollTop ?? 0; });
  const before = await scrollTop();
  expect(before).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  const keep = await button(page, 'Keep editing').boundingBox();
  const discard = await button(page, 'Discard').boundingBox();
  expect(keep.y).toBe(discard.y);
  expect(discard.x + discard.width).toBeLessThanOrEqual(320);
  expect(keep.height).toBe(44);
  await page.mouse.click(10, keep.y); // scrim: does nothing
  await expect(prompt(page)).toBeVisible();
  await button(page, 'Keep editing').click();
  expect(await scrollTop()).toBe(before);
});
