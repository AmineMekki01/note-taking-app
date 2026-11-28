const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const KEY = '@morrow/notes-v2';
const LONG = 'A long paragraph that keeps going. '.repeat(40);
const ITEMS = Array.from({ length: 7 }, (_, i) => ({ id: `i${i}`, text: `Item ${i + 1}`, done: false }));
const NOTES = [{ id: '1', title: 'Long note', body: LONG, tag: 'Personal', updatedAtMs: 1000, pinned: false, archived: false, reminder: 'No reminder', items: ITEMS }];

const editor = page => page.getByRole('dialog');
const saveButton = (page, name) => editor(page).getByRole('button', { name, exact: true });
const stored = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
const focusInDialog = page => expect.poll(() => page.evaluate(() => !!document.activeElement.closest('[role=dialog]'))).toBe(true);
// Put every scroller in the editor back at the top, so "in viewport" can't come from scrolling
const scrollEditorToTop = page => page.evaluate(() => document.querySelectorAll('[role=dialog] *').forEach(el => { if (el.scrollHeight > el.clientHeight) el.scrollTop = 0; }));

async function load(page) {
  await page.addInitScript(([k, n]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(n)); }, [KEY, NOTES]);
  await page.goto('/');
  await expect(page.getByText('Long note').last()).toBeVisible(T);
  await page.getByRole('tab', { name: 'Notes' }).click();
}

async function openExisting(page) {
  await page.getByText('Long note', { exact: true }).last().click();
  await expect(editor(page).getByPlaceholder('Title')).toHaveValue('Long note');
  await focusInDialog(page);
}

for (const [width, height] of [[320, 640], [390, 844]]) {
  test(`${width}x${height}: Save note stays in view with a long body and many items, and saves in one click`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await load(page);
    await page.getByRole('button', { name: 'Create a new note' }).click();
    await focusInDialog(page);
    await editor(page).getByPlaceholder('Title').fill('Fresh');
    await editor(page).getByPlaceholder('Write freely...').fill(LONG);
    for (let i = 1; i <= 6; i++) {
      await saveButton(page, 'Add item').click();
      await page.keyboard.type(`Task ${i}`);
    }
    await scrollEditorToTop(page);
    await expect(editor(page).getByPlaceholder('Title')).toBeInViewport();
    await expect(saveButton(page, 'Save note')).toBeInViewport();
    await saveButton(page, 'Save note').click();
    await expect(editor(page)).toHaveCount(0);
    const fresh = (await stored(page)).find(n => n.title === 'Fresh');
    expect(fresh.items.map(i => i.text)).toEqual(['Task 1', 'Task 2', 'Task 3', 'Task 4', 'Task 5', 'Task 6']);
  });

  test(`${width}x${height}: Save changes stays in view for an existing long note`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await load(page);
    await openExisting(page);
    await scrollEditorToTop(page);
    await expect(saveButton(page, 'Save changes')).toBeInViewport();
    await editor(page).getByPlaceholder('Title').fill('Long note edited');
    await saveButton(page, 'Save changes').click();
    await expect(editor(page)).toHaveCount(0);
    expect((await stored(page))[0].title).toBe('Long note edited');
  });
}

test('secondary actions stay in the scroll area below the fields', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await load(page);
  await page.getByRole('button', { name: 'Create a new note' }).click();
  await focusInDialog(page);
  const another = editor(page).getByText('Save & add another', { exact: true });
  await another.scrollIntoViewIfNeeded();
  const [a, s] = [await another.boundingBox(), await saveButton(page, 'Save note').boundingBox()];
  expect(a.y + a.height).toBeLessThanOrEqual(s.y);
});

test('with the Discard prompt open, the pinned Save cannot be clicked or reached with Tab', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  await openExisting(page);
  const box = await saveButton(page, 'Save changes').boundingBox();
  await editor(page).getByPlaceholder('Title').fill('Unsaved');
  await page.keyboard.press('Escape');
  const prompt = page.getByRole('alertdialog', { name: 'Discard changes?' });
  await expect(prompt).toBeVisible();
  await expect(editor(page).getByRole('button', { name: 'Keep editing' })).toBeFocused();

  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(prompt).toBeVisible();
  expect((await stored(page))[0].title).toBe('Long note');

  for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    expect(await page.evaluate(() => !!document.activeElement.closest('[role=alertdialog]'))).toBe(true);
  }
});
