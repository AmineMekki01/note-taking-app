import React from 'react';
import { Platform, Text } from 'react-native';
import { useTheme } from '../theme';
import { segments } from '../lib/highlight';

// Children for an existing <Text>, so numberOfLines still clips. RNW 0.19 has no <mark>, but passes role="mark" through as an ARIA role.
function Highlight({ text, query }) {
  const { styles } = useTheme();
  return segments(text, query).map((s, i) => s.match ? <Text key={i} role={Platform.OS === 'web' ? 'mark' : undefined} style={styles.mark}>{s.text}</Text> : s.text);
}

export { Highlight };
