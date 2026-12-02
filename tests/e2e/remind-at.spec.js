const { test, expect } = require('@playwright/test');

// Fixed clock and zone: 'now' is Sat 28 Nov 2026, 10:00 UTC. Times are matched in 12h or 24h form.
test.use({ timezoneId: 'UTC', locale: 'en-US' });
const NOW = Date.UTC(2026, 10, 28, 10, 0);
const T = { timeout: 60_000 };
const at = (h, m) => new RegExp(`(${h % 12 || 12}:${String(m).padStart(2, '0')}\\s?[AP]M|${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')})`);
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('@morrow/notes-v2')));
const editor = page => page.getByRole('dialog');
const input = page => page.getByLabel('Reminder date and time');
const tab = (page, name) => page.getByText(name, { exact: true }).last().click();
const hero = page => page.getByText(/^(NEXT REMINDER|A FRESH PAGE)$/).locator('xpath=../..');
const legacy = { id: 'old', title: 'Dentist', body: '', tag: 'Work', updatedAtMs: 1, pinned: false, archived: false, reminder: 'Tomorrow morning', items: [] };

const open = async (page, { notes, prefs } = {}) => {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(([n, p]) => {
    if (n) localStorage.setItem('@morrow/notes-v2', n);
    if (p) localStorage.setItem('@morrow/preferences-v2', p);
  }, [notes && JSON.stringify(notes), prefs && JSON.stringify(prefs)]);
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
};
const newNote = async (page, title) => {
  await hero(page).getByText('New note').click();
  await editor(page).getByPlaceholder('Title').fill(title);
};

test('pick tomorrow 14:30, save, reopen: the note shows that date and time', async ({ page }) => {
  await open(page);
  await newNote(page, 'Call the dentist');
  await editor(page).getByText('Pick date & time', { exact: true }).click();
  await expect(input(page)).toHaveValue('');
  await expect(input(page)).toHaveAttribute('min', '2026-11-28T10:00');
  await input(page).fill('2026-11-29T14:30');
  const chip = editor(page).getByText(/^Tomorrow, /);
  await expect(chip).toHaveText(at(14, 30));
  await editor(page).getByRole('button', { name: 'Save note' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await expect.poll(async () => (await stored(page)).find(n => n.title === 'Call the dentist')?.remindAt).toBe(Date.UTC(2026, 10, 29, 14, 30));
  await tab(page, 'Notes');
  await expect(page.getByText(/^◷ Tomorrow, /).first()).toHaveText(at(14, 30));
  await page.getByText('Call the dentist').click();
  await expect(input(page)).toHaveValue('2026-11-29T14:30');
  await expect(editor(page).getByText(/^Tomorrow, /)).toHaveText(at(14, 30));
});

test('a preset sets remindAt when picked and shows it in the meta line', async ({ page }) => {
  await open(page);
  await newNote(page, 'Preset');
  await editor(page).getByText('Tomorrow morning', { exact: true }).click();
  await expect(editor(page).getByText(/^Tomorrow, /)).toHaveText(at(9, 0));
  await expect(input(page)).toHaveCount(0);
  await editor(page).getByText('No reminder', { exact: true }).click();
  await expect(editor(page).getByText(/^Tomorrow, /)).toHaveCount(0);
  await editor(page).getByText('Next week', { exact: true }).click();
  await expect(editor(page).getByText(/^Sat 5 Dec, /)).toHaveText(at(9, 0));
  await editor(page).getByRole('button', { name: 'Save note' }).click();
  await expect.poll(async () => (await stored(page)).find(n => n.title === 'Preset')?.remindAt).toBe(Date.UTC(2026, 11, 5, 9, 0));
});

test('a past time shows an error and saves nothing; a valid time clears it', async ({ page }) => {
  await open(page);
  await expect.poll(() => stored(page)).toHaveLength(3);
  await newNote(page, 'Too late');
  await editor(page).getByText('Pick date & time', { exact: true }).click();
  await editor(page).getByRole('button', { name: 'Save note' }).click();
  await expect(editor(page).getByRole('alert')).toHaveText('Choose a date and time.');

  await input(page).fill('2026-11-28T09:00');
  await expect(editor(page).getByRole('alert')).toHaveText('Pick a time in the future.');
  await expect(editor(page).getByRole('alert')).toHaveAttribute('aria-live', 'polite');
  await editor(page).getByRole('button', { name: 'Save note' }).click();
  await editor(page).getByText('Save & add another').click();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page).getByRole('alert')).toHaveText('Pick a time in the future.');
  expect((await stored(page)).map(n => n.title)).not.toContain('Too late');

  await input(page).fill('2026-11-28T11:00');
  await expect(editor(page).getByRole('alert')).toHaveCount(0);
  await editor(page).getByRole('button', { name: 'Save note' }).click();
  await expect.poll(async () => (await stored(page)).find(n => n.title === 'Too late')?.remindAt).toBe(Date.UTC(2026, 10, 28, 11, 0));
});

