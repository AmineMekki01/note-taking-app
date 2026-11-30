import { useEffect, useState } from 'react';
import * as Notifications from 'expo-notifications';
import { BUILT_IN_TAGS, STARTER, timestampNow, newId, buildNote } from '../lib/notes';
import { cancelReminder, scheduleReminder } from '../lib/reminders';
import { loadAll, saveNotes, savePrefs } from '../storage/storage';

// Notes state and persistence. Takes usePrefs() so one load fills both and one corrupt flag stops both saves.
export function useNotes(prefs) {
  const [notes, setNotes] = useState(STARTER);
  const [tags, setTags] = useState(BUILT_IN_TAGS);
  const [hydrated, setHydrated] = useState(false);
  const [storageCorrupt, setStorageCorrupt] = useState(false);
  const { notifications, theme, sort } = prefs;

  useEffect(() => {
    let mounted = true;
    loadAll().then(({ notes: saved, prefs: savedPrefs, tags: savedTags, corrupt }) => {
      if (!mounted) return;
      if (saved) setNotes(saved);
      if (savedTags) setTags(savedTags);
      prefs.load(savedPrefs);
      setStorageCorrupt(corrupt);
      setHydrated(true);
    }).catch(() => { if (mounted) { prefs.load(null); setHydrated(true); } });
    return () => { mounted = false; };
  }, []);

  useEffect(() => { if (hydrated && !storageCorrupt) saveNotes(notes, tags); }, [notes, tags, hydrated, storageCorrupt]);
  useEffect(() => { if (hydrated && !storageCorrupt) savePrefs({ notifications, theme, sort }); }, [notifications, theme, sort, hydrated, storageCorrupt]);

  // Callers validate the draft and close the editor; base is the note being edited, or null for a new one.
  const save = async (draft, base) => {
    const note = buildNote(draft, base);
    const notificationId = await scheduleReminder({ ...note, notificationId: base?.notificationId }, notifications);
    setNotes(current => base
      ? current.map(n => n.id === note.id ? { ...n, ...note, notificationId, updatedAtMs: timestampNow(n.updatedAtMs) } : n)
      : [{ ...note, notificationId }, ...current]);
  };
  // Returns false when there is nothing to add.
  const quickAdd = (text, tagId) => {
    const title = text.trim();
    if (!title) return false;
    setNotes(current => [buildNote({ title, body: '', tagId, reminder: 'No reminder', remindAt: null }), ...current]);
    return true;
  };
  const togglePin = id => setNotes(current => current.map(note => note.id === id ? { ...note, pinned: !note.pinned } : note));
  // Like togglePin, leaves updatedAtMs alone so the list does not reorder under the finger.
  const toggleItem = (noteId, itemId) => setNotes(current => current.map(note => note.id === noteId ? { ...note, items: note.items.map(item => item.id === itemId ? { ...item, done: !item.done } : item) } : note));
  const markDone = note => { cancelReminder(note.notificationId); setNotes(current => current.map(n => n.id === note.id ? { ...n, reminder: 'No reminder', remindAt: null, notificationId: undefined } : n)); };
  const duplicate = note => { const copy = { ...note, id: newId(), notificationId: undefined, title: `${note.title} (copy)`, pinned: false, archived: false, updatedAtMs: timestampNow(note.updatedAtMs) }; setNotes(current => [copy, ...current]); };
  const archive = id => { cancelReminder(notes.find(n => n.id === id)?.notificationId); setNotes(current => current.map(note => note.id === id ? { ...note, archived: true, notificationId: undefined, updatedAtMs: timestampNow(note.updatedAtMs) } : note)); };
  // Restoring (including Undo) does not reschedule the reminder notification that archive() cancelled.
  const restore = id => setNotes(current => current.map(note => note.id === id ? { ...note, archived: false, updatedAtMs: timestampNow(note.updatedAtMs) } : note));
  const remove = id => { cancelReminder(notes.find(n => n.id === id)?.notificationId); setNotes(current => current.filter(note => note.id !== id)); };
  const reset = () => { Notifications.cancelAllScheduledNotificationsAsync().catch(() => {}); setNotes(STARTER); setTags(BUILT_IN_TAGS); };
  // Also resets prefs and resumes saving; the batched state update writes starter notes and default prefs together.
  const resetCorrupt = () => { reset(); prefs.resetPrefs(); setStorageCorrupt(false); };

  return { notes, tags, storageCorrupt, save, quickAdd, togglePin, toggleItem, markDone, duplicate, archive, restore, remove, reset, resetCorrupt };
}
