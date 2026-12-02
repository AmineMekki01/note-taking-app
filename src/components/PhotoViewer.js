import React, { useEffect, useRef } from 'react';
import { Image, Modal, Pressable, SafeAreaView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';

// Full screen and black in every theme, so photos read true. index is the photo shown, null when closed.
// Esc, Android back and ✕ close only this: RNW sends Escape to the topmost Modal only.
function PhotoViewer({ photos, index, onClose, onDismiss, onRemove }) {
  const { styles } = useTheme();
  const closeRef = useRef(null);
  const photo = index === null ? null : photos[index];
  useEffect(() => { if (photo) closeRef.current?.focus?.(); }, [!!photo]);
  return <Modal visible={!!photo} transparent animationType="fade" onRequestClose={onClose} onDismiss={onDismiss}>
    <SafeAreaView style={styles.viewer}>
      <View style={styles.viewerBar}>
        <Pressable ref={closeRef} accessibilityRole="button" accessibilityLabel="Close photo" onPress={onClose} style={styles.viewerButton}><Ionicons name="close" size={22} color="#FFFFFF" /></Pressable>
        {photos.length > 1 && <Text style={styles.viewerCount}>{`${index + 1} of ${photos.length}`}</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel="Remove photo" onPress={() => onRemove(photo)} style={styles.viewerButton}><Ionicons name="trash-outline" size={22} color="#FFFFFF" /></Pressable>
      </View>
      {photo && <Image source={{ uri: photo.uri }} resizeMode="contain" accessibilityLabel={`Photo ${index + 1} of ${photos.length}`} style={styles.viewerImage} />}
    </SafeAreaView>
  </Modal>;
}

export { PhotoViewer };
