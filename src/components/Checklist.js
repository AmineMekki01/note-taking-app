import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { newId } from '../lib/notes';

// Open items show first; the stored order never changes, so unticking puts an item back.
function Checklist({ items, onChange }) {
  const { colors: C, styles, scheme } = useTheme();
  const [focusId, setFocusId] = useState(null); // the just-added item, until its input takes focus
  const update = (id, changes) => onChange(items.map(item => item.id === id ? { ...item, ...changes } : item));
  const add = () => { const id = newId(); onChange([...items, { id, text: '', done: false }]); setFocusId(id); };
  return <View>
    {[...items].sort((a, b) => a.done - b.done).map(item => <View key={item.id} style={styles.checkRow}>
      <Pressable accessibilityRole="checkbox" accessibilityLabel={item.text.trim() ? item.text : 'Empty item'} accessibilityState={{ checked: item.done }} aria-checked={item.done} style={styles.checkButton} onPress={() => update(item.id, { done: !item.done })}><Ionicons name={item.done ? 'checkbox' : 'square-outline'} size={20} color={item.done ? C.green : C.muted} /></Pressable>
      <TextInput autoFocus={item.id === focusId} onFocus={() => setFocusId(null)} value={item.text} onChangeText={text => update(item.id, { text })} placeholder="List item" placeholderTextColor={C.muted} keyboardAppearance={scheme} accessibilityLabel="Item text" style={[styles.checkInput, item.done && styles.checkInputDone]} />
      <Pressable accessibilityRole="button" accessibilityLabel={item.text.trim() ? `Remove item ${item.text}` : 'Remove empty item'} style={styles.checkButton} onPress={() => onChange(items.filter(other => other.id !== item.id))}><Ionicons name="close" size={18} color={C.muted} /></Pressable>
    </View>)}
    <Pressable accessibilityRole="button" accessibilityLabel="Add item" style={styles.addItem} onPress={add}><Ionicons name="add" size={16} color={C.green} /><Text style={styles.actionText}>Add item</Text></Pressable>
  </View>;
}

export { Checklist };
