const { test, expect } = require('@playwright/test');

const NOTES = '@morrow/notes-v2';
const TAGS = '@morrow/tags';
const SCHEMA = '@morrow/schema';
const T = { timeout: 60_000 };
const DAY = 864e5;
const now = Date.now();
const BUILT_IN = [{ id: 'personal', name: 'Personal', color: 'softGreen' }, { id: 'work', name: 'Work', color: 'tagWork' }];
const note = (id, title, extra = {}) => ({ id, title, body: '', tagId: 'personal', updatedAtMs: now - Number(id) * 1000, pinned: false, archived: false, reminder: 'No reminder', items: [], ...extra });
const NOTES_V3 = [
  note('1', 'Plan trip', { tagId: 'work', pinned: true, items: [{ id: 'i1', text: 'Book train', done: true }, { id: 'i2', text: 'Pack', done: false }] }),
  note('2', 'Grocery list'),
  note('3', 'Call dentist', { reminder: 'Pick date & time', remindAt: now + 3 * DAY }),
];

// Seed only on the first load so reloads see whatever the app left behind.
const seed = (page, notes = NOTES_V3) => page.addInitScript(e => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  Object.entries(e).forEach(([k, v]) => localStorage.setItem(k, v));
}, { [NOTES]: JSON.stringify(notes), [TAGS]: JSON.stringify(BUILT_IN), [SCHEMA]: '3' });
const stored = async page => JSON.parse(await page.evaluate(k => localStorage.getItem(k), NOTES));
const tab = (page, name) => page.getByRole('tab', { name }).click();
const open = async page => { await page.goto('/'); await expect(page.getByTestId('quick-add')).toBeVisible(T); };
const editor = page => page.getByRole('dialog');
const deleteNote = async (page, title) => {
  await tab(page, 'Notes');
  await page.getByText(title, { exact: true }).click();
  await editor(page).getByText('Delete', { exact: true }).click();
  await expect(editor(page)).toHaveCount(0);
};
const openTrash = async page => {
  await tab(page, 'Settings');
  await page.getByRole('button', { name: /^Trash, / }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Trash', { exact: true })).toBeVisible();
  return sheet;
};
// Records window.confirm messages and answers with `answer`.
const answerConfirm = (page, answer) => page.evaluate(a => { window.__asked = []; window.confirm = m => { window.__asked.push(m); return a; }; }, answer);
const asked = page => page.evaluate(() => window.__asked);

test('delete moves to Trash without asking; it leaves Notes and counts, Undo brings it back', async ({ page }) => {
  await seed(page);
  await open(page);
  await answerConfirm(page, true);
  await deleteNote(page, 'Grocery list');
  expect(await asked(page)).toEqual([]);
  const toast = page.getByTestId('undo-toast');
  await expect(toast.getByText('Moved to Trash', { exact: true })).toBeVisible();
  await expect(page.getByText('Grocery list', { exact: true })).toHaveCount(0);
  await expect(page.getByText('2 notes to explore')).toBeVisible();
  // Still stored, marked as trashed.
  expect((await stored(page)).find(n => n.id === '2').deletedAtMs).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Undo delete' }).click();
  await expect(toast).toHaveCount(0);
  await expect(page.getByText('Grocery list', { exact: true })).toBeVisible();
  await expect(page.getByText('3 notes to explore')).toBeVisible();
  await expect.poll(async () => (await stored(page)).find(n => n.id === '2').deletedAtMs).toBeUndefined();

  // Deleted again: it sits in Trash, and the Settings row counts it.
  await deleteNote(page, 'Grocery list');
  await tab(page, 'Settings');
  await expect(page.getByRole('button', { name: 'Trash, 1 note' })).toBeVisible();
  await expect(page.getByText('1 note · deleted after 30 days')).toBeVisible();
  const sheet = await openTrash(page);
  await expect(sheet.getByText('Grocery list', { exact: true })).toBeVisible();
  await expect(sheet.getByText('Deleted today')).toBeVisible();
});

test('Restore from Trash brings the note back with its tag, pin and checklist', async ({ page }) => {
  await seed(page);
  await open(page);
  await deleteNote(page, 'Plan trip');
  const sheet = await openTrash(page);
  await sheet.getByRole('button', { name: 'Restore Plan trip' }).click();
  await expect(sheet.getByText('Trash is empty. Deleted notes stay here for 30 days.')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Empty Trash' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Close trash' }).click();
  await expect(page.getByRole('button', { name: 'Trash, empty' })).toBeVisible();

  const back = (await stored(page)).find(n => n.id === '1');
  expect(back).toMatchObject({ tagId: 'work', pinned: true, items: NOTES_V3[0].items });
  expect(back.deletedAtMs).toBeUndefined();
  await tab(page, 'Notes');
  await page.getByRole('button', { name: /^Work/ }).click();
  await expect(page.getByText('Plan trip', { exact: true })).toBeVisible();
  await expect(page.getByText('Book train')).toBeVisible();
});

