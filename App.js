import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import appJson from './app.json';
import { C, TAGS, REMINDERS } from './src/theme';
import { SORTS, countWords, noteText } from './src/lib/notes';
import { reminderDate } from './src/lib/reminders';
import { notify, confirm, writeClipboard } from './src/lib/platform';
import { styles } from './src/styles';
import { useNotes } from './src/hooks/useNotes';
import { usePrefs } from './src/hooks/usePrefs';
import { AppErrorBoundary } from './src/components/AppErrorBoundary';
import { Header } from './src/components/Header';
import { TodayHero } from './src/components/TodayHero';
import { Stat } from './src/components/Stat';
import { Search } from './src/components/Search';
import { NoteCard } from './src/components/NoteCard';
import { Checklist } from './src/components/Checklist';
import { Filters } from './src/components/Filters';
import { EmptyState } from './src/components/EmptyState';
import { TabBar } from './src/components/TabBar';
import { SettingRow } from './src/components/SettingRow';
import { DiscardPrompt } from './src/components/DiscardPrompt';

export default function App() {
  return <AppErrorBoundary><NotesApp /></AppErrorBoundary>;
}

function NotesApp() {
  const prefs = usePrefs();
  const { notifications, setNotifications, theme, setTheme, sort, setSort } = prefs;
  const notesStore = useNotes(prefs);
  const { notes, storageCorrupt, togglePin, toggleItem, markDone } = notesStore;
  const [tab, setTab] = useState('Today');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [pinnedFirst, setPinnedFirst] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [editor, setEditor] = useState({ open: false, note: null });
  const [lastTag, setLastTag] = useState('Personal');
  const [quick, setQuick] = useState('');
  const [undo, setUndo] = useState(null); // { id }: a new object per archive restarts the timer

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(timer);
  }, [undo]);
  useEffect(() => setUndo(null), [tab]);

  const active = notes.filter(note => !note.archived);
  const archivedCount = notes.length - active.length;
  const reminders = active.filter(note => note.reminder !== 'No reminder');
  const filteredNotes = useMemo(() => {
    const source = showArchived ? notes.filter(note => note.archived) : active;
    const sorted = source.filter(note => {
      const text = `${note.title} ${note.body} ${note.tag} ${(note.items ?? []).map(item => item.text).join(' ')}`.toLowerCase();
      return text.includes(query.toLowerCase()) && (filter === 'All' || note.tag === filter);
    }).sort(SORTS[sort]);
    return pinnedFirst ? [...sorted.filter(n => n.pinned), ...sorted.filter(n => !n.pinned)] : sorted;
  }, [notes, query, filter, sort, pinnedFirst, showArchived]);

  const openNew = () => setEditor({ open: true, note: null });
  const openNote = note => setEditor({ open: true, note });
  const closeEditor = () => setEditor({ open: false, note: null });
  const saveNote = async (draft, keepOpen) => {
    if (!draft.title.trim() && !draft.body.trim() && !draft.items.some(item => item.text.trim())) { notify('Add a thought', 'Write a title or a note before saving.'); return false; }
    const base = editor.note;
    setLastTag(draft.tag);
    if (!keepOpen) closeEditor();
    await notesStore.save(draft, base);
  };
  const quickAdd = text => { if (notesStore.quickAdd(text, lastTag)) setQuick(''); };
  const duplicate = note => { notesStore.duplicate(note); closeEditor(); };
  const archive = id => { notesStore.archive(id); setUndo({ id }); closeEditor(); };
  const restore = id => { notesStore.restore(id); closeEditor(); };
  const remove = id => confirm('Delete this note?', 'This action cannot be undone.', 'Delete', () => { notesStore.remove(id); closeEditor(); });
  const resetNotes = () => confirm('Reset sample notes?', 'This replaces every saved note on this device with the three sample notes.', 'Reset', () => { notesStore.reset(); setTab('Today'); setShowArchived(false); });
  const resetCorrupt = () => confirm('Reset saved data?', "This replaces your unreadable saved notes and settings with the three sample notes and default settings. This can't be undone.", 'Reset', () => { notesStore.resetCorrupt(); setTab('Today'); setShowArchived(false); });
  // Equal labels skip the date diff: reminderDate reads the clock, so it would differ by ms and break the tie-break.
  const nextReminder = [...reminders].sort((a, b) => (a.reminder === b.reminder ? 0 : reminderDate(a.reminder) - reminderDate(b.reminder)) || (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0))[0];

  return <SafeAreaView style={[styles.safe, theme === 'Warm' && styles.warm]}>
    <StatusBar style="dark" />
    <View style={[styles.app, theme === 'Warm' && styles.warmApp]}>
      {storageCorrupt && <View accessibilityRole="alert" testID="storage-banner" style={styles.banner}>
        <Ionicons name="alert-circle-outline" size={22} color={C.red} />
        <View style={styles.bannerCopy}>
          <Text style={styles.settingTitle}>Saved data couldn't be read</Text>
          <Text style={styles.bannerText}>Your saved notes or settings are unreadable. We haven't touched them, but changes you make now won't be saved.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Reset saved data" testID="storage-reset" style={styles.bannerBtn} onPress={resetCorrupt}><Ionicons name="refresh-outline" size={16} color={C.red} /><Text style={styles.bannerBtnText}>Reset</Text></Pressable>
        </View>
      </View>}
      {tab === 'Settings' ? <Settings activeCount={active.length} notifications={notifications} setNotifications={setNotifications} theme={theme} setTheme={setTheme} archivedCount={archivedCount} onViewArchive={() => { setTab('Notes'); setShowArchived(true); }} onReset={resetNotes} /> : <>
        <Header tab={tab} activeCount={active.length} />
        {tab === 'Today' && <TextInput value={quick} onChangeText={setQuick} onSubmitEditing={() => quickAdd(quick)} blurOnSubmit={false} returnKeyType="done" placeholder="Quick add a note..." placeholderTextColor={C.muted} style={styles.quickAdd} testID="quick-add" />}
        {tab === 'Today' && <TodayHero nextReminder={nextReminder} onNew={openNew} />}
        {tab === 'Today' && <View style={styles.stats}><Stat icon="document-text-outline" value={active.length} label="active notes" /><Stat icon="alarm-outline" value={reminders.length} label="reminders" /><Stat icon="star-outline" value={active.filter(n => n.pinned).length} label="starred" /></View>}
        <View style={styles.sectionRow}><View><Text style={styles.sectionTitle}>{showArchived ? 'Archive' : tab === 'Reminders' ? 'On your radar' : tab === 'Notes' ? 'Your library' : 'Recent thoughts'}</Text><Text style={styles.sectionCaption}>{showArchived ? 'Notes you put aside' : `${filteredNotes.length} ${filteredNotes.length === 1 ? 'note' : 'notes'} to explore`}</Text></View>{tab === 'Notes' && <Pressable accessibilityRole="button" accessibilityLabel={showArchived ? 'View active notes' : `View archived notes, ${archivedCount} archived`} testID="archive-toggle" onPress={() => setShowArchived(v => !v)}><Text style={styles.actionText}>{showArchived ? 'View active' : `Archive · ${archivedCount}`}</Text></Pressable>}</View>
        <Search value={query} onChange={setQuery} onClear={() => setQuery('')} />
        {tab === 'Notes' && !showArchived && <Filters filter={filter} setFilter={setFilter} sort={sort} setSort={setSort} pinnedFirst={pinnedFirst} setPinnedFirst={setPinnedFirst} pinnedCount={active.filter(n => n.pinned).length} counts={Object.fromEntries(['All', ...TAGS].map(tag => [tag, tag === 'All' ? active.length : active.filter(note => note.tag === tag).length]))} />}
        <FlatList data={tab === 'Reminders' && !showArchived ? filteredNotes.filter(note => note.reminder !== 'No reminder') : filteredNotes} keyExtractor={item => item.id} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false} ListEmptyComponent={<EmptyState archived={showArchived} reminders={tab === 'Reminders'} query={query} onClear={() => setQuery('')} onCreate={openNew} />} renderItem={({ item }) => <NoteCard item={item} onOpen={() => openNote(item)} onPin={() => togglePin(item.id)} onToggleItem={itemId => toggleItem(item.id, itemId)} onDone={tab === 'Reminders' ? () => markDone(item) : undefined} />} />
      </>}
      {tab !== 'Today' && <Pressable accessibilityRole="button" accessibilityLabel="Create a new note" style={styles.fab} onPress={openNew}><Ionicons name="add" size={28} color="#fff" /></Pressable>}
      {notes.some(note => note.id === undo?.id && note.archived) && <View testID="undo-toast" accessibilityLiveRegion="polite" aria-live="polite" style={[styles.toast, tab === 'Today' && styles.toastWide]}><Text style={styles.toastText}>Note archived</Text><Pressable accessibilityRole="button" accessibilityLabel="Undo archive" style={styles.toastBtn} onPress={() => { restore(undo.id); setUndo(null); }}><Text style={styles.toastBtnText}>Undo</Text></Pressable></View>}
      <TabBar tab={tab} onChange={name => { setTab(name); setQuery(''); setShowArchived(false); }} />
      <Editor visible={editor.open} note={editor.note} defaultTag={lastTag} onClose={closeEditor} onSave={saveNote} onDuplicate={duplicate} onArchive={archive} onRestore={restore} onDelete={remove} />
    </View>
  </SafeAreaView>;
}

