import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../theme';
import { styles } from '../styles';

function SettingRow({ icon, title, subtitle, right }) { return <View style={styles.settingRow}><View style={styles.settingIcon}><Ionicons name={icon} size={20} color={C.green} /></View><View style={styles.settingCopy}><Text style={styles.settingTitle}>{title}</Text><Text style={styles.settingSubtitle}>{subtitle}</Text></View>{right}</View>; }

export { SettingRow };
