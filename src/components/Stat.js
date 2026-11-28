import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../theme';
import { styles } from '../styles';

function Stat({ icon, value, label }) { return <View style={styles.stat}><Ionicons name={icon} size={16} color={C.green} /><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>; }

export { Stat };