function Settings({ activeCount, notifications, setNotifications, theme, setTheme, archivedCount, onViewArchive, onReset }) { return <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.settingsScroll}><Header tab="Settings" activeCount={activeCount} /><Text style={styles.settingsIntro}>A quieter home for your thoughts, shaped around how you like to work.</Text><Text style={styles.settingsLabel}>PREFERENCES</Text><View style={styles.settingsCard}><SettingRow icon="notifications-outline" title="Reminder notifications" subtitle="Receive a gentle nudge for planned notes" right={<Switch value={notifications} onValueChange={setNotifications} trackColor={{ false: '#D7DED8', true: '#A9CBB0' }} thumbColor={notifications ? C.green : '#fff'} />} /><SettingRow icon="sunny-outline" title="Warm canvas" subtitle="Use a softer paper-toned background" right={<Switch value={theme === 'Warm'} onValueChange={value => setTheme(value ? 'Warm' : 'Light')} trackColor={{ false: '#D7DED8', true: '#E5C78D' }} thumbColor={theme === 'Warm' ? '#A46A1C' : '#fff'} />} /></View><Text style={styles.settingsLabel}>YOUR NOTES</Text><Pressable style={styles.archiveCard} onPress={onViewArchive}><View style={styles.settingIcon}><Ionicons name="archive-outline" size={20} color={C.green} /></View><View style={styles.settingCopy}><Text style={styles.settingTitle}>Archive</Text><Text style={styles.settingSubtitle}>{archivedCount} {archivedCount === 1 ? 'note' : 'notes'} safely stored away</Text></View><Ionicons name="chevron-forward" size={18} color={C.muted} /></Pressable><Pressable style={styles.resetButton} onPress={onReset}><Ionicons name="refresh-outline" size={16} color={C.red} /><Text style={styles.resetText}>Reset sample notes</Text></Pressable><View style={styles.about}><Text style={styles.aboutEyebrow}>MORROW · 1.1</Text><Text style={styles.aboutTitle}>About this app</Text><Text style={styles.aboutCopy}>Your notes and preferences are stored locally on this device.</Text></View><Text style={styles.version}>{`Version ${appJson.expo.version}`}</Text><Text style={styles.version}>Made for quick notes</Text></ScrollView>; }
function Editor({ visible, note, defaultTag, onClose, onSave, onDuplicate, onArchive, onRestore, onDelete }) { const [title, setTitle] = useState(''); const [body, setBody] = useState(''); const [tag, setTag] = useState(defaultTag); const [reminder, setReminder] = useState('No reminder'); const [items, setItems] = useState([]); const [copyToast, setCopyToast] = useState(null); /* { text }: a new object per copy restarts the timer */ const [asking, setAsking] = useState(false); const initial = useRef(''); /* JSON of the draft as opened; same key order as draft */ const behindRef = useRef(null); const lastFocus = useRef(null); const reset = start => { initial.current = JSON.stringify(start); setTitle(start.title); setBody(start.body); setTag(start.tag); setReminder(start.reminder); setItems(start.items); }; useEffect(() => { setCopyToast(null); setAsking(false); lastFocus.current = null; if (visible) reset({ title: note?.title ?? '', body: note?.body ?? '', tag: note?.tag ?? defaultTag, reminder: note?.reminder ?? 'No reminder', items: note?.items ?? [] }); }, [visible, note]); /* RNW drops the inert prop, so set it on the node; it must be off before focus can go back */ useEffect(() => { if (Platform.OS === 'web' && behindRef.current) behindRef.current.inert = asking; if (!asking) { lastFocus.current?.focus(); lastFocus.current = null; } }, [asking]); useEffect(() => { if (!copyToast) return; const timer = setTimeout(() => setCopyToast(null), 2000); return () => clearTimeout(timer); }, [copyToast]); const bodyRef = useRef(null); const draft = { title, body, tag, reminder, items }; const saveAnother = async () => { if (await onSave(draft, true) === false) return; reset({ title: '', body: '', tag: draft.tag, reminder: 'No reminder', items: [] }); bodyRef.current?.focus(); }; const copy = async () => { const text = noteText(draft); let message = 'Nothing to copy'; if (text) { try { message = await writeClipboard(text) ? 'Copied' : "Couldn't copy"; } catch (_) { message = "Couldn't copy"; } } setCopyToast({ text: message }); }; /* ✕, Esc and Android back; while asking it means 'Keep editing' */ const requestClose = () => { if (asking) return setAsking(false); if (JSON.stringify(draft) === initial.current) return onClose(); if (Platform.OS === 'web') lastFocus.current = document.activeElement; else Keyboard.dismiss(); setAsking(true); }; return <Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modal}><View style={styles.sheet}><View ref={behindRef} style={styles.behind} accessibilityElementsHidden={asking} importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'}><Pressable accessible={false} tabIndex={Platform.OS === 'web' ? null : -1} onPress={Keyboard.dismiss}><View style={styles.handle} /><View style={styles.modalHead}><View><Text style={styles.modalKicker}>{note ? 'EDIT NOTE' : 'NEW NOTE'}</Text><Text style={styles.modalTitle}>{note ? 'Refine your thought' : 'Capture a thought'}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close editor" onPress={requestClose} style={styles.closeButton}><Ionicons name="close" size={20} color={C.ink} /></Pressable></View></Pressable>{copyToast && <View testID="copy-toast" accessibilityLiveRegion="polite" aria-live="polite" style={[styles.toast, styles.copyToast]}><Text style={styles.toastText}>{copyToast.text}</Text></View>}<ScrollView style={styles.editorScroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"><TextInput value={title} onChangeText={setTitle} placeholder="Title" placeholderTextColor={C.muted} style={styles.titleInput} /><TextInput ref={bodyRef} autoFocus={!note} value={body} onChangeText={setBody} placeholder="Write freely..." placeholderTextColor={C.muted} multiline textAlignVertical="top" style={styles.bodyInput} /><View style={styles.editorMeta}><Ionicons name="text-outline" size={13} color={C.muted} /><Text style={styles.editorMetaText}>{countWords(body)}</Text></View><Text style={styles.inputLabel}>CHECKLIST</Text><Checklist items={items} onChange={setItems} /><Text style={styles.inputLabel}>COLLECTION</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{TAGS.map(option => <Pressable key={option} onPress={() => setTag(option)} style={[styles.chip, tag === option && styles.chipSelected]}><Text style={[styles.chipText, tag === option && styles.chipTextSelected]}>{option}</Text></Pressable>)}</ScrollView><Text style={styles.inputLabel}>REMIND ME</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{REMINDERS.map(option => <Pressable key={option} onPress={() => setReminder(option)} style={[styles.chip, reminder === option && styles.chipSelected]}><Text style={[styles.chipText, reminder === option && styles.chipTextSelected]}>{option}</Text></Pressable>)}</ScrollView>{!note && <Pressable style={styles.saveAnother} onPress={saveAnother}><Text style={styles.duplicateText}>Save & add another</Text></Pressable>}{note && <View style={styles.editorActions}><Pressable onPress={() => onDuplicate(note)}><Text style={styles.duplicateText}>Duplicate</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Copy note" onPress={copy}><Text style={styles.duplicateText}>Copy</Text></Pressable>{note.archived ? <Pressable onPress={() => onRestore(note.id)}><Text style={styles.restoreText}>Restore</Text></Pressable> : <Pressable onPress={() => onArchive(note.id)}><Text style={styles.archiveText}>Archive</Text></Pressable>}<Pressable onPress={() => onDelete(note.id)}><Text style={styles.deleteText}>Delete</Text></Pressable></View>}</ScrollView><Pressable accessibilityRole="button" accessibilityLabel={note ? 'Save changes' : 'Save note'} style={[styles.save, styles.saveFooter]} onPress={() => onSave(draft)}><Text style={styles.saveText}>{note ? 'Save changes' : 'Save note'}</Text><Ionicons name="arrow-forward" size={18} color="#fff" /></Pressable></View>{asking && <DiscardPrompt onKeep={() => setAsking(false)} onDiscard={onClose} />}</View></KeyboardAvoidingView></Modal>; }
