import React, { useEffect, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '../theme';

// In-sheet overlay, not confirm(): window.confirm can't show these button labels.
function DiscardPrompt({ onKeep, onDiscard }) { const { styles } = useTheme(); const keepRef = useRef(null); useEffect(() => { keepRef.current?.focus(); }, []); return <View style={styles.discardScrim}><View role="alertdialog" aria-label="Discard changes?" accessibilityViewIsModal style={styles.discardCard}><Text style={styles.discardTitle}>Discard changes?</Text><View style={styles.discardRow}><Pressable ref={keepRef} accessibilityRole="button" accessibilityLabel="Keep editing" style={[styles.discardButton, styles.keepButton]} onPress={onKeep}><Text style={styles.keepText}>Keep editing</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Discard" style={[styles.discardButton, styles.dropButton]} onPress={onDiscard}><Text style={styles.saveText}>Discard</Text></Pressable></View></View></View>; }

export { DiscardPrompt };
