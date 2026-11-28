import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import appJson from './app.json';

const C = { bg: '#F5F7F3', surface: '#FFFFFF', ink: '#17251D', muted: '#738077', green: '#256044', softGreen: '#E5F1E7', line: '#E2E9E2', gold: '#D59635', cream: '#FFF4DD', red: '#B54B43' };
const TAGS = ['Personal', 'Work', 'Ideas', 'Learning'];
const REMINDERS = ['No reminder', 'Later today', 'Tomorrow morning', 'Next week'];
const NOTES_KEY = '@morrow/notes-v2';
const PREFS_KEY = '@morrow/preferences-v2';
const newestFirst = (a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'accent', numeric: true }); // 'accent' = ignore case only; numeric = 2 before 10
// Key order is the order the sort picker lists them.
const SORTS = {
  'Newest': newestFirst,
  'Oldest': (a, b) => newestFirst(b, a),
  'Title A–Z': (a, b) => byTitle(a, b) || newestFirst(a, b),
  'Title Z–A': (a, b) => byTitle(b, a) || newestFirst(a, b),
  'Pinned': (a, b) => Number(b.pinned) - Number(a.pinned) || newestFirst(a, b),
};
const SORT_NAMES = Object.keys(SORTS);
const STARTER = [
  { id: '1', title: 'Ideas for the weekend', body: 'Try the new farmers market, then take the long way home through the park.', tag: 'Personal', updatedAtMs: Date.now(), pinned: true, archived: false, reminder: 'Later today' },
  { id: '2', title: 'Project Atlas kickoff', body: 'Keep the first milestone small. We need a shared definition of done before Friday.', tag: 'Work', updatedAtMs: Date.now() - 86400000, pinned: false, archived: false, reminder: 'Tomorrow morning' },
  { id: '3', title: 'Books I want to remember', body: 'Four Thousand Weeks — Oliver Burkeman. The Art of Stillness — Pico Iyer.', tag: 'Learning', updatedAtMs: Date.now() - 172800000, pinned: false, archived: false, reminder: 'No reminder' },
];

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: false, shouldSetBadge: false }) });

