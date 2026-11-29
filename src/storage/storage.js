import AsyncStorage from '@react-native-async-storage/async-storage';
import { SORT_NAMES } from '../lib/notes';
import { APPEARANCES } from '../theme';
import { CURRENT_VERSION, migrate } from './migrate';

const NOTES_KEY = '@morrow/notes-v2';
const PREFS_KEY = '@morrow/preferences-v2';
const SCHEMA_KEY = '@morrow/schema';

// notes / prefs are null when the key is missing or unreadable; corrupt is true when any key is unreadable.
// A missing schema key means version 1; a version that isn't 1..CURRENT_VERSION (e.g. from a newer build) counts as corrupt notes.
// Rejects if AsyncStorage itself fails.
const loadAll = async () => {
  const [savedNotes, savedPrefs, savedSchema] = await Promise.all([AsyncStorage.getItem(NOTES_KEY), AsyncStorage.getItem(PREFS_KEY), AsyncStorage.getItem(SCHEMA_KEY)]);
  let notes = null, prefs = null, corrupt = false;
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
  return knownVersion ? { ...migrate({ notes, prefs, version }), corrupt } : { notes, prefs, corrupt };
};

// The schema version is written with the notes it describes; saves only run when storage isn't corrupt.
const saveNotes = notes => AsyncStorage.multiSet([[NOTES_KEY, JSON.stringify(notes)], [SCHEMA_KEY, String(CURRENT_VERSION)]]).catch(() => {});
const savePrefs = ({ notifications, theme, sort }) => AsyncStorage.setItem(PREFS_KEY, JSON.stringify({ notifications, theme, sort })).catch(() => {});

export { NOTES_KEY, PREFS_KEY, SCHEMA_KEY, loadAll, saveNotes, savePrefs };
