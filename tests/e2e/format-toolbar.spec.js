const { test, expect } = require('@playwright/test');

const T = { timeout: 60_000 };
const NAMES = ['Heading', 'Bold', 'Italic', 'Bullet list', 'Numbered list', 'Link'];
const NOTES = [{ id: '1', title: 'Groceries', body: 'milk\neggs', tag: 'Personal', updatedAtMs: 1000, pinned: false, archived: false, reminder: 'No reminder', items: [] }];

const dialog = page => page.getByRole('dialog');
const input = page => dialog(page).getByPlaceholder('Write freely...');
const toolbar = page => dialog(page).getByRole('toolbar', { name: 'Formatting' });
const button = (page, name) => toolbar(page).getByRole('button', { name, exact: true });
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('@morrow/notes-v2')));
// The textarea has focus and this selection.
const selected = (page, start, end) => expect.poll(() => page.evaluate(() => { const el = document.activeElement; return el.tagName === 'TEXTAREA' ? [el.selectionStart, el.selectionEnd] : null; })).toEqual([start, end]);
const open = async (page, title) => {
  await page.getByText(title, { exact: true }).last().click();
  await expect(dialog(page).getByPlaceholder('Title')).toHaveValue(title);
};
const newNote = async page => {
  await page.getByRole('button', { name: 'Create a new note' }).click();
  await expect(input(page)).toBeFocused();
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(n => { if (!localStorage.getItem('@morrow/notes-v2')) localStorage.setItem('@morrow/notes-v2', JSON.stringify(n)); }, NOTES);
  await page.goto('/');
  await expect(page.getByText('Groceries').last()).toBeVisible(T);
  await page.getByRole('tab', { name: 'Notes' }).click();
});

test('type milk, select it, Bold, Save, reopen: bold in the view, **milk** in the source', async ({ page }) => {
  await newNote(page);
  await dialog(page).getByPlaceholder('Title').fill('Shop');
  await input(page).click();
  await input(page).pressSequentially('milk');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
  await button(page, 'Bold').click();
  await expect(input(page)).toHaveValue('**milk**');
  await selected(page, 2, 6);
  await dialog(page).getByRole('button', { name: 'Save note' }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect((await stored(page)).find(n => n.title === 'Shop').body).toBe('**milk**');

  await open(page, 'Shop');
  await expect(toolbar(page)).toHaveCount(0);
  const weight = await dialog(page).getByText('milk', { exact: true }).evaluate(el => getComputedStyle(el).fontWeight);
  expect(weight).toBe('700');
  await dialog(page).getByRole('button', { name: 'Edit note text', exact: true }).click();
  await expect(input(page)).toHaveValue('**milk**');
  await expect(toolbar(page)).toBeVisible();
});

test('the six buttons are named, in tab order between the body and Save, and work with Enter and Space', async ({ page }) => {
  await newNote(page);
  await expect(toolbar(page).getByRole('button')).toHaveCount(6);
  for (const name of NAMES) await expect(button(page, name)).toBeVisible();
  // Walk back from Save: Link, Numbered list, ... Heading.
  await dialog(page).getByRole('button', { name: 'Save note' }).focus();
  for (const name of [...NAMES].reverse()) {
    await page.keyboard.press('Shift+Tab');
    await expect(button(page, name)).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(input(page)).toHaveValue('# ');
  await selected(page, 2, 2);
  await page.keyboard.type('Trip');
  await button(page, 'Italic').focus();
  await page.keyboard.press('Space');
  await expect(input(page)).toHaveValue('# Trip**');
  await selected(page, 7, 7);
  await page.keyboard.type('now');
  await expect(input(page)).toHaveValue('# Trip*now*');
});

test('lists toggle on the touched lines; Link selects https:// so typing replaces it', async ({ page }) => {
  await open(page, 'Groceries');
  await expect(toolbar(page)).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'Edit note text', exact: true }).click();
  await page.keyboard.press('ControlOrMeta+a');
  await button(page, 'Numbered list').click();
  await expect(input(page)).toHaveValue('1. milk\n2. eggs');
  await button(page, 'Bullet list').click();
  await expect(input(page)).toHaveValue('- milk\n- eggs');
  await button(page, 'Bullet list').click();
  await expect(input(page)).toHaveValue('milk\neggs');
  // The selection is still both lines; select just "eggs" for the link.
  await selected(page, 0, 9);
  await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
  await button(page, 'Link').click();
  await selected(page, 12, 20);
  await page.keyboard.type('shop.example');
  await expect(input(page)).toHaveValue('milk\n[eggs](shop.example)');
});

test('a press while the title has focus still formats the body at its last caret', async ({ page }) => {
  await open(page, 'Groceries');
  await dialog(page).getByRole('button', { name: 'Edit note text', exact: true }).click();
  await dialog(page).getByPlaceholder('Title').focus();
  await button(page, 'Bold').click();
  await expect(input(page)).toHaveValue('milk\neggs****');
  await selected(page, 11, 11);
});

test.describe('320×640', () => {
  test.use({ viewport: { width: 320, height: 640 } });
  test('the toolbar is one row and Save stays visible', async ({ page }) => {
    await newNote(page);
    const boxes = await Promise.all(NAMES.map(name => button(page, name).boundingBox()));
    for (const box of boxes) expect([box.width, box.height, box.y]).toEqual([44, 44, boxes[0].y]);
    await expect(dialog(page).getByRole('button', { name: 'Save note' })).toBeInViewport();
  });
});