const formatWhen = ms => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5);
  const d = new Date(ms);
  if (days <= 0) return `Today · ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  return days === 1 ? 'Yesterday' : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

const reminderDate = label => {
  const d = new Date();
  if (label === 'Later today') d.setHours(d.getHours() + 3);
  else if (label === 'Tomorrow morning') { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); }
  else if (label === 'Next week') { d.setDate(d.getDate() + 7); d.setHours(9, 0, 0, 0); }
  else return null;
  return d;
};

const cancelReminder = id => id ? Notifications.cancelScheduledNotificationAsync(id).catch(() => {}) : Promise.resolve();

// Replaces any existing notification for the note; returns the new id (or undefined if none scheduled).
const scheduleReminder = async (note, enabled) => {
  await cancelReminder(note.notificationId);
  const date = enabled && reminderDate(note.reminder);
  if (!date) return undefined;
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') return undefined;
    return await Notifications.scheduleNotificationAsync({ content: { title: note.title, body: note.body }, trigger: { date } });
  } catch (_) { return undefined; }
};
const timestampNow = previous => Math.max(Date.now(), (previous ?? 0) + 1);
let idCounter = 0;
const newId = () => `${Date.now().toString(36)}-${idCounter++}-${Math.random().toString(36).slice(2, 8)}`;

// Stored items are untrusted: keep only objects with a string text.
const cleanItems = items => (Array.isArray(items) ? items : []).filter(item => typeof item?.text === 'string').map(item => ({ id: item.id ?? newId(), text: item.text, done: Boolean(item.done) }));

class AppErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) return <SafeAreaView style={styles.errorScreen}><View style={styles.errorCard}><Ionicons name="alert-circle-outline" size={32} color={C.red} /><Text style={styles.errorTitle}>Morrow needs a refresh</Text><Text style={styles.errorCopy}>The app hit an unexpected error. Reload it once to continue.</Text><Pressable style={styles.errorButton} onPress={() => this.setState({ error: null })}><Text style={styles.errorButtonText}>Try again</Text></Pressable></View></SafeAreaView>;
    return this.props.children;
  }
}

// Info-only message; same web/native split as confirm() below.
const notify = (title, message) => {
  if (Platform.OS === 'web') { window.alert(`${title}\n\n${message}`); return; }
  Alert.alert(title, message);
};

// One confirm path: Alert.alert is a no-op on react-native-web, so use window.confirm there.
const confirm = (title, message, confirmLabel, onConfirm) => {
  if (Platform.OS === 'web') { if (window.confirm(`${title}\n\n${message}`)) onConfirm(); return; }
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: confirmLabel, style: 'destructive', onPress: onConfirm }]);
};

export default function App() {
  return <AppErrorBoundary><NotesApp /></AppErrorBoundary>;
}

function NotesApp() {
  const [notes, setNotes] = useState(STARTER);
  const [hydrated, setHydrated] = useState(false);
  const [storageCorrupt, setStorageCorrupt] = useState(false);
  const [tab, setTab] = useState('Today');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [sort, setSort] = useState('Newest');
  const [pinnedFirst, setPinnedFirst] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [editor, setEditor] = useState({ open: false, note: null });
  const [notifications, setNotifications] = useState(true);
  const [theme, setTheme] = useState('Light');
  const [lastTag, setLastTag] = useState('Personal');
  const [quick, setQuick] = useState('');
  const [undo, setUndo] = useState(null); // { id }: a new object per archive restarts the timer

  useEffect(() => {
    let mounted = true;
    Promise.all([AsyncStorage.getItem(NOTES_KEY), AsyncStorage.getItem(PREFS_KEY)]).then(([savedNotes, savedPrefs]) => {
      if (!mounted) return;
      let corrupt = false;
      if (savedNotes !== null) {
        try {
          const loaded = JSON.parse(savedNotes);
          if (!Array.isArray(loaded)) throw new Error('notes not an array');
          setNotes(loaded.map((note, index) => ({ ...note, items: cleanItems(note.items), updatedAtMs: Number.isFinite(note.updatedAtMs) ? note.updatedAtMs : Date.now() - index })));
        } catch (_) { corrupt = true; }
      }
      if (savedPrefs !== null) {
        try {
          const prefs = JSON.parse(savedPrefs);
          if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) throw new Error('prefs not an object');
          setNotifications(prefs.notifications ?? true); setTheme(prefs.theme ?? 'Light');
          setSort(SORT_NAMES.includes(prefs.sort) ? prefs.sort : 'Newest');
        } catch (_) { corrupt = true; }
      }
      setStorageCorrupt(corrupt);
      setHydrated(true);
    }).catch(() => mounted && setHydrated(true));
    return () => { mounted = false; };
  }, []);

  useEffect(() => { if (hydrated && !storageCorrupt) AsyncStorage.setItem(NOTES_KEY, JSON.stringify(notes)).catch(() => {}); }, [notes, hydrated, storageCorrupt]);
  // ponytail: turning this back on doesn't reschedule existing reminders, only new saves do.
  useEffect(() => { if (hydrated && !notifications) Notifications.cancelAllScheduledNotificationsAsync().catch(() => {}); }, [notifications, hydrated]);
  useEffect(() => { if (hydrated && !storageCorrupt) AsyncStorage.setItem(PREFS_KEY, JSON.stringify({ notifications, theme, sort })).catch(() => {}); }, [notifications, theme, sort, hydrated, storageCorrupt]);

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
    const update = buildNote(draft, base);
    setLastTag(draft.tag);
    if (!keepOpen) closeEditor();
    const notificationId = await scheduleReminder({ ...update, notificationId: base?.notificationId }, notifications);
    setNotes(current => base
      ? current.map(note => note.id === update.id ? { ...note, ...update, notificationId, updatedAtMs: timestampNow(note.updatedAtMs) } : note)
      : [{ ...update, notificationId }, ...current]);
  };
  const quickAdd = text => {
    const title = text.trim();
    if (!title) return;
    setNotes(current => [buildNote({ title, body: '', tag: lastTag, reminder: 'No reminder' }), ...current]);
    setQuick('');
  };
  const togglePin = id => setNotes(current => current.map(note => note.id === id ? { ...note, pinned: !note.pinned } : note));
  // Like togglePin, leaves updatedAtMs alone so the list does not reorder under the finger.
  const toggleItem = (noteId, itemId) => setNotes(current => current.map(note => note.id === noteId ? { ...note, items: note.items.map(item => item.id === itemId ? { ...item, done: !item.done } : item) } : note));
  const markDone = note => { cancelReminder(note.notificationId); setNotes(current => current.map(n => n.id === note.id ? { ...n, reminder: 'No reminder', notificationId: undefined } : n)); };
  const duplicate = note => { const copy = { ...note, id: newId(), notificationId: undefined, title: `${note.title} (copy)`, pinned: false, archived: false, updatedAtMs: timestampNow(note.updatedAtMs) }; setNotes(current => [copy, ...current]); closeEditor(); };
  const archive = id => { cancelReminder(notes.find(n => n.id === id)?.notificationId); setNotes(current => current.map(note => note.id === id ? { ...note, archived: true, notificationId: undefined, updatedAtMs: timestampNow(note.updatedAtMs) } : note)); setUndo({ id }); closeEditor(); };
  // Restoring (including Undo) does not reschedule the reminder notification that archive() cancelled.
  const restore = id => { setNotes(current => current.map(note => note.id === id ? { ...note, archived: false, updatedAtMs: timestampNow(note.updatedAtMs) } : note)); closeEditor(); };
  const remove = id => confirm('Delete this note?', 'This action cannot be undone.', 'Delete', () => { cancelReminder(notes.find(n => n.id === id)?.notificationId); setNotes(current => current.filter(note => note.id !== id)); closeEditor(); });
  const resetNotes = () => confirm('Reset sample notes?', 'This replaces every saved note on this device with the three sample notes.', 'Reset', () => { Notifications.cancelAllScheduledNotificationsAsync().catch(() => {}); setNotes(STARTER); setTab('Today'); setShowArchived(false); });
  const resetCorrupt = () => confirm('Reset saved data?', "This replaces your unreadable saved notes and settings with the three sample notes and default settings. This can't be undone.", 'Reset', () => { Notifications.cancelAllScheduledNotificationsAsync().catch(() => {}); setNotes(STARTER); setNotifications(true); setTheme('Light'); setSort('Newest'); setStorageCorrupt(false); setTab('Today'); setShowArchived(false); });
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

function Header({ tab, activeCount }) { const hour = new Date().getHours(); const title = tab === 'Today' ? (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening') : tab === 'Notes' ? `Notes · ${activeCount}` : tab; return <View style={styles.header}><View><Text style={styles.eyebrow}>{tab === 'Today' ? new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }).replace(',', ' ·').toUpperCase() : `${activeCount} ${activeCount === 1 ? 'THOUGHT' : 'THOUGHTS'} IN YOUR SPACE`}</Text><Text style={styles.greeting}>{title}</Text></View><View style={styles.avatar}><Text style={styles.avatarText}>JD</Text></View></View>; }
function TodayHero({ nextReminder, onNew }) { return <View style={styles.hero}><View style={styles.heroTop}><View style={styles.heroIcon}><Ionicons name={nextReminder ? 'alarm-outline' : 'sparkles-outline'} size={20} color={C.green} /></View><Text style={styles.heroEyebrow}>{nextReminder ? 'NEXT REMINDER' : 'A FRESH PAGE'}</Text></View><Text style={styles.heroTitle}>{nextReminder ? nextReminder.title : 'Capture what matters.'}</Text><Text style={styles.heroCopy}>{nextReminder ? `${nextReminder.reminder} · ${nextReminder.tag}` : 'A small thought now can be a gift to your future self.'}</Text><Pressable onPress={onNew} style={styles.heroButton}><Text style={styles.heroButtonText}>New note</Text><Ionicons name="arrow-forward" size={16} color={C.green} /></Pressable></View>; }
function Stat({ icon, value, label }) { return <View style={styles.stat}><Ionicons name={icon} size={16} color={C.green} /><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>; }
function Search({ value, onChange, onClear }) { const inputRef = useRef(null); return <View style={styles.search}><Ionicons name="search-outline" size={19} color={C.muted} /><TextInput value={value} onChangeText={onChange} placeholder="Search all your thoughts" placeholderTextColor={C.muted} style={styles.searchInput} ref={inputRef} />{value ? <Pressable onPress={() => { onClear(); inputRef.current?.focus(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search" testID="clear-search"><Ionicons name="close-circle" size={18} color={C.muted} /></Pressable> : null}</View>; }
function countWords(text) { const n = text.trim() ? text.trim().split(/\s+/).length : 0; return `${n} ${n === 1 ? 'word' : 'words'}`; }
const deriveTitle = (title, body, items) => title.trim() || body.trim().split('\n')[0].trim().slice(0, 40) || (items[0]?.text.trim().slice(0, 40) ?? '');
// Plain text for the clipboard: checklist stays in stored order, empty parts and blank items drop out.
const noteText = ({ title, body, items }) => [title.trim(), body.trim(), items.filter(item => item.text.trim()).map(item => `- [${item.done ? 'x' : ' '}] ${item.text}`).join('\n')].filter(Boolean).join('\n\n').trim();
// Web skips expo-clipboard: its fallback reports success even when nothing was copied.
const writeClipboard = text => Platform.OS === 'web' ? navigator.clipboard.writeText(text).then(() => true) : Clipboard.setStringAsync(text);
// Single place that builds a note from a draft: used by the editor save and Today quick add.
function NoteCard({ item, onOpen, onPin, onToggleItem, onDone }) { return <Pressable style={({ pressed }) => [styles.note, pressed && styles.pressed]} onPress={onOpen}><View style={styles.noteTop}><View style={[styles.tagDot, { backgroundColor: item.tag === 'Work' ? '#CFE6F8' : item.tag === 'Ideas' ? '#F3D8E8' : item.tag === 'Learning' ? '#F8E5B7' : C.softGreen }]}><Text style={styles.tagDotText}>{item.tag[0]}</Text></View><View style={styles.noteCopy}><Text style={styles.noteTitle} numberOfLines={1}>{item.title}</Text>{!!item.body && <Text style={styles.noteBody} numberOfLines={2}>{item.body}</Text>}{!!(item.body || !item.items?.length) && <Text style={styles.editorMetaText}>{countWords(item.body)}</Text>}{!!item.items?.length && <CardChecklist items={item.items} onToggle={onToggleItem} />}</View><Pressable hitSlop={10} onPress={onPin} accessibilityRole="button" accessibilityLabel={item.pinned ? 'Unpin note' : 'Pin note'}><Ionicons name={item.pinned ? 'star' : 'star-outline'} size={21} color={item.pinned ? C.gold : '#ACB7AF'} /></Pressable></View><View style={[styles.meta, onDone && styles.metaWrap]}><Text style={styles.metaTag}>{item.tag}</Text><Text style={styles.metaText}>{item.reminder !== 'No reminder' ? `◷ ${item.reminder}` : formatWhen(item.updatedAtMs)}</Text>{onDone && <Pressable hitSlop={8} onPress={onDone} accessibilityRole="button" accessibilityLabel="Mark reminder done" style={({ pressed }) => [styles.done, pressed && styles.pressed]}><Ionicons name="checkmark" size={14} color={C.green} /><Text style={styles.doneText}>Done</Text></Pressable>}</View></Pressable>; }
const buildNote = (draft, base) => { const items = (draft.items ?? []).filter(item => item.text.trim()); return { ...(base ? {} : { pinned: false, archived: false }), ...draft, items, id: base?.id ?? newId(), title: deriveTitle(draft.title, draft.body, items), body: draft.body.trim(), updatedAtMs: timestampNow(base?.updatedAtMs) }; };
function Filters({ filter, setFilter, sort, setSort, pinnedFirst, setPinnedFirst, pinnedCount, counts }) { const [picking, setPicking] = useState(false); return <><View style={styles.filterRow}>{['All', ...TAGS].map(item => <Pressable key={item} accessibilityRole="button" accessibilityLabel={`${item} ${counts[item]} notes`} style={[styles.filterChip, filter === item && styles.filterActive]} onPress={() => setFilter(item)}><Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item}</Text><Text style={[styles.filterCount, filter === item && styles.filterCountActive]}>{counts[item]}</Text></Pressable>)}</View><View style={styles.sortBar}><Pressable accessibilityRole="button" accessibilityLabel={`Sort notes, currently ${sort}`} style={styles.sortRow} onPress={() => setPicking(true)}><Ionicons name="swap-vertical" size={15} color={C.muted} /><Text style={styles.sortText}>Sorted by {sort}</Text></Pressable><Pressable accessibilityRole="switch" accessibilityLabel={`Pinned first, ${pinnedCount} pinned`} accessibilityState={{ checked: pinnedFirst }} aria-checked={pinnedFirst} style={[styles.filterChip, styles.pinChip, pinnedFirst && styles.pinChipOn]} onPress={() => setPinnedFirst(v => !v)}><Ionicons name={pinnedFirst ? 'star' : 'star-outline'} size={13} color={(pinnedFirst ? styles.pinTextOn : styles.pinText).color} /><Text style={[styles.filterText, styles.pinText, pinnedFirst && styles.pinTextOn]}>Pinned first</Text><Text style={[styles.filterCount, styles.pinText, pinnedFirst && styles.pinTextOn]}>{pinnedCount}</Text></Pressable></View><SortSheet visible={picking} sort={sort} onPick={name => { setSort(name); setPicking(false); }} onClose={() => setPicking(false)} /></>; }
// Backdrop tabIndex: web needs none at all, as the modal's focus trap would still focus a -1 element.
function SortSheet({ visible, sort, onPick, onClose }) { return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><View style={styles.modal}><Pressable accessible={false} tabIndex={Platform.OS === 'web' ? null : -1} style={StyleSheet.absoluteFill} onPress={onClose} /><View style={styles.sheet}><View style={styles.handle} /><View style={styles.modalHead}><Text style={styles.modalTitle}>Sort notes</Text><Pressable accessibilityRole="button" accessibilityLabel="Close sort options" style={styles.closeButton} onPress={onClose}><Ionicons name="close" size={20} color={C.ink} /></Pressable></View><ScrollView style={styles.sortList}><View accessibilityRole="radiogroup" accessibilityLabel="Sort by">{SORT_NAMES.map(name => <Pressable key={name} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: sort === name }} aria-checked={sort === name} style={[styles.sortOption, sort === name && styles.sortOptionOn]} onPress={() => onPick(name)}><Text style={[styles.sortOptionText, sort === name && styles.chipTextSelected]}>{name}</Text>{sort === name && <Ionicons name="checkmark" size={18} color={C.green} />}</Pressable>)}</View></ScrollView></View></View></Modal>; }
// Handles both empty notes and empty search results.
function EmptyState({ archived, reminders, query, onClear, onCreate }) { const search = query.trim(); const title = search ? 'No matches' : archived ? 'Nothing in your archive' : reminders ? 'Your day is clear' : 'No thoughts here yet'; const copy = search ? `Nothing found for "${search}".` : archived ? 'Archived notes will stay here until you are ready to bring them back.' : reminders ? 'Add a reminder while writing a note and it will appear here.' : 'Start with a small thought. You can find it later.'; return <View style={styles.empty}><View style={styles.emptyIcon}><Ionicons name={archived ? 'archive-outline' : reminders ? 'checkmark' : 'leaf-outline'} size={27} color={C.green} /></View><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyCopy}>{copy}</Text>{(search || !archived) && <Pressable onPress={search ? onClear : onCreate} style={styles.emptyButton}><Text style={styles.emptyButtonText}>{search ? 'Clear search' : 'Create a note'}</Text></Pressable>}</View>; }
function TabBar({ tab, onChange }) { return <View accessibilityRole="tablist" style={styles.tabs}>{[['Today', 'home-outline'], ['Notes', 'document-text-outline'], ['Reminders', 'alarm-outline'], ['Settings', 'settings-outline']].map(([name, icon]) => <Pressable key={name} accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: tab === name }} aria-selected={tab === name} style={styles.tab} onPress={() => onChange(name)}><Ionicons name={icon} size={21} color={tab === name ? C.green : C.muted} /><Text style={[styles.tabText, tab === name && styles.tabTextActive]}>{name}</Text></Pressable>)}</View>; }
function Settings({ activeCount, notifications, setNotifications, theme, setTheme, archivedCount, onViewArchive, onReset }) { return <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.settingsScroll}><Header tab="Settings" activeCount={activeCount} /><Text style={styles.settingsIntro}>A quieter home for your thoughts, shaped around how you like to work.</Text><Text style={styles.settingsLabel}>PREFERENCES</Text><View style={styles.settingsCard}><SettingRow icon="notifications-outline" title="Reminder notifications" subtitle="Receive a gentle nudge for planned notes" right={<Switch value={notifications} onValueChange={setNotifications} trackColor={{ false: '#D7DED8', true: '#A9CBB0' }} thumbColor={notifications ? C.green : '#fff'} />} /><SettingRow icon="sunny-outline" title="Warm canvas" subtitle="Use a softer paper-toned background" right={<Switch value={theme === 'Warm'} onValueChange={value => setTheme(value ? 'Warm' : 'Light')} trackColor={{ false: '#D7DED8', true: '#E5C78D' }} thumbColor={theme === 'Warm' ? '#A46A1C' : '#fff'} />} /></View><Text style={styles.settingsLabel}>YOUR NOTES</Text><Pressable style={styles.archiveCard} onPress={onViewArchive}><View style={styles.settingIcon}><Ionicons name="archive-outline" size={20} color={C.green} /></View><View style={styles.settingCopy}><Text style={styles.settingTitle}>Archive</Text><Text style={styles.settingSubtitle}>{archivedCount} {archivedCount === 1 ? 'note' : 'notes'} safely stored away</Text></View><Ionicons name="chevron-forward" size={18} color={C.muted} /></Pressable><Pressable style={styles.resetButton} onPress={onReset}><Ionicons name="refresh-outline" size={16} color={C.red} /><Text style={styles.resetText}>Reset sample notes</Text></Pressable><View style={styles.about}><Text style={styles.aboutEyebrow}>MORROW · 1.1</Text><Text style={styles.aboutTitle}>About this app</Text><Text style={styles.aboutCopy}>Your notes and preferences are stored locally on this device.</Text></View><Text style={styles.version}>{`Version ${appJson.expo.version}`}</Text><Text style={styles.version}>Made for quick notes</Text></ScrollView>; }
function SettingRow({ icon, title, subtitle, right }) { return <View style={styles.settingRow}><View style={styles.settingIcon}><Ionicons name={icon} size={20} color={C.green} /></View><View style={styles.settingCopy}><Text style={styles.settingTitle}>{title}</Text><Text style={styles.settingSubtitle}>{subtitle}</Text></View>{right}</View>; }
function Editor({ visible, note, defaultTag, onClose, onSave, onDuplicate, onArchive, onRestore, onDelete }) { const [title, setTitle] = useState(''); const [body, setBody] = useState(''); const [tag, setTag] = useState(defaultTag); const [reminder, setReminder] = useState('No reminder'); const [items, setItems] = useState([]); const [copyToast, setCopyToast] = useState(null); /* { text }: a new object per copy restarts the timer */ const [asking, setAsking] = useState(false); const initial = useRef(''); /* JSON of the draft as opened; same key order as draft */ const behindRef = useRef(null); const lastFocus = useRef(null); const reset = start => { initial.current = JSON.stringify(start); setTitle(start.title); setBody(start.body); setTag(start.tag); setReminder(start.reminder); setItems(start.items); }; useEffect(() => { setCopyToast(null); setAsking(false); lastFocus.current = null; if (visible) reset({ title: note?.title ?? '', body: note?.body ?? '', tag: note?.tag ?? defaultTag, reminder: note?.reminder ?? 'No reminder', items: note?.items ?? [] }); }, [visible, note]); /* RNW drops the inert prop, so set it on the node; it must be off before focus can go back */ useEffect(() => { if (Platform.OS === 'web' && behindRef.current) behindRef.current.inert = asking; if (!asking) { lastFocus.current?.focus(); lastFocus.current = null; } }, [asking]); useEffect(() => { if (!copyToast) return; const timer = setTimeout(() => setCopyToast(null), 2000); return () => clearTimeout(timer); }, [copyToast]); const bodyRef = useRef(null); const draft = { title, body, tag, reminder, items }; const saveAnother = async () => { if (await onSave(draft, true) === false) return; reset({ title: '', body: '', tag: draft.tag, reminder: 'No reminder', items: [] }); bodyRef.current?.focus(); }; const copy = async () => { const text = noteText(draft); let message = 'Nothing to copy'; if (text) { try { message = await writeClipboard(text) ? 'Copied' : "Couldn't copy"; } catch (_) { message = "Couldn't copy"; } } setCopyToast({ text: message }); }; /* ✕, Esc and Android back; while asking it means 'Keep editing' */ const requestClose = () => { if (asking) return setAsking(false); if (JSON.stringify(draft) === initial.current) return onClose(); if (Platform.OS === 'web') lastFocus.current = document.activeElement; else Keyboard.dismiss(); setAsking(true); }; return <Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modal}><View style={styles.sheet}><View ref={behindRef} style={styles.behind} accessibilityElementsHidden={asking} importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'}><Pressable accessible={false} tabIndex={Platform.OS === 'web' ? null : -1} onPress={Keyboard.dismiss}><View style={styles.handle} /><View style={styles.modalHead}><View><Text style={styles.modalKicker}>{note ? 'EDIT NOTE' : 'NEW NOTE'}</Text><Text style={styles.modalTitle}>{note ? 'Refine your thought' : 'Capture a thought'}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close editor" onPress={requestClose} style={styles.closeButton}><Ionicons name="close" size={20} color={C.ink} /></Pressable></View></Pressable>{copyToast && <View testID="copy-toast" accessibilityLiveRegion="polite" aria-live="polite" style={[styles.toast, styles.copyToast]}><Text style={styles.toastText}>{copyToast.text}</Text></View>}<ScrollView style={styles.editorScroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"><TextInput value={title} onChangeText={setTitle} placeholder="Title" placeholderTextColor={C.muted} style={styles.titleInput} /><TextInput ref={bodyRef} autoFocus={!note} value={body} onChangeText={setBody} placeholder="Write freely..." placeholderTextColor={C.muted} multiline textAlignVertical="top" style={styles.bodyInput} /><View style={styles.editorMeta}><Ionicons name="text-outline" size={13} color={C.muted} /><Text style={styles.editorMetaText}>{countWords(body)}</Text></View><Text style={styles.inputLabel}>CHECKLIST</Text><Checklist items={items} onChange={setItems} /><Text style={styles.inputLabel}>COLLECTION</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{TAGS.map(option => <Pressable key={option} onPress={() => setTag(option)} style={[styles.chip, tag === option && styles.chipSelected]}><Text style={[styles.chipText, tag === option && styles.chipTextSelected]}>{option}</Text></Pressable>)}</ScrollView><Text style={styles.inputLabel}>REMIND ME</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{REMINDERS.map(option => <Pressable key={option} onPress={() => setReminder(option)} style={[styles.chip, reminder === option && styles.chipSelected]}><Text style={[styles.chipText, reminder === option && styles.chipTextSelected]}>{option}</Text></Pressable>)}</ScrollView>{!note && <Pressable style={styles.saveAnother} onPress={saveAnother}><Text style={styles.duplicateText}>Save & add another</Text></Pressable>}{note && <View style={styles.editorActions}><Pressable onPress={() => onDuplicate(note)}><Text style={styles.duplicateText}>Duplicate</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Copy note" onPress={copy}><Text style={styles.duplicateText}>Copy</Text></Pressable>{note.archived ? <Pressable onPress={() => onRestore(note.id)}><Text style={styles.restoreText}>Restore</Text></Pressable> : <Pressable onPress={() => onArchive(note.id)}><Text style={styles.archiveText}>Archive</Text></Pressable>}<Pressable onPress={() => onDelete(note.id)}><Text style={styles.deleteText}>Delete</Text></Pressable></View>}</ScrollView><Pressable accessibilityRole="button" accessibilityLabel={note ? 'Save changes' : 'Save note'} style={[styles.save, styles.saveFooter]} onPress={() => onSave(draft)}><Text style={styles.saveText}>{note ? 'Save changes' : 'Save note'}</Text><Ionicons name="arrow-forward" size={18} color="#fff" /></Pressable></View>{asking && <DiscardPrompt onKeep={() => setAsking(false)} onDiscard={onClose} />}</View></KeyboardAvoidingView></Modal>; }
// In-sheet overlay, not confirm(): window.confirm can't show these button labels.
function DiscardPrompt({ onKeep, onDiscard }) { const keepRef = useRef(null); useEffect(() => { keepRef.current?.focus(); }, []); return <View style={styles.discardScrim}><View role="alertdialog" aria-label="Discard changes?" accessibilityViewIsModal style={styles.discardCard}><Text style={styles.discardTitle}>Discard changes?</Text><View style={styles.discardRow}><Pressable ref={keepRef} accessibilityRole="button" accessibilityLabel="Keep editing" style={[styles.discardButton, styles.keepButton]} onPress={onKeep}><Text style={styles.keepText}>Keep editing</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Discard" style={[styles.discardButton, styles.dropButton]} onPress={onDiscard}><Text style={styles.saveText}>Discard</Text></Pressable></View></View></View>; }
function CardChecklist({ items, onToggle }) {
  const done = items.filter(item => item.done).length;
  return <View>
    <Text style={[styles.editorMetaText, styles.cardProgress]} accessibilityLabel={`${done} of ${items.length} done`}>{done}/{items.length} done</Text>
    {[...items].sort((a, b) => a.done - b.done).slice(0, 3).map(item => <Pressable key={item.id} accessibilityRole="checkbox" accessibilityLabel={item.text} accessibilityState={{ checked: item.done }} aria-checked={item.done} style={({ pressed }) => [styles.cardCheck, pressed && styles.pressed]} onPress={() => onToggle(item.id)}><Ionicons name={item.done ? 'checkbox' : 'square-outline'} size={18} color={item.done ? C.green : C.muted} /><Text style={[styles.cardCheckText, item.done && styles.checkInputDone]} numberOfLines={1}>{item.text}</Text></Pressable>)}
  </View>;
}

// Open items show first; the stored order never changes, so unticking puts an item back.
function Checklist({ items, onChange }) {
  const [focusId, setFocusId] = useState(null); // the just-added item, until its input takes focus
  const update = (id, changes) => onChange(items.map(item => item.id === id ? { ...item, ...changes } : item));
  const add = () => { const id = newId(); onChange([...items, { id, text: '', done: false }]); setFocusId(id); };
  return <View>
    {[...items].sort((a, b) => a.done - b.done).map(item => <View key={item.id} style={styles.checkRow}>
      <Pressable accessibilityRole="checkbox" accessibilityLabel={item.text.trim() ? item.text : 'Empty item'} accessibilityState={{ checked: item.done }} aria-checked={item.done} style={styles.checkButton} onPress={() => update(item.id, { done: !item.done })}><Ionicons name={item.done ? 'checkbox' : 'square-outline'} size={20} color={item.done ? C.green : C.muted} /></Pressable>
      <TextInput autoFocus={item.id === focusId} onFocus={() => setFocusId(null)} value={item.text} onChangeText={text => update(item.id, { text })} placeholder="List item" placeholderTextColor={C.muted} accessibilityLabel="Item text" style={[styles.checkInput, item.done && styles.checkInputDone]} />
      <Pressable accessibilityRole="button" accessibilityLabel={item.text.trim() ? `Remove item ${item.text}` : 'Remove empty item'} style={styles.checkButton} onPress={() => onChange(items.filter(other => other.id !== item.id))}><Ionicons name="close" size={18} color={C.muted} /></Pressable>
    </View>)}
    <Pressable accessibilityRole="button" accessibilityLabel="Add item" style={styles.addItem} onPress={add}><Ionicons name="add" size={16} color={C.green} /><Text style={styles.actionText}>Add item</Text></Pressable>
  </View>;
}

const styles = StyleSheet.create({
  errorScreen: { flex: 1, backgroundColor: C.bg, justifyContent: 'center', padding: 24 }, errorCard: { backgroundColor: C.surface, borderRadius: 20, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: C.line }, errorTitle: { color: C.ink, fontSize: 20, fontWeight: '800', marginTop: 12 }, errorCopy: { color: C.muted, textAlign: 'center', lineHeight: 20, marginTop: 8 }, errorButton: { backgroundColor: C.green, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 11, marginTop: 20 }, errorButtonText: { color: '#fff', fontWeight: '800' },
  banner: { flexDirection: 'row', gap: 11, backgroundColor: C.cream, borderWidth: 1, borderColor: C.gold, borderRadius: 16, padding: 14, marginTop: 10, marginBottom: 4 },
  bannerCopy: { flex: 1, gap: 4 }, bannerText: { color: C.muted, fontSize: 12, lineHeight: 18 },
  bannerBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderWidth: 1, borderColor: C.red, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, marginTop: 6 }, bannerBtnText: { color: C.red, fontWeight: '800', fontSize: 12 },
  quickAdd: { backgroundColor: C.surface, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10, fontSize: 15, color: C.ink },
  safe: { flex: 1, backgroundColor: '#E1EAE1' }, warm: { backgroundColor: '#EFE3D3' }, app: { flex: 1, maxWidth: 600, width: '100%', alignSelf: 'center', backgroundColor: C.bg, paddingHorizontal: 18 }, warmApp: { backgroundColor: '#FFF8EE' }, editorMeta: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: -3, marginBottom: 2 }, editorMetaText: { color: C.muted, fontSize: 10, fontWeight: '700' }, duplicateText: { color: C.green, fontWeight: '800', fontSize: 12 }, header: { paddingTop: 14, paddingBottom: 18, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, resetButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 2, marginTop: -13, marginBottom: 23 }, resetText: { color: C.red, fontWeight: '800', fontSize: 12 }, eyebrow: { fontSize: 10, letterSpacing: 1.2, fontWeight: '800', color: C.muted }, greeting: { color: C.ink, fontSize: 29, letterSpacing: -1, fontWeight: '700', marginTop: 5 }, avatar: { height: 42, width: 42, borderRadius: 21, backgroundColor: '#E7CFB9', justifyContent: 'center', alignItems: 'center' }, avatarText: { fontWeight: '800', color: '#765C47' }, hero: { backgroundColor: C.green, borderRadius: 24, padding: 20, marginBottom: 16 }, heroTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 19 }, heroIcon: { backgroundColor: '#FFFFFF', height: 34, width: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }, heroEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.1, color: '#CFE3D3' }, heroTitle: { fontSize: 25, lineHeight: 30, maxWidth: '92%', color: '#fff', fontWeight: '700', letterSpacing: -0.5 }, heroCopy: { color: '#D5E6D8', fontSize: 13, lineHeight: 19, marginTop: 8, maxWidth: '90%' }, heroButton: { marginTop: 20, backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12, alignSelf: 'flex-start', flexDirection: 'row', gap: 8, alignItems: 'center' }, heroButtonText: { color: C.green, fontWeight: '800', fontSize: 13 }, stats: { flexDirection: 'row', gap: 9, marginBottom: 24 }, stat: { flex: 1, backgroundColor: C.surface, borderColor: C.line, borderWidth: 1, borderRadius: 15, paddingVertical: 12, alignItems: 'center' }, statValue: { color: C.ink, fontSize: 20, fontWeight: '800', marginTop: 4 }, statLabel: { color: C.muted, fontSize: 10, marginTop: 2 }, sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }, sectionTitle: { color: C.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 }, sectionCaption: { color: C.muted, fontSize: 11, marginTop: 3 }, actionText: { color: C.green, fontSize: 12, fontWeight: '800' }, search: { height: 49, paddingHorizontal: 14, borderRadius: 14, backgroundColor: C.surface, borderColor: C.line, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 11 }, searchInput: { flex: 1, color: C.ink, fontSize: 14 }, filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingBottom: 9, alignItems: 'center' }, filterChip: { flexDirection: 'row', gap: 5, paddingHorizontal: 10, paddingVertical: 7, minHeight: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface }, filterActive: { backgroundColor: C.softGreen, borderColor: '#9DC8A5' }, filterText: { fontSize: 11, color: C.muted, fontWeight: '600', textAlign: 'center', includeFontPadding: false }, filterTextActive: { color: C.green, fontWeight: '800' }, filterCount: { minWidth: 15, textAlign: 'center', fontSize: 10, color: C.muted, fontWeight: '700', includeFontPadding: false }, filterCountActive: { color: C.green }, pinChip: { borderColor: '#E8C98F' }, pinChipOn: { backgroundColor: C.cream, borderColor: C.gold }, pinText: { color: '#8A5F14' }, pinTextOn: { color: '#7A5410', fontWeight: '800' }, sortBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }, sortRow: { flexDirection: 'row', gap: 4, alignSelf: 'flex-start', alignItems: 'center' }, sortText: { color: C.muted, fontSize: 11 }, sortList: { flexGrow: 0 }, editorScroll: { flexGrow: 0, flexShrink: 1 }, checkRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 }, checkButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, checkInput: { flex: 1, minWidth: 0, color: C.ink, fontSize: 14 }, checkInputDone: { color: C.muted, textDecorationLine: 'line-through' }, cardProgress: { marginTop: 8 }, cardCheck: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32, alignSelf: 'flex-start', maxWidth: '100%' }, cardCheckText: { flexShrink: 1, fontSize: 12.5, color: C.ink }, addItem: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, minHeight: 44 }, sortOption: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 48, paddingHorizontal: 12, borderRadius: 9 }, sortOptionOn: { backgroundColor: C.softGreen }, sortOptionText: { color: C.ink, fontSize: 14, fontWeight: '600' }, list: { paddingBottom: 130 }, note: { backgroundColor: C.surface, borderColor: C.line, borderWidth: 1, padding: 14, borderRadius: 17, marginBottom: 9 }, pressed: { opacity: 0.72 }, noteTop: { flexDirection: 'row', gap: 10 }, tagDot: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, tagDotText: { color: C.ink, fontSize: 13, fontWeight: '800' }, noteCopy: { flex: 1 }, noteTitle: { fontSize: 15, color: C.ink, fontWeight: '800', marginBottom: 4 }, noteBody: { fontSize: 12.5, lineHeight: 18, color: '#68766D' }, meta: { marginLeft: 44, marginTop: 11, flexDirection: 'row', gap: 8, alignItems: 'center' }, metaTag: { fontSize: 10, color: C.green, backgroundColor: C.softGreen, overflow: 'hidden', paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, fontWeight: '700' }, metaText: { fontSize: 10.5, color: C.muted }, metaWrap: { flexWrap: 'wrap' }, done: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 30, paddingHorizontal: 10, borderRadius: 9, borderWidth: 1, borderColor: '#9DC8A5', backgroundColor: C.softGreen }, doneText: { color: C.green, fontSize: 11, fontWeight: '800' }, fab: { position: 'absolute', width: 56, height: 56, borderRadius: 18, backgroundColor: C.green, bottom: 79, right: 22, zIndex: 2, alignItems: 'center', justifyContent: 'center', shadowColor: '#102D1C', shadowOpacity: 0.25, shadowRadius: 9, elevation: 6 }, toast: { position: 'absolute', left: 18, right: 90, bottom: 79, minHeight: 56, borderRadius: 18, backgroundColor: C.ink, zIndex: 2, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 6, shadowColor: '#102D1C', shadowOpacity: 0.25, shadowRadius: 9, elevation: 6 }, toastWide: { right: 18 }, copyToast: { top: 38, bottom: 'auto', left: 16, right: 66, minHeight: 48 }, toastText: { flex: 1, color: '#fff', fontSize: 13, fontWeight: '700' }, toastBtn: { minWidth: 44, minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' }, toastBtnText: { color: '#CFE3D3', fontSize: 13, fontWeight: '800' }, tabs: { height: 68, position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#FFFFFFF5', borderTopWidth: 1, borderTopColor: C.line, flexDirection: 'row', justifyContent: 'space-around', paddingTop: 8 }, tab: { width: 72, alignItems: 'center' }, tabText: { fontSize: 10, color: C.muted, marginTop: 3 }, tabTextActive: { color: C.green, fontWeight: '800' }, empty: { alignItems: 'center', paddingTop: 52, paddingHorizontal: 25 }, emptyIcon: { height: 55, width: 55, backgroundColor: C.softGreen, borderRadius: 28, alignItems: 'center', justifyContent: 'center' }, emptyTitle: { fontSize: 17, color: C.ink, fontWeight: '800', marginTop: 15 }, emptyCopy: { color: C.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 }, emptyButton: { backgroundColor: C.green, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, marginTop: 17 }, emptyButtonText: { color: '#fff', fontWeight: '800', fontSize: 12 }, modal: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#13251D88' }, sheet: { backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 31, maxHeight: '93%' }, handle: { width: 38, height: 4, borderRadius: 4, backgroundColor: '#D5DDD5', alignSelf: 'center', marginBottom: 17 }, modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }, modalKicker: { fontSize: 10, letterSpacing: 1.1, color: C.muted, fontWeight: '800' }, modalTitle: { fontSize: 21, color: C.ink, fontWeight: '800', marginTop: 4 }, closeButton: { height: 34, width: 34, backgroundColor: C.bg, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }, titleInput: { color: C.ink, fontSize: 21, fontWeight: '700', padding: 0, paddingBottom: 11, borderBottomWidth: 1, borderBottomColor: C.line }, bodyInput: { color: C.ink, fontSize: 14, lineHeight: 21, paddingTop: 13, height: 112 }, inputLabel: { color: C.muted, fontSize: 10, letterSpacing: 1, fontWeight: '800', marginTop: 8, marginBottom: 8 }, chips: { gap: 7, paddingRight: 12 }, chip: { borderWidth: 1, borderColor: C.line, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 9 }, chipSelected: { borderColor: C.green, backgroundColor: C.softGreen }, chipText: { color: C.muted, fontSize: 12, fontWeight: '600' }, chipTextSelected: { color: C.green, fontWeight: '800' }, save: { marginTop: 22, height: 50, borderRadius: 13, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }, saveText: { color: '#fff', fontSize: 14, fontWeight: '800' }, saveFooter: { marginTop: 12 }, saveAnother: { marginTop: 16, minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, editorActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, paddingHorizontal: 3 }, archiveText: { color: C.muted, fontWeight: '800', fontSize: 12 }, restoreText: { color: C.green, fontWeight: '800', fontSize: 12 }, deleteText: { color: C.red, fontWeight: '800', fontSize: 12 }, behind: { flexShrink: 1 }, discardScrim: { ...StyleSheet.absoluteFillObject, zIndex: 4, backgroundColor: '#13251D88', borderTopLeftRadius: 26, borderTopRightRadius: 26, alignItems: 'center', justifyContent: 'center', padding: 20 }, discardCard: { backgroundColor: '#fff', borderRadius: 18, padding: 20, width: '100%', maxWidth: 320 }, discardTitle: { fontSize: 17, color: C.ink, fontWeight: '800', textAlign: 'center' }, discardRow: { flexDirection: 'row', gap: 10, marginTop: 18 }, discardButton: { flex: 1, minHeight: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, keepButton: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line }, keepText: { color: C.ink, fontSize: 14, fontWeight: '800' }, dropButton: { backgroundColor: C.red }, settingsScroll: { paddingBottom: 115 }, settingsIntro: { color: C.muted, fontSize: 14, lineHeight: 20, marginBottom: 25, marginTop: -5, maxWidth: '92%' }, settingsLabel: { color: C.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 8 }, settingsCard: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 16, paddingHorizontal: 14, marginBottom: 24 }, settingRow: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 11, borderBottomWidth: 1, borderBottomColor: '#EEF2EE' }, settingRowLast: { borderBottomWidth: 0 }, settingIcon: { width: 35, height: 35, borderRadius: 10, backgroundColor: C.softGreen, justifyContent: 'center', alignItems: 'center' }, settingCopy: { flex: 1 }, settingTitle: { color: C.ink, fontWeight: '800', fontSize: 13 }, settingSubtitle: { color: C.muted, fontSize: 11, lineHeight: 15, marginTop: 4 }, archiveCard: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 24 }, about: { backgroundColor: '#E7F0E7', borderRadius: 18, padding: 18 }, aboutEyebrow: { color: C.green, fontSize: 10, fontWeight: '800', letterSpacing: 1 }, aboutTitle: { color: C.ink, fontSize: 18, fontWeight: '800', marginTop: 7 }, aboutCopy: { color: '#5C7061', fontSize: 12, lineHeight: 18, marginTop: 7 }, version: { color: C.muted, fontSize: 11, textAlign: 'center', marginTop: 16 }
});
