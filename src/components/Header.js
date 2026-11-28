import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../theme';

function Header({ tab, activeCount }) { const { styles } = useTheme(); const hour = new Date().getHours(); const title = tab === 'Today' ? (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening') : tab === 'Notes' ? `Notes · ${activeCount}` : tab; return <View style={styles.header}><View><Text style={styles.eyebrow}>{tab === 'Today' ? new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }).replace(',', ' ·').toUpperCase() : `${activeCount} ${activeCount === 1 ? 'THOUGHT' : 'THOUGHTS'} IN YOUR SPACE`}</Text><Text style={styles.greeting}>{title}</Text></View><View style={styles.avatar}><Text style={styles.avatarText}>JD</Text></View></View>; }

export { Header };
