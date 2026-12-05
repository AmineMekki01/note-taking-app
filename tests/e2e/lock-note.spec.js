const { test, expect } = require('@playwright/test');

// Web unlock is window.confirm('Unlock this note?') (src/lib/auth.web.js); specs answer it with a stub.
const T = { timeout: 60_000 };
const now = Date.now();
const note = (id, title, extra = {}) => ({ id, title, body: '', tagId: 'personal', updatedAtMs: now - Number(id) * 1000, pinned: false, archived: false, reminder: 'No reminder', items: [], photos: [], ...extra });
const NOTES = [
  note('1', 'Door codes', { body: 'Gate is 4821', items: [{ id: 'i1', text: 'Change the alarm', done: false }] }),
  note('2', 'Diary', { body: 'Felt **great** today', locked: true }),
  note('3', 'Index', { body: 'See [[Diary]]' }),
];
const seed = (page, notes = NOTES, notifications = false) => page.addInitScript(([n, notifications]) => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  localStorage.setItem('@morrow/notes-v2', n);
  localStorage.setItem('@morrow/schema', '4');
  localStorage.setItem('@morrow/preferences-v2', JSON.stringify({ notifications, theme: 'Light', sort: 'Newest' }));
}, [JSON.stringify(notes), notifications]);
const open = async page => { await page.goto('/'); await expect(page.getByTestId('quick-add')).toBeVisible(T); };
// Answers every confirm with `answer` and records what it asked.
const answer = (page, a) => page.evaluate(a => { window.__asked = window.__asked ?? []; window.confirm = m => { window.__asked.push(m); return a; }; }, a);
const asked = page => page.evaluate(() => window.__asked ?? []);
const card = (page, title) => page.getByText(title, { exact: true }).locator('xpath=ancestor::*[.//*[@aria-label="Pin note" or @aria-label="Unpin note"]][1]');
const editor = page => page.getByRole('dialog');
const close = async page => { await editor(page).getByRole('button', { name: 'Close editor' }).click(); await expect(editor(page)).toHaveCount(0); };
const search = (page, q) => page.getByPlaceholder('Search all your thoughts').fill(q);

test('Lock from the editor: saved at once, card hides the content, search matches the title only', async ({ page }) => {
  await seed(page);
  await open(page);
  await page.getByText('Door codes', { exact: true }).click();
  const dialog = editor(page);
  await expect(dialog.getByText("Hides this note behind Face ID or your passcode. It isn't encrypted.")).toBeVisible();
  await dialog.getByRole('button', { name: 'Lock note' }).click();
  await expect(dialog.getByTestId('copy-toast')).toHaveText('Locked');
  await expect(dialog.getByText("Locked. Hidden behind Face ID or your passcode. It isn't encrypted.")).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Unlock note' })).toBeVisible();
  // Saved without Save, and the draft isn't dirty: ✕ closes with no discard prompt.
  await expect.poll(async () => JSON.parse(await page.evaluate(() => localStorage.getItem('@morrow/notes-v2'))).find(n => n.id === '1').locked).toBe(true);
  await close(page);

  const locked = card(page, 'Door codes');
  await expect(locked.getByTestId('card-locked')).toContainText('Locked'); // plus the icon glyph
  await expect(locked).not.toContainText('Gate is 4821');
  await expect(locked).not.toContainText('Change the alarm');
  await expect(locked).not.toContainText('words');
  await expect(locked.locator('xpath=..')).toHaveAttribute('aria-label', 'Door codes, locked');

  await search(page, 'Gate');
  await expect(page.getByText('Door codes', { exact: true })).toHaveCount(0);
  await search(page, 'alarm');
  await expect(page.getByText('Door codes', { exact: true })).toHaveCount(0);
  await search(page, 'codes');
  await expect(card(page, 'Door codes').getByTestId('card-locked')).toBeVisible();
});

test('Opening a locked note asks: Cancel keeps it closed, OK opens it, and every open asks again', async ({ page }) => {
  await seed(page);
  await open(page);
  await answer(page, false);
  await page.getByText('Diary', { exact: true }).click();
  await expect.poll(() => asked(page)).toEqual(['Unlock this note?']);
  await expect(editor(page)).toHaveCount(0);

  await answer(page, true);
  await page.getByText('Diary', { exact: true }).click();
  await expect(editor(page).getByText('great')).toBeVisible();
  await close(page);
  await page.getByText('Diary', { exact: true }).click();
  await expect(editor(page)).toBeVisible();
  expect(await asked(page)).toEqual(['Unlock this note?', 'Unlock this note?', 'Unlock this note?']);

  // Unlock: back to a normal card, opened without asking.
  await editor(page).getByRole('button', { name: 'Unlock note' }).click();
  await expect(editor(page).getByTestId('copy-toast')).toHaveText('Unlocked');
  await close(page);
  await expect(card(page, 'Diary')).toContainText('Felt great today');
  await page.getByText('Diary', { exact: true }).click();
  await expect(editor(page)).toBeVisible();
  expect(await asked(page)).toHaveLength(3);
});

