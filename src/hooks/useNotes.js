import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { BUILT_IN_TAGS, STARTER, timestampNow, newId, buildNote, isExpired } from '../lib/notes';
import { cancelReminder, cancelAllReminders, scheduleReminder, permissionStatus, requestPermission } from '../lib/reminders';
import { loadAll, saveNotes, savePrefs, writeNotes } from '../storage/storage';
import { deletePhotos, copyPhotos, deleteAllPhotos, restorePhoto } from '../lib/photos';
import { nextColour } from '../lib/tags';

// Notes that are gone for good take their photo files with them.
const onPurge = notes => deletePhotos(notes.flatMap(n => n.photos ?? []));

// Notes state and persistence. Takes usePrefs() so one load fills both and one corrupt flag stops both saves.
export function useNotes(prefs) {
  const [notes, setNotes] = useState(STARTER);
  const [tags, setTags] = useState(BUILT_IN_TAGS);
  const [hydrated, setHydrated] = useState(false);
  const [storageCorrupt, setStorageCorrupt] = useState(false);
  const [permission, setPermission] = useState(null); // see permissionStatus()
  const { notifications, theme, sort } = prefs;
  const allowed = notifications && permission === 'granted';

  useEffect(() => {
    let mounted = true;
    loadAll().then(({ notes: saved, prefs: savedPrefs, tags: savedTags, corrupt }) => {
      if (!mounted) return;
      // Trash older than 30 days goes for good; the save effect writes the list without it.
      if (saved) { const now = Date.now(); onPurge(saved.filter(n => isExpired(n, now))); setNotes(saved.filter(n => !isExpired(n, now))); }
      if (savedTags) setTags(savedTags);
      prefs.load(savedPrefs);
      setStorageCorrupt(corrupt);
      setHydrated(true);
    }).catch(() => { if (mounted) { prefs.load(null); setHydrated(true); } });
    return () => { mounted = false; };
  }, []);

  // Checked at launch (never asked there) and on each return to the foreground, where the phone's settings may have changed it.
  useEffect(() => {
    const check = () => permissionStatus().then(setPermission);
    check();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => sub.remove();
  }, []);
  // Toggle off cancels every notification; becoming allowed (toggle on, permission granted, launch) schedules every future reminder again.
  useEffect(() => {
    if (!hydrated) return;
    if (!notifications) { cancelAllReminders(); return; }
    if (permission !== 'granted') return;
    const due = notes.filter(n => !n.archived && !n.deletedAtMs && n.remindAt > Date.now());
    Promise.all(due.map(n => scheduleReminder(n, true).then(id => [n.id, id]))).then(pairs => {
      const ids = new Map(pairs);
      if (ids.size) setNotes(current => current.map(n => ids.has(n.id) ? { ...n, notificationId: ids.get(n.id) } : n));
    });
  }, [hydrated, notifications, permission]);

  useEffect(() => { if (hydrated && !storageCorrupt) saveNotes(notes, tags); }, [notes, tags, hydrated, storageCorrupt]);
  useEffect(() => { if (hydrated && !storageCorrupt) savePrefs({ notifications, theme, sort }); }, [notifications, theme, sort, hydrated, storageCorrupt]);

  // Callers validate the draft and close the editor; base is the note being edited, or null for a new one.
  const save = async (draft, base) => {
    const note = buildNote(draft, base);
    // Photos removed in the editor lose their files only now; Discard keeps them.
    deletePhotos((base?.photos ?? []).filter(p => !note.photos.some(q => q.id === p.id)));
    // The first Save of a future reminder is where permission is asked.
    const status = notifications && note.remindAt > Date.now() ? await requestPermission() : permission;
    // The stored note brings archived, locked (it may have changed since the editor opened) and the old notificationId.
    const notificationId = await scheduleReminder({ ...base, ...notes.find(n => n.id === base?.id), ...note }, notifications && status === 'granted');
    setNotes(current => base
      ? current.map(n => n.id === note.id ? { ...n, ...note, notificationId, updatedAtMs: timestampNow(n.updatedAtMs) } : n)
      : [{ ...note, notificationId }, ...current]);
    // After setNotes, in the same batch: a new grant reschedules from notes that already hold this id.
    setPermission(status);
  };
  // Web: write the list a change would produce before making it, so a full localStorage (data URI photos) refuses it
  // instead of every later save failing silently. The save effect writes the final list right after. Native storage has no such cap here.
  const fitsList = async list => {
    if (Platform.OS !== 'web' || !hydrated || storageCorrupt) return true;
    try { await writeNotes(list, tags); return true; } catch (_) { return false; }
  };
  const fits = (draft, base) => { const note = buildNote(draft, base); return fitsList(base ? notes.map(n => n.id === note.id ? { ...n, ...note } : n) : [note, ...notes]); };
  const askPermission = () => requestPermission().then(setPermission);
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
  // The stored copy: Lock may have changed since the editor opened. A locked note's copy stays locked.
  const duplicate = async opened => { const note = notes.find(n => n.id === opened.id) ?? opened; const photos = await copyPhotos(note.photos); const copy = { ...note, photos, id: newId(), notificationId: undefined, title: `${note.title} (copy)`, pinned: false, archived: false, updatedAtMs: timestampNow(note.updatedAtMs) }; if (!await fitsList([copy, ...notes])) return false; setNotes(current => [copy, ...current]); return true; };
  const archive = id => { cancelReminder(notes.find(n => n.id === id)?.notificationId); setNotes(current => current.map(note => note.id === id ? { ...note, archived: true, notificationId: undefined, updatedAtMs: timestampNow(note.updatedAtMs) } : note)); };
  // Lock / Unlock: saved at once, and a scheduled notification is replaced so its text follows the lock.
  const setLocked = (id, locked) => {
    const note = notes.find(n => n.id === id);
    setNotes(current => current.map(n => n.id === id ? { ...n, locked, updatedAtMs: timestampNow(n.updatedAtMs) } : n));
    if (note && !note.deletedAtMs) scheduleReminder({ ...note, locked }, allowed).then(notificationId => setNotes(current => current.map(n => n.id === id ? { ...n, notificationId } : n)));
  };
  // Restoring (including Undo) reschedules the notification archive() cancelled, if it is still in the future.
  const restore = id => {
    const note = notes.find(n => n.id === id);
    setNotes(current => current.map(note => note.id === id ? { ...note, archived: false, updatedAtMs: timestampNow(note.updatedAtMs) } : note));
    if (note) scheduleReminder({ ...note, archived: false }, allowed).then(notificationId => { if (notificationId) setNotes(current => current.map(n => n.id === id ? { ...n, notificationId } : n)); });
  };
  // Delete moves to Trash; untrash (Restore, Undo) reschedules a future reminder unless the note is archived.
  const trash = id => { cancelReminder(notes.find(n => n.id === id)?.notificationId); setNotes(current => current.map(note => note.id === id ? { ...note, deletedAtMs: Date.now(), notificationId: undefined } : note)); };
  const untrash = id => {
    const note = notes.find(n => n.id === id);
    setNotes(current => current.map(n => n.id === id ? { ...n, deletedAtMs: undefined } : n));
    if (note) scheduleReminder({ ...note, deletedAtMs: undefined }, allowed).then(notificationId => { if (notificationId) setNotes(current => current.map(n => n.id === id ? { ...n, notificationId } : n)); });
  };
  // Delete forever and Empty Trash.
  const purge = ids => { onPurge(notes.filter(n => ids.includes(n.id))); setNotes(current => current.filter(n => !ids.includes(n.id))); };
  // Callers validate names with tagNameError; addTag returns the new tag so the editor can select it.
  const addTag = name => { const tag = { id: newId(), name: name.trim(), color: nextColour(tags) }; setTags(current => [...current, tag]); return tag; };
  const updateTag = (id, change) => setTags(current => current.map(t => t.id === id ? { ...t, ...change } : t));
  // Its notes (archived ones too) lose the tag but are kept.
  const deleteTag = id => { setTags(current => current.filter(t => t.id !== id)); setNotes(current => current.map(n => n.tagId === id ? { ...n, tagId: null } : n)); };
  // A mergeBackup() plan. All or nothing: photo files first, then one awaited write of the whole list; if anything fails
  // the new files go and the notes stay as they were (rejects). Then replaced copies lose their old files and notifications.
  const importBackup = async ({ changed, tags: merged }) => {
    const written = [];
    let list;
    try {
      const restored = new Map();
      for (const note of changed) {
        const photos = [];
        for (const p of note.photos) { const photo = await restorePhoto(p); written.push(photo); photos.push(photo); }
        restored.set(note.id, { ...note, photos });
      }
      list = [...[...restored.values()].filter(n => !notes.some(m => m.id === n.id)), ...notes.map(n => restored.get(n.id) ?? n)];
      await writeNotes(list, merged);
    } catch (e) { deletePhotos(written); throw e; }
    const replaced = notes.filter(n => changed.some(c => c.id === n.id));
    replaced.forEach(n => cancelReminder(n.notificationId));
    deletePhotos(replaced.flatMap(n => n.photos ?? []));
    setNotes(list);
    setTags(merged);
    // Only when already allowed: import never asks for permission. Trashed notes stay silent.
    changed.filter(n => !n.deletedAtMs).forEach(n => scheduleReminder(n, allowed).then(notificationId => { if (notificationId) setNotes(current => current.map(m => m.id === n.id ? { ...m, notificationId } : m)); }));
  };
  const reset = () => { cancelAllReminders(); deleteAllPhotos(); setNotes(STARTER); setTags(BUILT_IN_TAGS); };
  // Also resets prefs and resumes saving; the batched state update writes starter notes and default prefs together.
  const resetCorrupt = () => { reset(); prefs.resetPrefs(); setStorageCorrupt(false); };

  return { notes, tags, hydrated, storageCorrupt, permission, askPermission, save, fits, quickAdd, togglePin, toggleItem, markDone, duplicate, archive, setLocked, restore, trash, untrash, purge, importBackup, reset, resetCorrupt, addTag, updateTag, deleteTag };
}
