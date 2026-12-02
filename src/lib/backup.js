import { CURRENT_VERSION } from '../storage/migrate';

// Every note (trashed and locked ones too, as stored), tags and prefs. readPhoto(photo) resolves the photo's base64;
// a photo it can't read (file gone) gets dataBase64 null so one lost photo doesn't block the backup.
const buildBackup = async ({ notes, tags, prefs }, readPhoto, now = new Date()) => ({
  app: 'morrow',
  schemaVersion: CURRENT_VERSION,
  exportedAt: now.toISOString(),
  notes: await Promise.all(notes.map(async note => ({ ...note, photos: await Promise.all((note.photos ?? []).map(async p => ({ ...p, dataBase64: await readPhoto(p).catch(() => null) }))) }))),
  tags,
  prefs,
});

// The device's local date.
const backupName = now => `morrow-backup-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`;

export { buildBackup, backupName };