test('on load, trash older than 30 days is removed; 29 days stays in Trash', async ({ page }) => {
  await seed(page, [...NOTES_V3, note('4', 'Old trash', { deletedAtMs: now - 31 * DAY }), note('5', 'Recent trash', { deletedAtMs: now - 29 * DAY })]);
  await open(page);
  await expect.poll(async () => (await stored(page)).map(n => n.id)).toEqual(['1', '2', '3', '5']);
  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  expect((await stored(page)).map(n => n.id)).toEqual(['1', '2', '3', '5']);
  const sheet = await openTrash(page);
  await expect(sheet.getByText('Recent trash', { exact: true })).toBeVisible();
  await expect(sheet.getByText('Deleted 29 days ago')).toBeVisible();
  await expect(sheet.getByText('Old trash')).toHaveCount(0);
});

test('Delete forever and Empty Trash ask first; Cancel keeps the notes', async ({ page }) => {
  await seed(page, [...NOTES_V3, note('4', 'Trash A', { deletedAtMs: now - DAY }), note('5', 'Trash B', { deletedAtMs: now - 3 * DAY }), note('6', 'Trash C', { deletedAtMs: now })]);
  await open(page);
  const sheet = await openTrash(page);
  // Newest deleted first.
  await expect(sheet.getByText(/^Trash [ABC]$/)).toHaveText(['Trash C', 'Trash A', 'Trash B']);
  await expect(sheet.getByText('Deleted yesterday')).toBeVisible();
  await expect(sheet.getByText('Deleted 3 days ago')).toBeVisible();

  await answerConfirm(page, false);
  await sheet.getByRole('button', { name: 'Delete Trash A forever' }).click();
  await sheet.getByRole('button', { name: 'Empty Trash' }).click();
  expect(await asked(page)).toEqual(["Delete this note forever?\n\nThis can't be undone.", "Delete 3 notes forever?\n\nThis can't be undone."]);
  await expect(sheet.getByText(/^Trash [ABC]$/)).toHaveCount(3);
  expect((await stored(page)).length).toBe(6);

  await answerConfirm(page, true);
  await sheet.getByRole('button', { name: 'Delete Trash A forever' }).click();
  await expect(sheet.getByText('Trash A')).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).map(n => n.id)).toEqual(['1', '2', '3', '5', '6']);
  await sheet.getByRole('button', { name: 'Empty Trash' }).click();
  expect((await asked(page))[1]).toBe("Delete 2 notes forever?\n\nThis can't be undone.");
  await expect(sheet.getByText('Trash is empty. Deleted notes stay here for 30 days.')).toBeVisible();
  await expect.poll(async () => (await stored(page)).map(n => n.id)).toEqual(['1', '2', '3']);
});

test("trashed notes don't appear in search, Reminders, the Today hero or stats", async ({ page }) => {
  await seed(page, [note('1', 'Grocery list'), note('3', 'Call dentist', { reminder: 'Pick date & time', remindAt: now + 3 * DAY, deletedAtMs: now - DAY })]);
  await open(page);
  // Today: hero has no next reminder, stats count only the live note.
  await expect(page.getByText('Call dentist')).toHaveCount(0);
  await expect(page.getByText('active notes').locator('..').getByText('1', { exact: true })).toBeVisible();
  await expect(page.getByText('reminders', { exact: true }).locator('..').getByText('0', { exact: true })).toBeVisible();
  await tab(page, 'Reminders');
  await expect(page.getByText('Call dentist')).toHaveCount(0);
  await tab(page, 'Notes');
  await page.getByPlaceholder(/Search/).fill('dentist');
  await expect(page.getByText('Call dentist')).toHaveCount(0);
});

test('on a 320 wide screen a long title ellipsizes and both buttons stay on one line', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seed(page, [note('1', 'A very long note title that should never push the buttons off the edge', { deletedAtMs: now })]);
  await open(page);
  const sheet = await openTrash(page);
  for (const name of ['Restore', 'Delete forever']) {
    const box = await sheet.getByText(name, { exact: true }).boundingBox();
    expect(box.height).toBeLessThan(20); // one line
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
});
