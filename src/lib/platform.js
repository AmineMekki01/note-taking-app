import { Alert, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

// Info-only message; same web/native split as confirm() below.
const notify = (title, message) => {
  if (Platform.OS === 'web') { window.alert(`${title}\n\n${message}`); return; }
  Alert.alert(title, message);
};

// One confirm path: Alert.alert is a no-op on react-native-web, so use window.confirm there.
// style 'default' for a confirm that destroys nothing; onCancel also runs when Android's dialog is dismissed.
const confirm = (title, message, confirmLabel, onConfirm, style = 'destructive', onCancel) => {
  if (Platform.OS === 'web') { if (window.confirm(`${title}\n\n${message}`)) onConfirm(); else onCancel?.(); return; }
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel', onPress: onCancel }, { text: confirmLabel, style, onPress: onConfirm }], { cancelable: true, onDismiss: onCancel });
};

// Web skips expo-clipboard: its fallback reports success even when nothing was copied.
const writeClipboard = text => Platform.OS === 'web' ? navigator.clipboard.writeText(text).then(() => true) : Clipboard.setStringAsync(text);

// Web downloads the file; native writes it to the cache and opens the share sheet (resolves once it closes, cancelled or not).
const shareFile = async (name, text) => {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    return;
  }
  const uri = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, text);
  await Sharing.shareAsync(uri, { mimeType: 'application/json', UTI: 'public.json' });
};

// Resolves the picked file's text, or null when cancelled. Native shows every file: Android often types .json as
// octet-stream, so a JSON filter would grey real backups out; readBackup rejects anything else.
const pickTextFile = async () => {
  const web = Platform.OS === 'web';
  const result = await DocumentPicker.getDocumentAsync({ type: web ? '.json,application/json' : '*/*', copyToCacheDirectory: true });
  if (result.canceled || !result.assets?.length) return null;
  return web ? result.assets[0].file.text() : FileSystem.readAsStringAsync(result.assets[0].uri);
};

export { notify, confirm, writeClipboard, shareFile, pickTextFile };
