const { test, expect } = require('@playwright/test');

// Web has no local notifications, so these specs stand in for expo-notifications with window.__morrowNotifications
// (src/lib/reminders.js picks it up). The OS side itself (firing, the tap) is checked on the simulator.
test.use({ timezoneId: 'UTC', locale: 'en-US' });
const NOW = Date.UTC(2026, 10, 28, 10, 0);
const T = { timeout: 60_000 };
const HOUR = 3600e3;
const editor = page => page.getByRole('dialog');
const tab = (page, name) => page.getByText(name, { exact: true }).last().click();
const note = (id, title, extra) => ({ id, title, body: '', tagId: 'personal', updatedAtMs: 10, pinned: false, archived: false, reminder: 'Pick date & time', remindAt: NOW + HOUR, items: [], ...extra });
const NOTES = [
  note('a', 'Call mum', { body: '**Ask** about the _trip_ plans\n\n- bring photos' }),
  note('b', 'Passed one', { remindAt: NOW - HOUR }),
  note('c', 'Stored away', { archived: true }),
  note('d', 'Legacy', { reminder: 'Tomorrow morning', remindAt: undefined }),
  note('e', 'Secret plan', { body: 'hidden text', locked: true, remindAt: NOW + 2 * HOUR }),
];
// Scheduled requests as { title, body, noteId, at }, sorted by note id.
const scheduled = page => page.evaluate(() => [...window.__morrowNotifications.scheduled.values()]
  .map(r => ({ title: r.content.title, body: r.content.body, noteId: r.content.data.noteId, at: new Date(r.trigger.date).getTime() }))
  .sort((x, y) => x.noteId.localeCompare(y.noteId)));
const ids = async page => (await scheduled(page)).map(r => r.noteId);
const calls = page => page.evaluate(() => window.__morrowNotifications.log);

const open = async (page, { status = 'granted', grant = 'granted', notes = NOTES, prefs, coldTap, stub = true } = {}) => {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(([n, p, status, grant, coldTap, stub]) => {
    if (n) { localStorage.setItem('@morrow/notes-v2', n); localStorage.setItem('@morrow/schema', '3'); }
    if (p) localStorage.setItem('@morrow/preferences-v2', p);
    if (!stub) return;
    const log = [], scheduled = new Map();
    let next = 0, listener = null;
    const fn = (name, impl) => (...args) => { log.push(name); return impl(...args); };
    window.__morrowNotifications = {
      log, scheduled,
      setNotificationHandler: fn('setNotificationHandler', () => {}),
      getPermissionsAsync: fn('getPermissionsAsync', async () => ({ status })),
      requestPermissionsAsync: fn('requestPermissionsAsync', async () => { if (status === 'undetermined') status = grant; return { status }; }),
      scheduleNotificationAsync: fn('scheduleNotificationAsync', async req => { const id = `n${++next}`; scheduled.set(id, req); return id; }),
      cancelScheduledNotificationAsync: fn('cancelScheduledNotificationAsync', async id => { scheduled.delete(id); }),
      cancelAllScheduledNotificationsAsync: fn('cancelAllScheduledNotificationsAsync', async () => scheduled.clear()),
      getLastNotificationResponseAsync: fn('getLastNotificationResponseAsync', async () => coldTap ? { notification: { request: { identifier: 'cold', content: { data: { noteId: coldTap } } } } } : null),
      addNotificationResponseReceivedListener: fn('addNotificationResponseReceivedListener', l => { listener = l; return { remove: () => { listener = null; } }; }),
      tap: (noteId, identifier = `tap${++next}`) => listener({ notification: { request: { identifier, content: { data: { noteId } } } } }),
    };
  }, [notes && JSON.stringify(notes), prefs && JSON.stringify(prefs), status, grant, coldTap, stub]);
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
};
const toggle = page => page.getByRole('switch');

test('launch with permission granted schedules every future, unarchived reminder; locked notes hide their content', async ({ page }) => {
  await open(page);
  await expect.poll(() => scheduled(page)).toEqual([
    { title: 'Call mum', body: 'Ask about the trip plans bring photos', noteId: 'a', at: NOW + HOUR },
    { title: 'Locked note', body: undefined, noteId: 'e', at: NOW + 2 * HOUR },
  ]);
  expect(await calls(page)).not.toContain('requestPermissionsAsync');
});

test('notifications off then on: every future reminder is scheduled again', async ({ page }) => {
  await open(page);
  await expect.poll(() => ids(page)).toEqual(['a', 'e']);
  await tab(page, 'Settings');
  await toggle(page).click();
  await expect.poll(() => ids(page)).toEqual([]);
  await toggle(page).click();
  await expect.poll(() => ids(page)).toEqual(['a', 'e']);
  // Each note holds the id of its live notification.
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('@morrow/notes-v2')));
  const live = await page.evaluate(() => [...window.__morrowNotifications.scheduled.keys()]);
  expect(stored.filter(n => n.notificationId).map(n => n.notificationId).sort()).toEqual(live.sort());
});

