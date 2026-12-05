import React, { useMemo } from 'react';
import { FlatList, SectionList, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { SORTS, remindAtOf } from '../lib/notes';
import { toPlainText } from '../lib/markdown';
import { reminderDate } from '../lib/reminders';
import { Header } from '../components/Header';
import { TodayHero } from '../components/TodayHero';
import { Stat } from '../components/Stat';
import { Search } from '../components/Search';
import { NoteCard } from '../components/NoteCard';
import { Filters } from '../components/Filters';
import { EmptyState } from '../components/EmptyState';

// Today, Notes and Reminders list view, plus the FAB and undo toast. On the Settings tab it shows `settings` instead of the list,
// so the FAB and toast keep their place. List state lives in App so it survives a trip to Settings.
function Home({ settings, tab, notes, tags, active, archivedCount, query, setQuery, filter, setFilter, sort, setSort, pinnedFirst, setPinnedFirst, showArchived, setShowArchived, quick, setQuick, quickAdd, undo, onUndo, openNew, openNote, togglePin, toggleItem, markDone }) {
  const { colors: C, styles, scheme } = useTheme();
  const tagOf = note => tags.find(tag => tag.id === note.tagId);
  // An id missing from the list (only when '@morrow/tags' is unreadable) has no label: don't claim 'No tag'.
  const tagLabel = note => tagOf(note)?.name ?? (note.tagId == null ? 'No tag' : '');
  const reminders = active.filter(note => note.reminder !== 'No reminder');
  const filteredNotes = useMemo(() => {
    const source = showArchived ? notes.filter(note => note.archived) : active;
    const sorted = source.filter(note => {
      // A locked note matches on its title and tag only.
      const text = (note.locked ? `${note.title} ${tagOf(note)?.name ?? ''}` : `${note.title} ${note.body} ${toPlainText(note.body)} ${tagOf(note)?.name ?? ''} ${(note.items ?? []).map(item => item.text).join(' ')}`).toLowerCase();
      return text.includes(query.toLowerCase()) && (filter === 'All' || (filter === 'Untagged' ? note.tagId == null : note.tagId === filter));
    }).sort(SORTS[sort]);
    return pinnedFirst ? [...sorted.filter(n => n.pinned), ...sorted.filter(n => !n.pinned)] : sorted;
  }, [notes, tags, query, filter, sort, pinnedFirst, showArchived]);
  // Legacy label-only notes go through reminderDate from one shared now, so equal labels tie exactly.
  const now = Date.now();
  const dueAt = note => remindAtOf(note) ?? reminderDate(note.reminder, now);
  const byDue = (a, b) => (dueAt(a) - dueAt(b)) || (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
  const nextReminder = reminders.filter(note => dueAt(note) >= now).sort(byDue)[0];
  // Reminders tab: time order in fixed sections, ignoring the Sort setting and Pinned first.
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const bucket = note => { const due = dueAt(note); if (due < now) return 'Overdue'; const days = Math.round((new Date(due).setHours(0, 0, 0, 0) - startOfToday) / 864e5); return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days < 7 ? 'This week' : 'Later'; };
  const dueSorted = filteredNotes.filter(note => note.reminder !== 'No reminder').sort(byDue);
  const sections = ['Overdue', 'Today', 'Tomorrow', 'This week', 'Later'].map(title => ({ title, data: dueSorted.filter(note => bucket(note) === title) })).filter(section => section.data.length);
  const listProps = { keyExtractor: item => item.id, contentContainerStyle: styles.list, showsVerticalScrollIndicator: false, ListEmptyComponent: <EmptyState archived={showArchived} reminders={tab === 'Reminders'} query={query} onClear={() => setQuery('')} onCreate={openNew} />, renderItem: ({ item }) => <NoteCard item={item} tag={tagOf(item)} tagLabel={tagLabel(item)} query={query} onOpen={() => openNote(item)} onPin={() => togglePin(item.id)} onToggleItem={itemId => toggleItem(item.id, itemId)} onDone={tab === 'Reminders' ? () => markDone(item) : undefined} /> };

  return <>
      {tab === 'Settings' ? settings : <>
        <Header tab={tab} activeCount={active.length} />
        {tab === 'Today' && <TextInput value={quick} onChangeText={setQuick} onSubmitEditing={() => quickAdd(quick)} blurOnSubmit={false} returnKeyType="done" placeholder="Quick add a note..." placeholderTextColor={C.muted} keyboardAppearance={scheme} style={styles.quickAdd} testID="quick-add" />}
        {tab === 'Today' && <TodayHero nextReminder={nextReminder} tagName={nextReminder && tagLabel(nextReminder)} onNew={openNew} />}
        {tab === 'Today' && <View style={styles.stats}><Stat icon="document-text-outline" value={active.length} label="active notes" /><Stat icon="alarm-outline" value={reminders.length} label="reminders" /><Stat icon="star-outline" value={active.filter(n => n.pinned).length} label="starred" /></View>}
        <View style={styles.sectionRow}><View><Text style={styles.sectionTitle}>{showArchived ? 'Archive' : tab === 'Reminders' ? 'On your radar' : tab === 'Notes' ? 'Your library' : 'Recent thoughts'}</Text><Text style={styles.sectionCaption}>{showArchived ? 'Notes you put aside' : `${filteredNotes.length} ${filteredNotes.length === 1 ? 'note' : 'notes'} to explore`}</Text></View>{tab === 'Notes' && <Pressable accessibilityRole="button" accessibilityLabel={showArchived ? 'View active notes' : `View archived notes, ${archivedCount} archived`} testID="archive-toggle" onPress={() => setShowArchived(v => !v)}><Text style={styles.actionText}>{showArchived ? 'View active' : `Archive · ${archivedCount}`}</Text></Pressable>}</View>
        <Search value={query} onChange={setQuery} onClear={() => setQuery('')} />
        {tab === 'Notes' && !showArchived && <Filters filter={filter} setFilter={setFilter} sort={sort} setSort={setSort} pinnedFirst={pinnedFirst} setPinnedFirst={setPinnedFirst} pinnedCount={active.filter(n => n.pinned).length} tags={tags} counts={Object.fromEntries([['All', active.length], ...tags.map(tag => [tag.id, active.filter(note => note.tagId === tag.id).length]), ['Untagged', active.filter(note => note.tagId == null).length]])} />}
        {tab === 'Reminders' && !showArchived
          ? <SectionList {...listProps} sections={sections} stickySectionHeadersEnabled={false} renderSectionHeader={({ section }) => <Text accessibilityRole="header" role="heading" aria-level={3} accessibilityLabel={`${section.title}, ${section.data.length} ${section.data.length === 1 ? 'reminder' : 'reminders'}`} style={[styles.settingsLabel, { marginTop: section === sections[0] ? 0 : 14 }, section.title === 'Overdue' && { color: C.red }]}>{`${section.title.toUpperCase()} · ${section.data.length}`}</Text>} />
          : <FlatList {...listProps} data={filteredNotes} />}
      </>}
      {tab !== 'Today' && <Pressable accessibilityRole="button" accessibilityLabel="Create a new note" style={styles.fab} onPress={openNew}><Ionicons name="add" size={28} color={C.onAccent} /></Pressable>}
      {undo && <View testID="undo-toast" accessibilityLiveRegion="polite" aria-live="polite" style={[styles.toast, tab === 'Today' && styles.toastWide]}><Text style={styles.toastText}>{undo.kind === 'trash' ? 'Moved to Trash' : 'Note archived'}</Text><Pressable accessibilityRole="button" accessibilityLabel={undo.kind === 'trash' ? 'Undo delete' : 'Undo archive'} style={styles.toastBtn} onPress={() => { onUndo(); }}><Text style={styles.toastBtnText}>Undo</Text></Pressable></View>}
  </>;
}

export { Home };
