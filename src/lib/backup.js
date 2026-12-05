import { CURRENT_VERSION, migrate } from '../storage/migrate';
import { cleanItems, isExpired } from './notes';
import { TAG_COLOURS, plural } from './tags';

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

// Import trust boundary: the file's text → { notes, tags } cleaned like load (migrate, expired trash dropped), or throws.
// A throw with newer: true means a file from a newer build. Prefs are never read.
const readBackup = (text, now = Date.now()) => {
  const data = JSON.parse(text);
  if (data?.app !== 'morrow' || !Array.isArray(data.notes)) throw new Error('not a Morrow backup');
  const version = data.schemaVersion;
  if (Number.isInteger(version) && version > CURRENT_VERSION) throw Object.assign(new Error('newer schema'), { newer: true });
  if (!Number.isInteger(version) || version < 1) throw new Error('bad schema');
  const tags = (Array.isArray(data.tags) ? data.tags : []).filter(t => typeof t?.id === 'string' && typeof t.name === 'string' && t.name.trim() && typeof t.color === 'string');
  const notes = data.notes.filter(n => n && typeof n === 'object' && !Array.isArray(n) && typeof n.id === 'string');
  const migrated = migrate({ notes, prefs: null, tags, version });
  return {
    tags: migrated.tags,
    // A photo without its bytes (file was gone at export) is left out; the old device's notificationId means nothing here.
    notes: migrated.notes.filter(n => !isExpired(n, now)).map(({ notificationId, ...n }) => ({
      ...n,
      title: typeof n.title === 'string' ? n.title : '',
      body: typeof n.body === 'string' ? n.body : '',
      items: cleanItems(n.items),
      photos: n.photos.filter(p => typeof p.dataBase64 === 'string' && /^[A-Za-z0-9+/=\s]+$/.test(p.dataBase64) && Number.isFinite(p.width) && Number.isFinite(p.height)),
    })),
  };
};

// Merge by id, never removing: a new id is added, an existing one is replaced only when the backup's copy is newer.
// Tags match by id, then by name ignoring case; new ones keep their colour. changed holds the notes to write (photos still base64).
const mergeBackup = (local, backup) => {
  const tags = [...local.tags];
  const tagIds = new Map();
  backup.tags.forEach(t => {
    const mine = tags.find(l => l.id === t.id) ?? tags.find(l => l.name.trim().toLowerCase() === t.name.trim().toLowerCase());
    if (!mine) tags.push({ id: t.id, name: t.name.trim(), color: TAG_COLOURS.some(([key]) => key === t.color) ? t.color : 'softGreen' });
    tagIds.set(t.id, mine ? mine.id : t.id);
  });
  const tagIdOf = id => tagIds.get(id) ?? (tags.some(t => t.id === id) ? id : null);
  const mine = new Map(local.notes.map(n => [n.id, n]));
  const changed = new Map();
  backup.notes.forEach(n => {
    const current = changed.get(n.id) ?? mine.get(n.id);
    if (current && !(n.updatedAtMs > current.updatedAtMs)) return;
    changed.set(n.id, { ...n, tagId: tagIdOf(n.tagId) });
  });
  const added = [...changed.values()].filter(n => !mine.has(n.id));
  return { tags, changed: [...changed.values()], added: added.length, updated: changed.size - added.length };
};

// 'Add 12 notes and update 3?' / 'Add 1 note?' / 'Update 3 notes?'; past: 'Added 12 notes and updated 3.'
const importSummary = ({ added, updated }, past) => {
  const [add, update] = past ? ['Added', 'updated'] : ['Add', 'update'];
  const notes = n => plural(n, 'note', 'notes');
  const text = added && updated ? `${add} ${notes(added)} and ${update} ${updated}` : added ? `${add} ${notes(added)}` : `${update[0].toUpperCase()}${update.slice(1)} ${notes(updated)}`;
  return `${text}${past ? '.' : '?'}`;
};

export { buildBackup, backupName, readBackup, mergeBackup, importSummary };
