import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import appJson from './app.json';
import { C, TAGS, REMINDERS } from './src/theme';
import { SORTS, SORT_NAMES, STARTER, formatWhen, timestampNow, newId, cleanItems, countWords, noteText, buildNote } from './src/lib/notes';
import { reminderDate, cancelReminder, scheduleReminder } from './src/lib/reminders';
import { notify, confirm, writeClipboard } from './src/lib/platform';
import { styles } from './src/styles';

const NOTES_KEY = '@morrow/notes-v2';
const PREFS_KEY = '@morrow/preferences-v2';

class AppErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) return <SafeAreaView style={styles.errorScreen}><View style={styles.errorCard}><Ionicons name="alert-circle-outline" size={32} color={C.red} /><Text style={styles.errorTitle}>Morrow needs a refresh</Text><Text style={styles.errorCopy}>The app hit an unexpected error. Reload it once to continue.</Text><Pressable style={styles.errorButton} onPress={() => this.setState({ error: null })}><Text style={styles.errorButtonText}>Try again</Text></Pressable></View></SafeAreaView>;
    return this.props.children;
  }
}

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
function NoteCard({ item, onOpen, onPin, onToggleItem, onDone }) { return <Pressable style={({ pressed }) => [styles.note, pressed && styles.pressed]} onPress={onOpen}><View style={styles.noteTop}><View style={[styles.tagDot, { backgroundColor: item.tag === 'Work' ? '#CFE6F8' : item.tag === 'Ideas' ? '#F3D8E8' : item.tag === 'Learning' ? '#F8E5B7' : C.softGreen }]}><Text style={styles.tagDotText}>{item.tag[0]}</Text></View><View style={styles.noteCopy}><Text style={styles.noteTitle} numberOfLines={1}>{item.title}</Text>{!!item.body && <Text style={styles.noteBody} numberOfLines={2}>{item.body}</Text>}{!!(item.body || !item.items?.length) && <Text style={styles.editorMetaText}>{countWords(item.body)}</Text>}{!!item.items?.length && <CardChecklist items={item.items} onToggle={onToggleItem} />}</View><Pressable hitSlop={10} onPress={onPin} accessibilityRole="button" accessibilityLabel={item.pinned ? 'Unpin note' : 'Pin note'}><Ionicons name={item.pinned ? 'star' : 'star-outline'} size={21} color={item.pinned ? C.gold : '#ACB7AF'} /></Pressable></View><View style={[styles.meta, onDone && styles.metaWrap]}><Text style={styles.metaTag}>{item.tag}</Text><Text style={styles.metaText}>{item.reminder !== 'No reminder' ? `◷ ${item.reminder}` : formatWhen(item.updatedAtMs)}</Text>{onDone && <Pressable hitSlop={8} onPress={onDone} accessibilityRole="button" accessibilityLabel="Mark reminder done" style={({ pressed }) => [styles.done, pressed && styles.pressed]}><Ionicons name="checkmark" size={14} color={C.green} /><Text style={styles.doneText}>Done</Text></Pressable>}</View></Pressable>; }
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
