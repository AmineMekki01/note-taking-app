import AsyncStorage from '@react-native-async-storage/async-storage';
import { SORT_NAMES, cleanItems } from '../lib/notes';

const NOTES_KEY = '@morrow/notes-v2';
const PREFS_KEY = '@morrow/preferences-v2';

// notes / prefs are null when the key is missing or unreadable; corrupt is true when either key is unreadable.
// Rejects if AsyncStorage itself fails.
const loadAll = async () => {
  const [savedNotes, savedPrefs] = await Promise.all([AsyncStorage.getItem(NOTES_KEY), AsyncStorage.getItem(PREFS_KEY)]);
  let notes = null, prefs = null, corrupt = false;
  if (savedNotes !== null) {
    try {
      const loaded = JSON.parse(savedNotes);
      if (!Array.isArray(loaded)) throw new Error('notes not an array');
      notes = loaded.map((note, index) => ({ ...note, items: cleanItems(note.items), updatedAtMs: Number.isFinite(note.updatedAtMs) ? note.updatedAtMs : Date.now() - index }));
    } catch (_) { corrupt = true; }
  }
  if (savedPrefs !== null) {
    try {
      const saved = JSON.parse(savedPrefs);
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('prefs not an object');
      prefs = { notifications: saved.notifications ?? true, theme: saved.theme ?? 'Light', sort: SORT_NAMES.includes(saved.sort) ? saved.sort : 'Newest' };
    } catch (_) { corrupt = true; }
  }
  return { notes, prefs, corrupt };
};

const saveNotes = notes => AsyncStorage.setItem(NOTES_KEY, JSON.stringify(notes)).catch(() => {});
const savePrefs = ({ notifications, theme, sort }) => AsyncStorage.setItem(PREFS_KEY, JSON.stringify({ notifications, theme, sort })).catch(() => {});

export { NOTES_KEY, PREFS_KEY, loadAll, saveNotes, savePrefs };
