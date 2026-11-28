import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C, TAGS } from '../theme';
import { styles } from '../styles';
import { SortSheet } from './SortSheet';

function Filters({ filter, setFilter, sort, setSort, pinnedFirst, setPinnedFirst, pinnedCount, counts }) { const [picking, setPicking] = useState(false); return <><View style={styles.filterRow}>{['All', ...TAGS].map(item => <Pressable key={item} accessibilityRole="button" accessibilityLabel={`${item} ${counts[item]} notes`} style={[styles.filterChip, filter === item && styles.filterActive]} onPress={() => setFilter(item)}><Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item}</Text><Text style={[styles.filterCount, filter === item && styles.filterCountActive]}>{counts[item]}</Text></Pressable>)}</View><View style={styles.sortBar}><Pressable accessibilityRole="button" accessibilityLabel={`Sort notes, currently ${sort}`} style={styles.sortRow} onPress={() => setPicking(true)}><Ionicons name="swap-vertical" size={15} color={C.muted} /><Text style={styles.sortText}>Sorted by {sort}</Text></Pressable><Pressable accessibilityRole="switch" accessibilityLabel={`Pinned first, ${pinnedCount} pinned`} accessibilityState={{ checked: pinnedFirst }} aria-checked={pinnedFirst} style={[styles.filterChip, styles.pinChip, pinnedFirst && styles.pinChipOn]} onPress={() => setPinnedFirst(v => !v)}><Ionicons name={pinnedFirst ? 'star' : 'star-outline'} size={13} color={(pinnedFirst ? styles.pinTextOn : styles.pinText).color} /><Text style={[styles.filterText, styles.pinText, pinnedFirst && styles.pinTextOn]}>Pinned first</Text><Text style={[styles.filterCount, styles.pinText, pinnedFirst && styles.pinTextOn]}>{pinnedCount}</Text></Pressable></View><SortSheet visible={picking} sort={sort} onPick={name => { setSort(name); setPicking(false); }} onClose={() => setPicking(false)} /></>; }

export { Filters };