test('restore reschedules a future reminder; archive and delete cancel', async ({ page }) => {
  await open(page);
  await expect.poll(() => ids(page)).toEqual(['a', 'e']);
  await tab(page, 'Notes');
  await page.getByRole('button', { name: 'View archived notes' }).click();
  await page.getByText('Stored away').click();
  await editor(page).getByText('Restore', { exact: true }).click();
  await expect.poll(() => ids(page)).toEqual(['a', 'c', 'e']);

  await tab(page, 'Notes');
  await page.getByText('Stored away').click();
  await editor(page).getByText('Archive', { exact: true }).click();
  await expect.poll(() => ids(page)).toEqual(['a', 'e']);
  // Undo is a restore too.
  await page.getByText('Undo', { exact: true }).click();
  await expect.poll(() => ids(page)).toEqual(['a', 'c', 'e']);

  await page.evaluate(() => { window.confirm = () => true; });
  await page.getByText('Call mum').click();
  await editor(page).getByText('Delete', { exact: true }).click();
  await expect.poll(() => ids(page)).toEqual(['c', 'e']);
});

test('permission is asked on the first Save of a future reminder, not at launch', async ({ page }) => {
  await open(page, { status: 'undetermined', notes: [] });
  await expect.poll(() => calls(page)).toContain('getPermissionsAsync');
  expect(await calls(page)).not.toContain('requestPermissionsAsync');
  await tab(page, 'Notes');
  await page.getByRole('button', { name: 'Create a new note' }).first().click();
  await editor(page).getByPlaceholder('Title').fill('Water plants');
  await editor(page).getByText('Later today', { exact: true }).click();
  await editor(page).getByRole('button', { name: 'Save note' }).click();
  await expect(editor(page)).toHaveCount(0);
  await expect.poll(() => scheduled(page)).toEqual([expect.objectContaining({ title: 'Water plants', at: NOW + 3 * HOUR })]);
  expect(await calls(page)).toContain('requestPermissionsAsync');
});

test('turning the toggle on asks while permission is undetermined', async ({ page }) => {
  await open(page, { status: 'undetermined', prefs: { notifications: false, theme: 'System', sort: 'Newest' } });
  await tab(page, 'Settings');
  await toggle(page).click();
  await expect.poll(() => ids(page)).toEqual(['a', 'e']);
  expect(await calls(page)).toContain('requestPermissionsAsync');
});

test('denied: the editor and Settings show the hint and an Open settings link', async ({ page }) => {
  await open(page, { status: 'denied' });
  await tab(page, 'Notes');
  await page.getByText('Call mum').click();
  await expect(editor(page).getByText('Notifications are off for Morrow.')).toBeVisible();
  await expect(editor(page).getByRole('button', { name: 'Open settings' })).toBeVisible();
  await editor(page).getByText('No reminder', { exact: true }).click();
  await expect(editor(page).getByText('Notifications are off for Morrow.')).toHaveCount(0);
  await editor(page).getByRole('button', { name: 'Close editor' }).click();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(editor(page)).toHaveCount(0);

  await tab(page, 'Settings');
  await expect(page.getByText("Blocked in your phone's settings.")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open settings' })).toBeVisible();
  await toggle(page).click();
  await expect(page.getByText('Receive a gentle nudge for planned notes')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open settings' })).toHaveCount(0);
});

test('granted or undetermined: no hint', async ({ page }) => {
  await open(page, { status: 'undetermined' });
  await tab(page, 'Notes');
  await page.getByText('Call mum').click();
  await expect(editor(page).getByPlaceholder('Title')).toHaveValue('Call mum');
  await expect(editor(page).getByText('Notifications are off for Morrow.')).toHaveCount(0);
});

test('tapping a notification opens its note in view mode', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__morrowNotifications.tap('a'));
  await expect(editor(page).getByPlaceholder('Title')).toHaveValue('Call mum');
  await expect(editor(page).getByRole('button', { name: 'Edit note text' })).toBeVisible();
});

test('a tap while another note has unsaved changes asks first', async ({ page }) => {
  await open(page);
  await tab(page, 'Notes');
  await page.getByText('Passed one').click();
  await editor(page).getByPlaceholder('Title').fill('Passed one, edited');
  await page.evaluate(() => window.__morrowNotifications.tap('a'));
  await expect(page.getByText('Discard changes?')).toBeVisible();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(editor(page).getByPlaceholder('Title')).toHaveValue('Call mum');
});

test('a tap for a deleted note opens nothing', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__morrowNotifications.tap('gone'));
  await page.evaluate(() => window.__morrowNotifications.tap('a', 'second'));
  // Only the second tap opened anything.
  await expect(editor(page).getByPlaceholder('Title')).toHaveValue('Call mum');
});

test('cold start from a tap opens the note once', async ({ page }) => {
  await open(page, { coldTap: 'a' });
  await expect(editor(page).getByPlaceholder('Title')).toHaveValue('Call mum');
  await editor(page).getByRole('button', { name: 'Close editor' }).click();
  await expect(editor(page)).toHaveCount(0);
  // The same response delivered again by the listener is not handled twice.
  await page.evaluate(() => window.__morrowNotifications.tap('a', 'cold'));
  await page.waitForTimeout(500);
  await expect(editor(page)).toHaveCount(0);
});

test('web without a Notifications module: no hint, the toggle works, no errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await open(page, { stub: false });
  await tab(page, 'Settings');
  await expect(page.getByText('Receive a gentle nudge for planned notes')).toBeVisible();
  await toggle(page).click();
  await toggle(page).click();
  await expect(page.getByRole('button', { name: 'Open settings' })).toHaveCount(0);
  await tab(page, 'Notes');
  await page.getByText('Call mum').click();
  await expect(editor(page).getByText('Notifications are off for Morrow.')).toHaveCount(0);
  expect(errors).toEqual([]);
});
