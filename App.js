import React, { useEffect, useState } from 'react';
import { AppState, Pressable, SafeAreaView, Text, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { themeFor, ThemeContext } from './src/theme';
import { notify, confirm, shareFile, pickTextFile } from './src/lib/platform';
import { buildBackup, backupName, readBackup, mergeBackup, importSummary } from './src/lib/backup';
import { photoBase64 } from './src/lib/photos';
import { onReminderTap } from './src/lib/reminders';
import { authenticate } from './src/lib/auth';
import { useNotes } from './src/hooks/useNotes';
import { usePrefs } from './src/hooks/usePrefs';
import { AppErrorBoundary } from './src/components/AppErrorBoundary';
import { TabBar } from './src/components/TabBar';
import { Home } from './src/screens/Home';
import { Settings } from './src/screens/Settings';
import { Editor } from './src/screens/Editor';

export default function App() {
  return <AppErrorBoundary><NotesApp /></AppErrorBoundary>;
}

function NotesApp() {
  const prefs = usePrefs();
  const { notifications, setNotifications, theme, setTheme, sort, setSort } = prefs;
  const notesStore = useNotes(prefs);
  const { notes, tags, hydrated, storageCorrupt, permission, togglePin, toggleItem, markDone } = notesStore;
  const [tab, setTab] = useState('Today');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [pinnedFirst, setPinnedFirst] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [editor, setEditor] = useState({ open: false, note: null }); // title: prefill for a new note made from a [[link]]
  const [lastTag, setLastTag] = useState('personal'); // a tag id
  const [quick, setQuick] = useState('');
  const [undo, setUndo] = useState(null); // { id, kind: 'archive' | 'trash' }: a new object per archive or delete restarts the timer
  const [tapped, setTapped] = useState(null); // { id }: the note of a tapped notification, until notes hydrate
  const [openRequest, setOpenRequest] = useState(null); // { note }: open it from the editor, which asks about unsaved changes first
  const scheme = useColorScheme(); // live: re-renders when the OS appearance changes
  const current = themeFor(theme, scheme);
  const { colors: C, styles } = current;

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(timer);
  }, [undo]);
  useEffect(() => setUndo(null), [tab]);
  useEffect(() => onReminderTap(id => setTapped({ id })), []);
  useEffect(() => {
    if (!tapped || !hydrated) return;
    setTapped(null);
    const note = live.find(n => n.id === tapped.id);
    if (!note) return; // deleted: the app just opens where it was
    if (editor.open) setOpenRequest({ note }); else openNote(note);
  }, [tapped, hydrated]);

  // Trashed notes are invisible everywhere but the Trash sheet.
  const live = notes.filter(note => !note.deletedAtMs);
  const trashed = notes.filter(note => note.deletedAtMs);
  const active = live.filter(note => !note.archived);
  // A deleted tag can't stay the filter or the quick-add tag; an emptied Untagged goes back to All too.
  useEffect(() => {
    if (lastTag != null && !tags.some(t => t.id === lastTag)) setLastTag(null);
    if (filter !== 'All' && !(filter === 'Untagged' ? active.some(n => n.tagId == null) : tags.some(t => t.id === filter))) setFilter('All');
  }, [tags, notes]);
  // A locked note stays open only until its editor closes or the app goes to the background (unsaved edits are dropped).
  const editorLocked = editor.open && live.some(n => n.id === editor.note?.id && n.locked);
  useEffect(() => {
    if (!editorLocked) return;
    const sub = AppState.addEventListener('change', state => { if (state === 'background') closeEditor(); });
    return () => sub.remove();
  }, [editorLocked]);
  const archivedCount = live.length - active.length;
  // Only while the note is still archived / still in Trash.
  const undoShown = undo && notes.some(n => n.id === undo.id && (undo.kind === 'trash' ? n.deletedAtMs : n.archived && !n.deletedAtMs)) ? undo : null;
  const blocked = notifications && permission === 'denied'; // null on web, so never there

  const openNew = () => setEditor({ open: true, note: null });
  // Every way into a locked note (card, [[link]], Linked from, notification) asks first; a cancel leaves the user where they were.
  const openNote = async note => { if (!note.locked || await authenticate()) setEditor({ open: true, note }); };
  const closeEditor = () => setEditor({ open: false, note: null });
  const saveNote = async (draft, keepOpen) => {
    if (!draft.title.trim() && !draft.body.trim() && !draft.items.some(item => item.text.trim())) { notify('Add a thought', 'Write a title or a note before saving.'); return false; }
    const base = editor.note;
    if (!await notesStore.fits(draft, base)) return 'full'; // the editor keeps the draft and says so
    setLastTag(draft.tagId);
    if (!keepOpen) closeEditor();
    await notesStore.save(draft, base);
  };
  // Turning it on is a deliberate notifications action, so ask if permission is still undetermined.
  const toggleNotifications = on => { setNotifications(on); if (on) notesStore.askPermission(); };
  const quickAdd = text => { if (notesStore.quickAdd(text, lastTag)) setQuick(''); };
  const duplicate = async note => { if (!await notesStore.duplicate(note)) return 'full'; closeEditor(); };
  const archive = id => { notesStore.archive(id); setUndo({ id, kind: 'archive' }); closeEditor(); };
  const restore = id => { notesStore.restore(id); closeEditor(); };
  const remove = id => { notesStore.trash(id); setUndo({ id, kind: 'trash' }); closeEditor(); };
  const resetNotes = () => confirm('Reset sample notes?', 'This replaces every saved note on this device with the three sample notes.', 'Reset', () => { notesStore.reset(); setTab('Today'); setShowArchived(false); });
  const exportBackup = async () => {
    try {
      const now = new Date();
      await shareFile(backupName(now), JSON.stringify(await buildBackup({ notes, tags, prefs: { notifications, theme, sort } }, photoBase64, now)));
    } catch (_) { notify("Couldn't export backup", "Your notes weren't changed. Try again."); }
  };
  // onReading runs once a file is picked (busy until the result); a cancelled picker does nothing.
  const importBackup = async onReading => {
    const text = await pickTextFile().catch(() => ''); // an unreadable file reads as not a backup
    if (text == null) return;
    onReading();
    await new Promise(resolve => setTimeout(resolve, 0)); // let the busy row render before web's blocking alert/confirm
    let plan;
    try { plan = mergeBackup({ notes, tags }, readBackup(text)); }
    catch (e) { notify("This file isn't a Morrow backup", e?.newer ? 'It was made by a newer version of Morrow. Update the app, then try again.' : 'Nothing was changed.'); return; }
    if (!plan.changed.length) { notify('Already up to date', 'Every note in this backup is already here.'); return; }
    if (!await new Promise(resolve => confirm(importSummary(plan), 'Nothing will be deleted.', 'Import', () => resolve(true), 'default', () => resolve(false)))) return;
    try { await notesStore.importBackup(plan); } catch (_) { notify("Couldn't import backup", 'Your notes were not changed. Free up some space and try again.'); return; }
    notify('Backup imported', importSummary(plan, true));
  };
  const resetCorrupt = () => confirm('Reset saved data?', "This replaces your unreadable saved notes and settings with the three sample notes and default settings. This can't be undone.", 'Reset', () => { notesStore.resetCorrupt(); setTab('Today'); setShowArchived(false); });

  return <ThemeContext.Provider value={current}><SafeAreaView style={styles.safe}>
    <StatusBar style={current.scheme === 'dark' ? 'light' : 'dark'} />
    <View style={styles.app}>
      {storageCorrupt && <View accessibilityRole="alert" testID="storage-banner" style={styles.banner}>
        <Ionicons name="alert-circle-outline" size={22} color={C.red} />
        <View style={styles.bannerCopy}>
          <Text style={styles.settingTitle}>Saved data couldn't be read</Text>
          <Text style={styles.bannerText}>Your saved notes or settings are unreadable. We haven't touched them, but changes you make now won't be saved.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Reset saved data" testID="storage-reset" style={styles.bannerBtn} onPress={resetCorrupt}><Ionicons name="refresh-outline" size={16} color={C.red} /><Text style={styles.bannerBtnText}>Reset</Text></Pressable>
        </View>
      </View>}
      <Home settings={<Settings activeCount={active.length} notes={live} trashed={trashed} onRestoreTrash={notesStore.untrash} onPurge={notesStore.purge} tags={tags} onAddTag={notesStore.addTag} onUpdateTag={notesStore.updateTag} onDeleteTag={notesStore.deleteTag} notifications={notifications} setNotifications={toggleNotifications} blocked={blocked} theme={theme} setTheme={setTheme} archivedCount={archivedCount} onViewArchive={() => { setTab('Notes'); setShowArchived(true); }} onReset={resetNotes} onExport={exportBackup} onImport={importBackup} storageCorrupt={storageCorrupt} />}
        tab={tab} notes={live} tags={tags} active={active} archivedCount={archivedCount} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} sort={sort} setSort={setSort}
        pinnedFirst={pinnedFirst} setPinnedFirst={setPinnedFirst} showArchived={showArchived} setShowArchived={setShowArchived} quick={quick} setQuick={setQuick} quickAdd={quickAdd}
        undo={undoShown} onUndo={() => { if (undo.kind === 'trash') notesStore.untrash(undo.id); else restore(undo.id); setUndo(null); }} openNew={openNew} openNote={openNote} togglePin={togglePin} toggleItem={toggleItem} markDone={markDone} />
      <TabBar tab={tab} onChange={name => { setTab(name); setQuery(''); setShowArchived(false); }} />
      <Editor visible={editor.open} note={editor.note} openRequest={openRequest} blocked={blocked} newTitle={editor.title} notes={live} tags={tags} onAddTag={notesStore.addTag} onOpenNote={openNote} onCreateNote={title => setEditor({ open: true, note: null, title })} defaultTag={lastTag} onClose={closeEditor} onSave={saveNote} onDuplicate={duplicate} onArchive={archive} onLock={notesStore.setLocked} onRestore={restore} onDelete={remove} />
    </View>
  </SafeAreaView></ThemeContext.Provider>;
}
