import React from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { parse } from '../lib/markdown';

const SAFE = /^(https?|mailto):/i;
const web = Platform.OS === 'web';

// Read-only render of parse(md). A link's onPress also stops the click, so tapping it doesn't reach the parent's tap-to-edit.
// [[Title]]: findNote(title) → note or null; onNoteLink(title, note) runs on tap, or Enter on web (an <a> without href gets no tab stop or Enter of its own).
function Markdown({ md, findNote, onNoteLink }) {
  const { styles } = useTheme();
  const spans = list => list.map((s, i) => {
    const style = [s.bold && styles.mdBold, s.italic && styles.mdItalic];
    if (s.noteLink && onNoteLink) {
      const target = findNote(s.text);
      const open = () => onNoteLink(s.text, target);
      return <Text key={i} style={[style, target ? styles.mdLink : styles.mdNoteMissing]} accessibilityRole="link" accessibilityLabel={`${target ? 'Open' : 'Create'} note "${s.text}"`} tabIndex={web ? 0 : undefined} onKeyDown={web ? e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); open(); } } : undefined} onPress={open}>{s.text}</Text>;
    }
    if (!s.url || !SAFE.test(s.url)) return <Text key={i} style={style}>{s.text}</Text>;
    return <Text key={i} style={[style, styles.mdLink]} accessibilityRole="link" accessibilityLabel={s.text} href={web ? s.url : undefined} hrefAttrs={web ? { target: '_blank', rel: 'noopener noreferrer' } : undefined} onPress={() => { if (!web) Linking.openURL(s.url); }}>{s.text}</Text>;
  });
  return parse(md).map((b, i) => {
    if (b.type === 'heading') return <Text key={i} role="heading" aria-level={b.level} style={[styles.mdText, styles[`mdHeading${b.level}`], i > 0 && styles.mdHeadingGap]}>{spans(b.spans)}</Text>;
    if (b.type === 'paragraph') return <Text key={i} style={styles.mdText}>{spans(b.spans)}</Text>;
    return <View key={i} style={styles.mdList}>{b.items.map((item, n) => <View key={n} style={styles.mdRow}><Text style={[styles.mdText, styles.mdMarker]}>{b.type === 'bullet' ? '•' : `${n + 1}.`}</Text><Text style={[styles.mdText, styles.mdItem]}>{spans(item)}</Text></View>)}</View>;
  });
}

export { Markdown };
