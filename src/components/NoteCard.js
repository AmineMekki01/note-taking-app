import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { formatWhen, countWords, remindAtOf, formatReminder } from '../lib/notes';
import { toPlainText } from '../lib/markdown';
import { CardChecklist } from './CardChecklist';
import { Highlight } from './Highlight';
import { snippet } from '../lib/highlight';

function NoteCard({ item, query = '', onOpen, onPin, onToggleItem, onDone }) { const { colors: C, styles } = useTheme(); const body = toPlainText(item.body); return <Pressable style={({ pressed }) => [styles.note, pressed && styles.pressed]} onPress={onOpen}><View style={styles.noteTop}><View style={[styles.tagDot, { backgroundColor: item.tag === 'Work' ? C.tagWork : item.tag === 'Ideas' ? C.tagIdeas : item.tag === 'Learning' ? C.tagLearning : C.softGreen }]}><Text style={styles.tagDotText}>{item.tag[0]}</Text></View><View style={styles.noteCopy}><Text style={styles.noteTitle} numberOfLines={1}><Highlight text={item.title} query={query} /></Text>{!!body.trim() && <Text style={styles.noteBody} numberOfLines={2}><Highlight text={snippet(body, query)} query={query} /></Text>}{!!(body.trim() || !item.items?.length) && <Text style={styles.editorMetaText}>{countWords(body)}</Text>}{!!item.items?.length && <CardChecklist items={item.items} query={query} onToggle={onToggleItem} />}</View><Pressable hitSlop={10} onPress={onPin} accessibilityRole="button" accessibilityLabel={item.pinned ? 'Unpin note' : 'Pin note'}><Ionicons name={item.pinned ? 'star' : 'star-outline'} size={21} color={item.pinned ? C.gold : C.starOff} /></Pressable></View><View style={[styles.meta, onDone && styles.metaWrap]}><Text style={styles.metaTag}>{item.tag}</Text><Text style={styles.metaText}>{item.reminder !== 'No reminder' ? `◷ ${remindAtOf(item) === null ? item.reminder : formatReminder(item.remindAt)}` : formatWhen(item.updatedAtMs)}</Text>{onDone && <Pressable hitSlop={8} onPress={onDone} accessibilityRole="button" accessibilityLabel="Mark reminder done" style={({ pressed }) => [styles.done, pressed && styles.pressed]}><Ionicons name="checkmark" size={14} color={C.green} /><Text style={styles.doneText}>Done</Text></Pressable>}</View></Pressable>; }

export { NoteCard };
