import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';

// Handles both empty notes and empty search results.
function EmptyState({ archived, reminders, query, onClear, onCreate }) { const { colors: C, styles } = useTheme(); const search = query.trim(); const title = search ? 'No matches' : archived ? 'Nothing in your archive' : reminders ? 'Your day is clear' : 'No thoughts here yet'; const copy = search ? `Nothing found for "${search}".` : archived ? 'Archived notes will stay here until you are ready to bring them back.' : reminders ? 'Add a reminder while writing a note and it will appear here.' : 'Start with a small thought. You can find it later.'; return <View style={styles.empty}><View style={styles.emptyIcon}><Ionicons name={archived ? 'archive-outline' : reminders ? 'checkmark' : 'leaf-outline'} size={27} color={C.green} /></View><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyCopy}>{copy}</Text>{(search || !archived) && <Pressable onPress={search ? onClear : onCreate} style={styles.emptyButton}><Text style={styles.emptyButtonText}>{search ? 'Clear search' : 'Create a note'}</Text></Pressable>}</View>; }

export { EmptyState };