test('a legacy label-only note keeps its label until edited, then saves remindAt', async ({ page }) => {
  await open(page, { notes: [legacy] });
  await expect(hero(page)).toContainText('Tomorrow morning · Work');
  await tab(page, 'Notes');
  await expect(page.getByText('◷ Tomorrow morning', { exact: true })).toBeVisible();
  await tab(page, 'Reminders');
  await expect(page.getByText('◷ Tomorrow morning', { exact: true })).toBeVisible();

  await page.getByText('Dentist').click();
  await expect(editor(page).getByText(/^Tomorrow, /)).toHaveText(at(9, 0));
  await editor(page).getByRole('button', { name: 'Close editor' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0); // opening alone is not an edit
  const { tag, ...migrated } = legacy; // the v3 migration turns the tag name into tagId, v4 adds photos
  expect(await stored(page)).toEqual([{ ...migrated, tagId: 'work', photos: [] }]);

  await page.getByText('Dentist').click();
  await editor(page).getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(async () => (await stored(page))[0].remindAt).toBe(Date.UTC(2026, 10, 29, 9, 0));
  await expect(page.getByText(/^◷ Tomorrow, /)).toHaveText(at(9, 0));
});

test('with notifications off the time is still saved and shown, nothing scheduled', async ({ page }) => {
  await open(page, { notes: [], prefs: { notifications: false, theme: 'Light', sort: 'Newest' } });
  await newNote(page, 'Quiet');
  await editor(page).getByText('Pick date & time', { exact: true }).click();
  await input(page).fill('2026-12-01T14:30');
  await expect(editor(page).getByText(/^Tue 1 Dec, /)).toHaveText(at(14, 30));
  await editor(page).getByRole('button', { name: 'Save note' }).click();
  await expect.poll(async () => (await stored(page))[0]?.remindAt).toBe(Date.UTC(2026, 11, 1, 14, 30));
  expect((await stored(page))[0].notificationId).toBeUndefined();
  await expect(hero(page)).toContainText(/Tue 1 Dec, .* · Personal/);
});

test('hero puts the earliest remindAt first; Done clears remindAt', async ({ page }) => {
  const soon = { ...legacy, id: 'soon', title: 'Soon', reminder: 'Pick date & time', remindAt: Date.UTC(2026, 10, 28, 11, 0), updatedAtMs: 0 };
  await open(page, { notes: [{ ...legacy, reminder: 'Later today' }, soon] });
  await expect(hero(page)).toContainText('Soon');
  await expect(hero(page)).toContainText(/Today, .* · Work/);
  await tab(page, 'Reminders');
  // Reminders tab is in time order: Soon (11:00) comes before Later today (13:00).
  await page.getByRole('button', { name: 'Mark reminder done' }).first().click();
  await expect.poll(async () => (await stored(page)).find(n => n.id === 'soon')).toMatchObject({ reminder: 'No reminder', remindAt: null });
});