test('A [[link]] to a locked note asks too; going to the background closes it', async ({ page }) => {
  await seed(page);
  await open(page);
  await answer(page, false);
  await page.getByText('Index', { exact: true }).click();
  await editor(page).getByText('Diary', { exact: true }).click();
  await expect.poll(() => asked(page)).toEqual(['Unlock this note?']);
  await expect(editor(page).getByText('See')).toBeVisible(); // still on Index

  await answer(page, true);
  await editor(page).getByText('Diary', { exact: true }).click();
  await expect(editor(page).getByText('great')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(editor(page)).toHaveCount(0);
});

test('Duplicate of a locked note is locked too', async ({ page }) => {
  await seed(page);
  await open(page);
  await answer(page, true);
  await page.getByText('Diary', { exact: true }).click();
  await editor(page).getByText('Duplicate', { exact: true }).click();
  await expect(editor(page)).toHaveCount(0);
  await expect(card(page, 'Diary (copy)').getByTestId('card-locked')).toBeVisible();
});

test('A reminder on a locked note notifies "Locked note"; Lock and Unlock reschedule it', async ({ page }) => {
  await seed(page, [note('1', 'Door codes', { body: 'Gate is 4821', reminder: 'Pick date & time', remindAt: now + 864e5 })], true);
  await page.addInitScript(() => {
    const scheduled = new Map();
    let next = 0;
    window.__morrowNotifications = {
      scheduled,
      setNotificationHandler: () => {},
      getPermissionsAsync: async () => ({ status: 'granted' }),
      requestPermissionsAsync: async () => ({ status: 'granted' }),
      scheduleNotificationAsync: async req => { const id = `n${++next}`; scheduled.set(id, req.content); return id; },
      cancelScheduledNotificationAsync: async id => { scheduled.delete(id); },
      cancelAllScheduledNotificationsAsync: async () => scheduled.clear(),
      getLastNotificationResponseAsync: async () => null,
      addNotificationResponseReceivedListener: () => ({ remove: () => {} }),
    };
  });
  const contents = () => page.evaluate(() => [...window.__morrowNotifications.scheduled.values()].map(c => [c.title, c.body]));
  await open(page);
  await expect.poll(contents).toEqual([['Door codes', 'Gate is 4821']]);
  await page.getByText('Door codes', { exact: true }).last().click(); // the first is the Today hero;
  await editor(page).getByRole('button', { name: 'Lock note' }).click();
  await expect.poll(contents).toEqual([['Locked note', undefined]]);
  await editor(page).getByRole('button', { name: 'Unlock note' }).click();
  await expect.poll(contents).toEqual([['Door codes', 'Gate is 4821']]);
  // Saving after Lock keeps the locked text: the editor opened before the lock.
  await editor(page).getByRole('button', { name: 'Lock note' }).click();
  await editor(page).getByRole('button', { name: 'Save changes' }).click();
  await expect(editor(page)).toHaveCount(0);
  await expect.poll(contents).toEqual([['Locked note', undefined]]);
});

test('Dirty draft → link to a locked note → Discard → Cancel unlock: back on the note as opened, no prompt left', async ({ page }) => {
  await seed(page);
  await open(page);
  await answer(page, false);
  await page.getByText('Index', { exact: true }).click();
  const dialog = editor(page);
  await dialog.getByPlaceholder('Title').fill('Index edited');
  await dialog.getByText('Diary', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Discard' }).click();
  await expect.poll(() => asked(page)).toEqual(['Unlock this note?']);
  await expect(dialog.getByText('Discard changes?')).toHaveCount(0);
  await expect(dialog.getByPlaceholder('Title')).toHaveValue('Index');
  // Nothing dirty now: ✕ closes without asking.
  await close(page);
});

test('320px: the actions row wraps with a gap instead of running the labels together', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seed(page);
  await open(page);
  await answer(page, true);
  await page.getByText('Notes', { exact: true }).last().click();
  await page.getByText('Diary', { exact: true }).click();
  const boxes = [];
  for (const name of ['Duplicate', 'Copy', 'Share', 'Unlock', 'Archive', 'Delete']) boxes.push(await editor(page).getByText(name, { exact: true }).boundingBox());
  for (let i = 1; i < boxes.length; i++) {
    const [a, b] = [boxes[i - 1], boxes[i]];
    if (Math.abs(a.y - b.y) < 1) expect(b.x - (a.x + a.width)).toBeGreaterThanOrEqual(6); // same row: a real gap
    else expect(b.y).toBeGreaterThan(a.y); // wrapped to the next row
  }
});
