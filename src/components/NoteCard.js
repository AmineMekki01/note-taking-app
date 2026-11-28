import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../theme';
import { formatWhen, countWords } from '../lib/notes';
import { styles } from '../styles';
import { CardChecklist } from './CardChecklist';

function NoteCard({ item, onOpen, onPin, onToggleItem, onDone }) { return <Pressable style={({ pressed }) => [styles.note, pressed && styles.pressed]} onPress={onOpen}><View style={styles.noteTop}><View style={[styles.tagDot, { backgroundColor: item.tag === 'Work' ? '#CFE6F8' : item.tag === 'Ideas' ? '#F3D8E8' : item.tag === 'Learning' ? '#F8E5B7' : C.softGreen }]}><Text style={styles.tagDotText}>{item.tag[0]}</Text></View><View style={styles.noteCopy}><Text style={styles.noteTitle} numberOfLines={1}>{item.title}</Text>{!!item.body && <Text style={styles.noteBody} numberOfLines={2}>{item.body}</Text>}{!!(item.body || !item.items?.length) && <Text style={styles.editorMetaText}>{countWords(item.body)}</Text>}{!!item.items?.length && <CardChecklist items={item.items} onToggle={onToggleItem} />}</View><Pressable hitSlop={10} onPress={onPin} accessibilityRole="button" accessibilityLabel={item.pinned ? 'Unpin note' : 'Pin note'}><Ionicons name={item.pinned ? 'star' : 'star-outline'} size={21} color={item.pinned ? C.gold : '#ACB7AF'} /></Pressable></View><View style={[styles.meta, onDone && styles.metaWrap]}><Text style={styles.metaTag}>{item.tag}</Text><Text style={styles.metaText}>{item.reminder !== 'No reminder' ? `◷ ${item.reminder}` : formatWhen(item.updatedAtMs)}</Text>{onDone && <Pressable hitSlop={8} onPress={onDone} accessibilityRole="button" accessibilityLabel="Mark reminder done" style={({ pressed }) => [styles.done, pressed && styles.pressed]}><Ionicons name="checkmark" size={14} color={C.green} /><Text style={styles.doneText}>Done</Text></Pressable>}</View></Pressable>; }

export { NoteCard };
