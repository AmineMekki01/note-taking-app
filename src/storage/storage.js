import AsyncStorage from '@react-native-async-storage/async-storage';
import { SORT_NAMES } from '../lib/notes';
import { APPEARANCES } from '../theme';
import { CURRENT_VERSION, migrate } from './migrate';

const NOTES_KEY = '@morrow/notes-v2';
const PREFS_KEY = '@morrow/preferences-v2';
const SCHEMA_KEY = '@morrow/schema';
const TAGS_KEY = '@morrow/tags';

// notes / prefs / tags are null when the key is missing or unreadable; corrupt is true when any key is unreadable.
// A missing schema key means version 1; a version that isn't 1..CURRENT_VERSION (e.g. from a newer build) counts as corrupt notes.
// Rejects if AsyncStorage itself fails.
const loadAll = async () => {
  const [savedNotes, savedPrefs, savedSchema, savedTags] = await Promise.all([NOTES_KEY, PREFS_KEY, SCHEMA_KEY, TAGS_KEY].map(key => AsyncStorage.getItem(key)));
  let notes = null, prefs = null, tags = null, corrupt = false;
  const version = savedSchema === null ? 1 : Number(savedSchema);
  const knownVersion = Number.isInteger(version) && version >= 1 && version <= CURRENT_VERSION;
  if (!knownVersion) corrupt = true;
  else if (savedNotes !== null) {
    try {
      const loaded = JSON.parse(savedNotes);
      if (!Array.isArray(loaded)) throw new Error('notes not an array');
      notes = loaded;
    } catch (_) { corrupt = true; }
  }
  if (savedPrefs !== null) {
    try {
      const saved = JSON.parse(savedPrefs);
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('prefs not an object');
      prefs = { notifications: saved.notifications ?? true, theme: APPEARANCES.includes(saved.theme) ? saved.theme : 'System', sort: SORT_NAMES.includes(saved.sort) ? saved.sort : 'Newest' };
    } catch (_) { corrupt = true; }
  }
  if (savedTags !== null) {
    try {
      const saved = JSON.parse(savedTags);
      if (!Array.isArray(saved) || !saved.every(t => typeof t?.id === 'string' && typeof t.name === 'string' && typeof t.color === 'string')) throw new Error('tags not a tag list');
      tags = saved;
    } catch (_) { corrupt = true; }
  }
  return knownVersion ? { ...migrate({ notes, prefs, tags, version }), corrupt } : { notes, prefs, tags, corrupt };
};

// The schema version is written with the notes and tags it describes; saves only run when storage isn't corrupt.
// writeNotes rejects when storage is full; saveNotes ignores it.
const writeNotes = (notes, tags) => AsyncStorage.multiSet([[NOTES_KEY, JSON.stringify(notes)], [TAGS_KEY, JSON.stringify(tags)], [SCHEMA_KEY, String(CURRENT_VERSION)]]);
const saveNotes = (notes, tags) => writeNotes(notes, tags).catch(() => {});
const savePrefs = ({ notifications, theme, sort }) => AsyncStorage.setItem(PREFS_KEY, JSON.stringify({ notifications, theme, sort })).catch(() => {});

export { NOTES_KEY, PREFS_KEY, SCHEMA_KEY, TAGS_KEY, loadAll, saveNotes, writeNotes, savePrefs };
