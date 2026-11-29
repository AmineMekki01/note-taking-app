import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';

function SettingRow({ icon, title, subtitle, right, children }) { const { colors: C, styles } = useTheme(); return <View style={styles.settingRow}><View style={styles.settingIcon}><Ionicons name={icon} size={20} color={C.green} /></View><View style={styles.settingCopy}><Text style={styles.settingTitle}>{title}</Text><Text style={styles.settingSubtitle}>{subtitle}</Text>{children}</View>{right}</View>; }

export { SettingRow };
