const { test, expect } = require('@playwright/test');
const { PNG } = require('pngjs');
const { readBackup, mergeBackup, importSummary } = require('../../src/lib/backup');
const { CURRENT_VERSION } = require('../../src/storage/migrate');

const T = { timeout: 60_000 };
const DAY = 864e5;
const now = Date.now();
const KEYS = ['@morrow/notes-v2', '@morrow/tags', '@morrow/schema', '@morrow/preferences-v2'];
const note = (id, title, extra = {}) => ({ id, title, body: '', tagId: 'personal', updatedAtMs: now - Number(id) * 1000, pinned: false, archived: false, reminder: 'No reminder', items: [], photos: [], ...extra });
const B64 = (() => { const img = new PNG({ width: 4, height: 4 }); img.data.fill(200); return PNG.sync.write(img).toString('base64'); })();
const PHOTO = { id: 'p1', uri: `data:image/png;base64,${B64}`, width: 4, height: 4 };
const TAGS = [{ id: 'personal', name: 'Personal', color: 'softGreen' }, { id: 't2', name: 'Recipes', color: 'tagOrange' }];
const NOTES = [
  note('1', 'Trip', { tagId: 't2', photos: [PHOTO], items: [{ id: 'i1', text: 'Book train', done: true }, { id: 'i2', text: 'Pack', done: false }] }),
  note('2', 'Secret', { locked: true, body: 'pin 1234' }),
  note('3', 'Stays'),
];
const backup = (notes, extra = {}) => ({ app: 'morrow', schemaVersion: CURRENT_VERSION, exportedAt: new Date(now).toISOString(), notes, tags: TAGS, prefs: { notifications: false, theme: 'Dark', sort: 'Oldest' }, ...extra });

test('readBackup rejects files that are not Morrow backups; newer schema is flagged', () => {
  expect(() => readBackup('{not json')).toThrow();
  expect(() => readBackup(JSON.stringify({ hello: 'world' }))).toThrow();
  expect(() => readBackup(JSON.stringify(backup({})))).toThrow();
  expect(() => readBackup(JSON.stringify(backup([], { schemaVersion: '4' })))).toThrow();
  expect(() => readBackup(JSON.stringify(backup([], { schemaVersion: 0 })))).toThrow();
  let error;
  try { readBackup(JSON.stringify(backup([], { schemaVersion: CURRENT_VERSION + 1 }))); } catch (e) { error = e; }
  expect(error.newer).toBe(true);
});

test('readBackup cleans notes: drops non-notes, expired trash, photos without bytes and the old notificationId', () => {
  const { notes } = readBackup(JSON.stringify(backup([
    null, 'x', { title: 'no id' },
    note('1', 'Keep', { notificationId: 'old', photos: [{ ...PHOTO, dataBase64: B64 }, { ...PHOTO, id: 'p2', dataBase64: null }] }),
    note('2', 'Old trash', { deletedAtMs: now - 31 * DAY }),
    note('3', 'Recent trash', { deletedAtMs: now - DAY }),
    { id: '4', updatedAtMs: now },
  ])));
  expect(notes.map(n => n.id)).toEqual(['1', '3', '4']);
  expect(notes[0].photos.map(p => p.id)).toEqual(['p1']);
  expect(notes[0]).not.toHaveProperty('notificationId');
  expect(notes[2]).toMatchObject({ title: '', body: '', items: [], photos: [] });
});

test('mergeBackup: new ids added, newer wins, same age is not an update, tags by id then name ignoring case', () => {
  const local = { notes: [note('1', 'Mine newer', { updatedAtMs: now }), note('2', 'Mine same'), note('3', 'Mine older', { updatedAtMs: now - 1e7 }), note('9', 'Only here')], tags: [{ id: 'personal', name: 'Personal', color: 'softGreen' }, { id: 'w', name: 'Work', color: 'tagWork' }] };
  const file = { notes: [note('1', 'Theirs old', { updatedAtMs: now - 1e7 }), note('2', 'Theirs same'), note('3', 'Theirs newer', { updatedAtMs: now, tagId: 'their-work' }), note('4', 'New', { tagId: 'their-ideas', deletedAtMs: now }), note('5', 'Dangling', { tagId: 'gone' })], tags: [{ id: 'their-work', name: ' work ', color: 'tagPurple' }, { id: 'their-ideas', name: 'Ideas', color: 'tagIdeas' }] };
  const plan = mergeBackup(local, file);
  expect(plan.changed.map(n => [n.id, n.title, n.tagId])).toEqual([['3', 'Theirs newer', 'w'], ['4', 'New', 'their-ideas'], ['5', 'Dangling', null]]);
  expect([plan.added, plan.updated]).toEqual([2, 1]);
  expect(plan.tags).toEqual([...local.tags, { id: 'their-ideas', name: 'Ideas', color: 'tagIdeas' }]);
});

