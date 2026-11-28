import React from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { SORT_NAMES } from '../lib/notes';

// Backdrop tabIndex: web needs none at all, as the modal's focus trap would still focus a -1 element.
function SortSheet({ visible, sort, onPick, onClose }) { const { colors: C, styles } = useTheme(); return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><View style={styles.modal}><Pressable accessible={false} tabIndex={Platform.OS === 'web' ? null : -1} style={StyleSheet.absoluteFill} onPress={onClose} /><View style={styles.sheet}><View style={styles.handle} /><View style={styles.modalHead}><Text style={styles.modalTitle}>Sort notes</Text><Pressable accessibilityRole="button" accessibilityLabel="Close sort options" style={styles.closeButton} onPress={onClose}><Ionicons name="close" size={20} color={C.ink} /></Pressable></View><ScrollView style={styles.sortList}><View accessibilityRole="radiogroup" accessibilityLabel="Sort by">{SORT_NAMES.map(name => <Pressable key={name} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: sort === name }} aria-checked={sort === name} style={[styles.sortOption, sort === name && styles.sortOptionOn]} onPress={() => onPick(name)}><Text style={[styles.sortOptionText, sort === name && styles.chipTextSelected]}>{name}</Text>{sort === name && <Ionicons name="checkmark" size={18} color={C.green} />}</Pressable>)}</View></ScrollView></View></View></Modal>; }

export { SortSheet };
