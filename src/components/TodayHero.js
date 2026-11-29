import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { remindAtOf, formatReminder } from '../lib/notes';

function TodayHero({ nextReminder, tagName, onNew }) { const { colors: C, styles } = useTheme(); return <View style={styles.hero}><View style={styles.heroTop}><View style={styles.heroIcon}><Ionicons name={nextReminder ? 'alarm-outline' : 'sparkles-outline'} size={20} color={C.green} /></View><Text style={styles.heroEyebrow}>{nextReminder ? 'NEXT REMINDER' : 'A FRESH PAGE'}</Text></View><Text style={styles.heroTitle}>{nextReminder ? nextReminder.title : 'Capture what matters.'}</Text><Text style={styles.heroCopy}>{nextReminder ? `${remindAtOf(nextReminder) === null ? nextReminder.reminder : formatReminder(nextReminder.remindAt)}${tagName ? ` · ${tagName}` : ''}` : 'A small thought now can be a gift to your future self.'}</Text><Pressable onPress={onNew} style={styles.heroButton}><Text style={styles.heroButtonText}>New note</Text><Ionicons name="arrow-forward" size={16} color={C.green} /></Pressable></View>; }

export { TodayHero };