test('importSummary counts both ways', () => {
  expect(importSummary({ added: 12, updated: 3 })).toBe('Add 12 notes and update 3?');
  expect(importSummary({ added: 1, updated: 0 })).toBe('Add 1 note?');
  expect(importSummary({ added: 0, updated: 3 })).toBe('Update 3 notes?');
  expect(importSummary({ added: 0, updated: 1 })).toBe('Update 1 note?');
  expect(importSummary({ added: 12, updated: 3 }, true)).toBe('Added 12 notes and updated 3.');
  expect(importSummary({ added: 1, updated: 0 }, true)).toBe('Added 1 note.');
  expect(importSummary({ added: 0, updated: 3 }, true)).toBe('Updated 3 notes.');
});

const seed = (page, notes = NOTES) => page.addInitScript(e => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  Object.entries(e).forEach(([k, v]) => localStorage.setItem(k, v));
}, { '@morrow/notes-v2': JSON.stringify(notes), '@morrow/tags': JSON.stringify(TAGS), '@morrow/schema': String(CURRENT_VERSION), '@morrow/preferences-v2': JSON.stringify({ notifications: true, theme: 'Light', sort: 'Newest' }) });
const storage = page => page.evaluate(keys => keys.map(k => localStorage.getItem(k)), KEYS);
const stored = async page => JSON.parse(await page.evaluate(() => localStorage.getItem('@morrow/notes-v2')));
const tab = (page, name) => page.getByRole('tab', { name }).click();
const open = async page => { await page.goto('/'); await expect(page.getByTestId('quick-add')).toBeVisible(T); };
// Records every alert/confirm (with the Import row's text at confirm time) and answers confirms with `answer`.
const dialogs = (page, answer) => page.evaluate(a => {
  window.__said = [];
  window.alert = m => { window.__said.push(m); };
  window.confirm = m => { window.__said.push(m); window.__rowAtConfirm = document.querySelector('[data-testid="import-backup"]')?.textContent; return a; };
}, answer);
const said = page => page.evaluate(() => window.__said);
const importFile = async (page, content) => {
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('import-backup').click();
  await (await chooser).setFiles({ name: 'morrow-backup.json', mimeType: 'application/json', buffer: Buffer.from(content) });
};
const deleteForever = async (page, title) => {
  await tab(page, 'Notes');
  await page.getByText(title, { exact: true }).click();
  await page.getByRole('dialog').getByText('Delete', { exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await tab(page, 'Settings');
  await page.getByRole('button', { name: /^Trash, / }).click();
  await page.getByRole('dialog').getByRole('button', { name: `Delete ${title} forever` }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
};

test('Export, Delete forever, Import: notes come back with photo, tag, checklist and lock; a second import adds nothing', async ({ page }) => {
  await seed(page);
  await open(page);
  await tab(page, 'Settings');
  const row = page.getByTestId('import-backup');
  await expect(row).toContainText('Add notes from a Morrow backup file · nothing is deleted');
  const download = page.waitForEvent('download');
  await page.getByTestId('export-backup').click();
  const chunks = [];
  for await (const c of await (await download).createReadStream()) chunks.push(c);
  const file = Buffer.concat(chunks).toString('utf8');

  await dialogs(page, true);
  await deleteForever(page, 'Trip');
  await deleteForever(page, 'Secret');
  await expect.poll(async () => (await stored(page)).map(n => n.id)).toEqual(['3']);

  await dialogs(page, true);
  await importFile(page, file);
  await expect.poll(() => said(page)).toEqual(['Add 2 notes?\n\nNothing will be deleted.', 'Backup imported\n\nAdded 2 notes.']);
  expect(await page.evaluate(() => window.__rowAtConfirm)).toContain('Reading backup…');
  await expect(row).toContainText('nothing is deleted');
  await expect(row).not.toHaveAttribute('aria-disabled', 'true');

  const notes = await stored(page);
  expect(notes.map(n => n.id).sort()).toEqual(['1', '2', '3']);
  const trip = notes.find(n => n.id === '1');
  expect(trip).toMatchObject({ tagId: 't2', items: NOTES[0].items });
  expect(trip.photos).toHaveLength(1);
  expect(trip.photos[0]).toMatchObject({ uri: PHOTO.uri, width: 4, height: 4 });
  expect(trip.photos[0]).not.toHaveProperty('dataBase64');
  expect(notes.find(n => n.id === '2')).toMatchObject({ locked: true, body: 'pin 1234' });
  // Prefs are not imported.
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('@morrow/preferences-v2'))).theme).toBe('Light');

  await tab(page, 'Notes');
  const card = page.getByText('Trip', { exact: true }).locator('xpath=ancestor::*[.//*[@aria-label="Pin note" or @aria-label="Unpin note"]][1]');
  await expect(card.getByRole('img', { name: '1 photo', exact: true })).toBeVisible();
  await expect(card.locator('xpath=..').getByText('Recipes', { exact: true })).toBeVisible();
  // The imported locked note is locked on its card straight away.
  const secret = page.getByText('Secret', { exact: true }).locator('xpath=ancestor::*[.//*[@aria-label="Pin note" or @aria-label="Unpin note"]][1]');
  await expect(secret.getByTestId('card-locked')).toBeVisible();
  await expect(secret).not.toContainText('pin 1234');

  // Same file again: nothing to change, no confirm, no duplicates.
  await tab(page, 'Settings');
  const before = await storage(page);
  await dialogs(page, true);
  await importFile(page, file);
  await expect.poll(() => said(page)).toEqual(['Already up to date\n\nEvery note in this backup is already here.']);
  expect(await storage(page)).toEqual(before);
});

