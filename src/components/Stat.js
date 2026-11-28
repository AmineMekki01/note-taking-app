import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';

function Stat({ icon, value, label }) { const { colors: C, styles } = useTheme(); return <View style={styles.stat}><Ionicons name={icon} size={16} color={C.green} /><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>; }

export { Stat };
