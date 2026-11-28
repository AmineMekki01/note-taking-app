import React, { useRef } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';

function Search({ value, onChange, onClear }) { const { colors: C, styles, scheme } = useTheme(); const inputRef = useRef(null); return <View style={styles.search}><Ionicons name="search-outline" size={19} color={C.muted} /><TextInput value={value} onChangeText={onChange} placeholder="Search all your thoughts" placeholderTextColor={C.muted} keyboardAppearance={scheme} style={styles.searchInput} ref={inputRef} />{value ? <Pressable onPress={() => { onClear(); inputRef.current?.focus(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search" testID="clear-search"><Ionicons name="close-circle" size={18} color={C.muted} /></Pressable> : null}</View>; }

export { Search };