for (const [name, content, message] of [
  ['invalid JSON', '{"app": "morrow", notes', 'Nothing was changed.'],
  ['non-Morrow JSON', JSON.stringify({ app: 'other', notes: [] }), 'Nothing was changed.'],
  ['newer schemaVersion', JSON.stringify(backup([note('7', 'From the future')], { schemaVersion: CURRENT_VERSION + 1 })), 'It was made by a newer version of Morrow. Update the app, then try again.'],
]) {
  test(`a bad file (${name}) shows an error and changes nothing`, async ({ page }) => {
    await seed(page);
    await open(page);
    await tab(page, 'Settings');
    const before = await storage(page);
    await dialogs(page, true);
    await importFile(page, content);
    await expect.poll(() => said(page)).toEqual([`This file isn't a Morrow backup\n\n${message}`]);
    expect(await storage(page)).toEqual(before);
    await expect(page.getByTestId('import-backup')).not.toHaveAttribute('aria-disabled', 'true');
  });
}

test('Cancel on the confirm changes nothing and says nothing', async ({ page }) => {
  await seed(page);
  await open(page);
  await tab(page, 'Settings');
  const before = await storage(page);
  await dialogs(page, false);
  await importFile(page, JSON.stringify(backup([note('8', 'New one'), { ...NOTES[2], title: 'Stays (edited)', updatedAtMs: now + 1000 }])));
  await expect.poll(() => said(page)).toEqual(['Add 1 note and update 1?\n\nNothing will be deleted.']);
  await expect(page.getByTestId('import-backup')).toContainText('nothing is deleted');
  expect(await said(page)).toHaveLength(1);
  expect(await storage(page)).toEqual(before);
});

test('Import backup is disabled while storage is corrupt', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('@morrow/notes-v2', '{not json'));
  await open(page);
  await tab(page, 'Settings');
  const row = page.getByTestId('import-backup');
  await expect(row).toContainText('Reset storage first to import');
  await expect(row).toHaveAttribute('aria-disabled', 'true');
});
