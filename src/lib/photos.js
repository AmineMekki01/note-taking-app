import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { newId } from './notes';

const web = Platform.OS === 'web';
const DIR = `${FileSystem.documentDirectory}photos/`;
const fileFor = id => `${DIR}${id}.jpg`;

// source: 'camera' | 'library'; onCopying runs once an image is picked. Resolves { photo } | { denied: true } | {} (cancelled); rejects when picking or copying fails.
// Web never resolves on cancel (the file input fires no event), so callers must not hold state across the picker.
const pickPhoto = async (source, onCopying) => {
  const camera = source === 'camera';
  // Web has no permission step; skipping it keeps the file input inside the tap's user activation.
  if (!web) { const { granted } = await (camera ? ImagePicker.requestCameraPermissionsAsync() : ImagePicker.requestMediaLibraryPermissionsAsync()); if (!granted) return { denied: true }; }
  const options = { mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.7, allowsEditing: false };
  const result = await (camera ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  if (result.canceled || !result.assets?.length) return {};
  const { uri, width, height } = result.assets[0];
  if (!width) throw new Error('not an image'); // web: a file that doesn't decode as an image (picker set to 'All files')
  const id = newId();
  // shortcut: web keeps photos as data URIs in localStorage (~5MB cap), move to IndexedDB if web becomes a real target
  if (web) return { photo: { id, uri, width, height } };
  onCopying();
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
  await FileSystem.copyAsync({ from: uri, to: fileFor(id) });
  return { photo: { id, uri: fileFor(id), width, height } };
};

// Never rejects: a file that is already gone is fine.
const deletePhotos = photos => web ? Promise.resolve() : Promise.all((photos ?? []).map(p => FileSystem.deleteAsync(p.uri, { idempotent: true }).catch(() => {})));

// Duplicate: the copy gets its own files, so removing a photo from one note leaves the other's alone.
const copyPhotos = photos => Promise.all((photos ?? []).map(async p => {
  const id = newId();
  if (web) return { ...p, id };
  await FileSystem.copyAsync({ from: p.uri, to: fileFor(id) }).catch(() => {}); // a missing original stays missing: the tile shows it unavailable
  return { ...p, id, uri: fileFor(id) };
}));

// Reset: the whole folder, so orphans from crashes or discarded sessions go too. pickPhoto recreates it.
const deleteAllPhotos = () => web ? Promise.resolve() : FileSystem.deleteAsync(DIR, { idempotent: true }).catch(() => {});

// Backup: the photo's bytes as base64 (web: the data URI's payload). Rejects when the file is gone.
const photoBase64 = p => web ? Promise.resolve(p.uri.slice(p.uri.indexOf(',') + 1)) : FileSystem.readAsStringAsync(p.uri, { encoding: FileSystem.EncodingType.Base64 });

// Import: a backup photo ({ ..., dataBase64 }) back to a file of its own, under a new id so no existing file is overwritten
// (web: a data URI, image type kept from the backup's uri). Rejects when the write fails.
const restorePhoto = async ({ uri, width, height, dataBase64 }) => {
  const id = newId();
  if (web) return { id, uri: `${/^data:image\/[\w.+-]+;base64,/.exec(uri)?.[0] ?? 'data:image/jpeg;base64,'}${dataBase64}`, width, height };
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
  await FileSystem.writeAsStringAsync(fileFor(id), dataBase64, { encoding: FileSystem.EncodingType.Base64 });
  return { id, uri: fileFor(id), width, height };
};

export { pickPhoto, deletePhotos, copyPhotos, deleteAllPhotos, photoBase64, restorePhoto };
