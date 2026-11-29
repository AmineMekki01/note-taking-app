import React from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';

// Backdrop tabIndex: web needs none at all, as the modal's focus trap would still focus a -1 element.
// One-choice bottom sheet (Sort, Appearance): picking calls onPick; the caller closes it.
function OptionSheet({ visible, title, closeLabel, groupLabel, options, value, onPick, onClose }) { const { colors: C, styles } = useTheme(); return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><View style={styles.modal}><Pressable accessible={false} tabIndex={Platform.OS === 'web' ? null : -1} style={StyleSheet.absoluteFill} onPress={onClose} /><View style={styles.sheet}><View style={styles.handle} /><View style={styles.modalHead}><Text style={styles.modalTitle}>{title}</Text><Pressable accessibilityRole="button" accessibilityLabel={closeLabel} style={styles.closeButton} onPress={onClose}><Ionicons name="close" size={20} color={C.ink} /></Pressable></View><ScrollView style={styles.sortList}><View accessibilityRole="radiogroup" accessibilityLabel={groupLabel}>{options.map(name => <Pressable key={name} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: value === name }} aria-checked={value === name} style={[styles.sortOption, value === name && styles.sortOptionOn]} onPress={() => onPick(name)}><Text style={[styles.sortOptionText, value === name && styles.chipTextSelected]}>{name}</Text>{value === name && <Ionicons name="checkmark" size={18} color={C.green} />}</Pressable>)}</View></ScrollView></View></View></Modal>; }

export { OptionSheet };
