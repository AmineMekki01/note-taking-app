import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { confirm } from '../lib/platform';
import { TAG_COLOURS, colourName, tagNameError, noteCount } from '../lib/tags';

const FieldError = ({ text }) => text ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" aria-live="polite" style={useTheme().styles.reminderError}>{text}</Text> : null;

// Settings → Tags: add, rename, recolour and delete tags. Counts include archived notes, since delete affects them too.
function TagsSheet({ visible, tags, notes, onAdd, onUpdate, onDelete, onClose }) {
  const { colors: C, styles, scheme } = useTheme();
  const [name, setName] = useState('');
  const [addError, setAddError] = useState(null);
  const [colouring, setColouring] = useState(null); // the tag id whose colour row is open
  const [renaming, setRenaming] = useState(null); // { id, name, error }
  const addRef = useRef(null);
  const swatchRefs = useRef({});
  const focusAfterDelete = useRef(null); // a tag id, or 'add'

  useEffect(() => { if (!visible) { setName(''); setAddError(null); setColouring(null); setRenaming(null); } }, [visible]);
  useEffect(() => {
    const target = focusAfterDelete.current;
    focusAfterDelete.current = null;
    if (target) (target === 'add' ? addRef.current : swatchRefs.current[target])?.focus();
  }, [tags]);

  const add = () => {
    const error = tagNameError(name, tags);
    setAddError(error);
    if (error) return;
    onAdd(name);
    setName('');
    addRef.current?.focus();
  };
  const saveRename = () => {
    const error = tagNameError(renaming.name, tags, renaming.id);
    if (error) return setRenaming({ ...renaming, error });
    onUpdate(renaming.id, { name: renaming.name.trim() });
    setRenaming(null);
  };
  const remove = (tag, count) => confirm(`Delete tag "${tag.name}"?`, count ? `${noteCount(count)} will have no tag.` : 'No notes use it.', 'Delete', () => {
    const index = tags.indexOf(tag);
    focusAfterDelete.current = (tags[index + 1] ?? tags[index - 1])?.id ?? 'add';
    if (renaming?.id === tag.id) setRenaming(null);
    onDelete(tag.id);
  });
  // Escape (web) and Android back cancel a rename first.
  const requestClose = () => renaming ? setRenaming(null) : onClose();

  return <Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modal}><Pressable accessible={false} tabIndex={Platform.OS === 'web' ? null : -1} style={StyleSheet.absoluteFill} onPress={onClose} /><View style={styles.sheet}>
    <View style={styles.handle} />
    <View style={styles.modalHead}><Text style={styles.modalTitle}>Tags</Text><Pressable accessibilityRole="button" accessibilityLabel="Close tags" style={styles.closeButton} onPress={onClose}><Ionicons name="close" size={20} color={C.ink} /></Pressable></View>
    <View style={styles.tagAddRow}>
      <TextInput ref={addRef} value={name} onChangeText={text => { setName(text); setAddError(null); }} onSubmitEditing={add} blurOnSubmit={false} returnKeyType="done" maxLength={24} placeholder="New tag name" accessibilityLabel="New tag name" placeholderTextColor={C.muted} keyboardAppearance={scheme} style={styles.tagField} />
      <Pressable accessibilityRole="button" accessibilityLabel="Add tag" style={[styles.save, styles.tagAddButton]} onPress={add}><Text style={styles.saveText}>Add</Text></Pressable>
    </View>
    <FieldError text={addError} />
    {!tags.length && <Text style={[styles.settingSubtitle, styles.tagEmpty]}>No tags yet. Add one to group your notes.</Text>}
    <ScrollView style={styles.sortList} keyboardShouldPersistTaps="handled">{tags.map(tag => {
      const count = notes.filter(n => n.tagId === tag.id).length;
      const editing = renaming?.id === tag.id;
      return <View key={tag.id}>
        <View style={styles.tagRow}>
          <Pressable ref={el => { swatchRefs.current[tag.id] = el; }} accessibilityRole="button" accessibilityLabel={`Colour for ${tag.name}, ${colourName(tag.color)}`} aria-expanded={colouring === tag.id} hitSlop={8} style={[styles.swatch, { backgroundColor: C[tag.color] ?? C.softGreen }]} onPress={() => setColouring(colouring === tag.id ? null : tag.id)} />
          {editing ? <>
            <View style={styles.tagCopy}>
              <TextInput autoFocus selectTextOnFocus value={renaming.name} onChangeText={text => setRenaming({ ...renaming, name: text, error: null })} onSubmitEditing={saveRename} returnKeyType="done" maxLength={24} accessibilityLabel="Tag name" placeholder="Tag name" placeholderTextColor={C.muted} keyboardAppearance={scheme} style={styles.tagField} />
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Save name" style={styles.textButton} onPress={saveRename}><Text style={styles.duplicateText}>Save</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel rename" style={styles.textButton} onPress={() => setRenaming(null)}><Text style={styles.archiveText}>Cancel</Text></Pressable>
          </> : <>
            <View style={styles.tagCopy}><Text numberOfLines={1} style={styles.settingTitle}>{tag.name}</Text><Text style={styles.settingSubtitle}>{noteCount(count)}</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Rename ${tag.name}`} style={styles.iconButton} onPress={() => setRenaming({ id: tag.id, name: tag.name, error: null })}><Ionicons name="pencil-outline" size={18} color={C.ink} /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${tag.name}`} style={styles.iconButton} onPress={() => remove(tag, count)}><Ionicons name="trash-outline" size={18} color={C.red} /></Pressable>
          </>}
        </View>
        {editing && <FieldError text={renaming.error} />}
        {colouring === tag.id && <View accessibilityRole="radiogroup" accessibilityLabel={`Colour for ${tag.name}`} style={styles.swatchRow}>{TAG_COLOURS.map(([key, label]) => <Pressable key={key} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: tag.color === key }} aria-checked={tag.color === key} style={[styles.swatchOption, { backgroundColor: C[key] }, tag.color === key && styles.swatchOn]} onPress={() => { onUpdate(tag.id, { color: key }); setColouring(null); swatchRefs.current[tag.id]?.focus(); }}>{tag.color === key && <Ionicons name="checkmark" size={16} color={C.ink} />}</Pressable>)}</View>}
      </View>;
    })}</ScrollView>
  </View></KeyboardAvoidingView></Modal>;
}

export { TagsSheet };
