const { test, expect } = require('@playwright/test');
const { PNG } = require('pngjs');
const { buildBackup, backupName } = require('../../src/lib/backup');
const { CURRENT_VERSION } = require('../../src/storage/migrate');

const T = { timeout: 60_000 };
const now = Date.now();
const note = (id, title, extra = {}) => ({ id, title, body: '', tagId: 'personal', updatedAtMs: now - Number(id) * 1000, pinned: false, archived: false, reminder: 'No reminder', items: [], photos: [], ...extra });
const png = () => { const img = new PNG({ width: 4, height: 4 }); img.data.fill(200); return PNG.sync.write(img).toString('base64'); };
const B64 = png();
const PHOTO = { id: 'p1', uri: `data:image/png;base64,${B64}`, width: 4, height: 4 };
const TAGS = [{ id: 'personal', name: 'Personal', color: 'softGreen' }, { id: 't2', name: 'Recipes', color: 'tagOrange' }];
const NOTES = [note('1', 'Live', { photos: [PHOTO] }), note('2', 'Trashed', { deletedAtMs: now - 1000 }), note('3', 'Secret', { locked: true, body: 'pin 1234' }), note('4', 'Archived', { archived: true })];

test('buildBackup: shape, every note as stored, photos as base64, a missing photo is null', async () => {
  const gone = { id: 'p2', uri: 'file:///gone.jpg', width: 1, height: 1 };
  const prefs = { notifications: true, theme: 'Dark', sort: 'Newest' };
  const at = new Date(2026, 0, 5, 23, 30);
  const backup = await buildBackup({ notes: [...NOTES, note('5', 'Lost photo', { photos: [gone] })], tags: TAGS, prefs }, p => p.id === 'p1' ? Promise.resolve(B64) : Promise.reject(new Error('missing')), at);
  expect(Object.keys(backup)).toEqual(['app', 'schemaVersion', 'exportedAt', 'notes', 'tags', 'prefs']);
  expect(backup).toMatchObject({ app: 'morrow', schemaVersion: CURRENT_VERSION, exportedAt: at.toISOString(), tags: TAGS, prefs });
  expect(backup.notes.map(n => n.title)).toEqual(['Live', 'Trashed', 'Secret', 'Archived', 'Lost photo']);
  expect(backup.notes[0].photos).toEqual([{ ...PHOTO, dataBase64: B64 }]);
  expect(backup.notes[1].deletedAtMs).toBe(now - 1000);
  expect(backup.notes[2]).toMatchObject({ locked: true, body: 'pin 1234' });
  expect(backup.notes[4].photos).toEqual([{ ...gone, dataBase64: null }]);
  expect(backupName(at)).toBe('morrow-backup-2026-01-05.json');
});

test('buildBackup: zero notes still holds tags and prefs', async () => {
  const backup = await buildBackup({ notes: [], tags: TAGS, prefs: { notifications: false, theme: 'System', sort: 'A–Z' } }, () => Promise.reject(new Error('unused')));
  expect(backup).toMatchObject({ notes: [], tags: TAGS, prefs: { theme: 'System' } });
});

const seed = (page, values) => page.addInitScript(e => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  Object.entries(e).forEach(([k, v]) => localStorage.setItem(k, v));
}, values);
const openSettings = async page => {
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await page.getByRole('tab', { name: 'Settings' }).click();
};

test('Export backup downloads every note, tag and photo', async ({ page }) => {
  await seed(page, { '@morrow/notes-v2': JSON.stringify(NOTES), '@morrow/tags': JSON.stringify(TAGS), '@morrow/schema': String(CURRENT_VERSION) });
  await openSettings(page);
  const row = page.getByTestId('export-backup');
  await expect(row).toContainText('Every note, tag and photo in one file · locked notes are readable in it');
  const download = page.waitForEvent('download');
  await row.click();
  const file = await download;
  const today = new Date();
  expect(file.suggestedFilename()).toBe(`morrow-backup-${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}.json`);
  const stream = await file.createReadStream();
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  const backup = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  expect(backup).toMatchObject({ app: 'morrow', schemaVersion: CURRENT_VERSION, tags: TAGS });
  expect(backup.notes.map(n => n.id).sort()).toEqual(['1', '2', '3', '4']);
  expect(backup.notes.find(n => n.id === '2').deletedAtMs).toBe(now - 1000);
  expect(backup.notes.find(n => n.id === '3')).toMatchObject({ locked: true, body: 'pin 1234' });
  expect(backup.notes.find(n => n.id === '1').photos[0].dataBase64).toBe(B64);
  // Back to idle: enabled with its normal subtitle.
  await expect(row).not.toHaveAttribute('aria-disabled', 'true');
  await expect(row).toContainText('locked notes are readable in it');
});

test('Export backup is disabled while storage is corrupt', async ({ page }) => {
  await seed(page, { '@morrow/notes-v2': '{not json' });
  await openSettings(page);
  const row = page.getByTestId('export-backup');
  await expect(row).toContainText('Reset storage first to export');
  await expect(row).toHaveAttribute('aria-disabled', 'true');
});
