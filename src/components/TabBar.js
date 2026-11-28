import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';

function TabBar({ tab, onChange }) { const { colors: C, styles } = useTheme(); return <View accessibilityRole="tablist" style={styles.tabs}>{[['Today', 'home-outline'], ['Notes', 'document-text-outline'], ['Reminders', 'alarm-outline'], ['Settings', 'settings-outline']].map(([name, icon]) => <Pressable key={name} accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: tab === name }} aria-selected={tab === name} style={styles.tab} onPress={() => onChange(name)}><Ionicons name={icon} size={21} color={tab === name ? C.green : C.muted} /><Text style={[styles.tabText, tab === name && styles.tabTextActive]}>{name}</Text></Pressable>)}</View>; }

export { TabBar };
