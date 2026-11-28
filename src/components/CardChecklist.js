import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { Highlight } from './Highlight';

function CardChecklist({ items, query = '', onToggle }) {
  const { colors: C, styles } = useTheme();
  const done = items.filter(item => item.done).length;
  // While searching, matching items come first so a match past the 3 shown rows is still visible.
  const hit = item => !!query.trim() && item.text.toLowerCase().includes(query.toLowerCase());
  return <View>
    <Text style={[styles.editorMetaText, styles.cardProgress]} accessibilityLabel={`${done} of ${items.length} done`}>{done}/{items.length} done</Text>
    {[...items].sort((a, b) => hit(b) - hit(a) || a.done - b.done).slice(0, 3).map(item => <Pressable key={item.id} accessibilityRole="checkbox" accessibilityLabel={item.text} accessibilityState={{ checked: item.done }} aria-checked={item.done} style={({ pressed }) => [styles.cardCheck, pressed && styles.pressed]} onPress={() => onToggle(item.id)}><Ionicons name={item.done ? 'checkbox' : 'square-outline'} size={18} color={item.done ? C.green : C.muted} /><Text style={[styles.cardCheckText, item.done && styles.checkInputDone]} numberOfLines={1}><Highlight text={item.text} query={query} /></Text></Pressable>)}
  </View>;
}

export { CardChecklist };
