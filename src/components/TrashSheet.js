import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { confirm } from '../lib/platform';
import { deletedAgo } from '../lib/notes';
import { plural } from '../lib/tags';

// Settings → Trash: restore or delete forever. Same frame as TagsSheet; rows can't be opened.
function TrashSheet({ visible, trashed, onRestore, onPurge, onClose }) {
  const { colors: C, styles } = useTheme();
  const list = [...trashed].sort((a, b) => b.deletedAtMs - a.deletedAtMs);
  const forever = note => confirm('Delete this note forever?', "This can't be undone.", 'Delete', () => onPurge([note.id]));
  const empty = () => confirm(`Delete ${plural(list.length, 'note', 'notes')} forever?`, "This can't be undone.", 'Delete', () => onPurge(list.map(n => n.id)));

  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modal}><Pressable accessible={false} tabIndex={Platform.OS === 'web' ? null : -1} style={StyleSheet.absoluteFill} onPress={onClose} /><View style={styles.sheet}>
    <View style={styles.handle} />
    <View style={styles.modalHead}><Text style={styles.modalTitle}>Trash</Text><Pressable accessibilityRole="button" accessibilityLabel="Close trash" style={styles.closeButton} onPress={onClose}><Ionicons name="close" size={20} color={C.ink} /></Pressable></View>
    <Text style={styles.settingSubtitle}>Notes are deleted forever 30 days after you delete them.</Text>
    {!list.length && <Text style={[styles.settingSubtitle, styles.tagEmpty]}>Trash is empty. Deleted notes stay here for 30 days.</Text>}
    <ScrollView style={styles.sortList}>{list.map(note => {
      const title = note.title.trim() || 'Untitled';
      return <View key={note.id} style={styles.tagRow}>
        <View style={styles.tagCopy}><Text numberOfLines={1} style={styles.settingTitle}>{title}</Text><Text style={styles.settingSubtitle}>{deletedAgo(note.deletedAtMs)}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Restore ${title}`} style={styles.textButton} onPress={() => onRestore(note.id)}><Text numberOfLines={1} style={styles.duplicateText}>Restore</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${title} forever`} style={styles.textButton} onPress={() => forever(note)}><Text numberOfLines={1} style={styles.deleteText}>Delete forever</Text></Pressable>
      </View>;
    })}</ScrollView>
    {!!list.length && <Pressable accessibilityRole="button" accessibilityLabel="Empty Trash" style={[styles.resetButton, styles.emptyTrash]} onPress={empty}><Ionicons name="trash-outline" size={16} color={C.red} /><Text style={styles.resetText}>Empty Trash</Text></Pressable>}
  </View></KeyboardAvoidingView></Modal>;
}

export { TrashSheet };
