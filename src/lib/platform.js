import { Alert, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

// Info-only message; same web/native split as confirm() below.
const notify = (title, message) => {
  if (Platform.OS === 'web') { window.alert(`${title}\n\n${message}`); return; }
  Alert.alert(title, message);
};

// One confirm path: Alert.alert is a no-op on react-native-web, so use window.confirm there.
const confirm = (title, message, confirmLabel, onConfirm) => {
  if (Platform.OS === 'web') { if (window.confirm(`${title}\n\n${message}`)) onConfirm(); return; }
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: confirmLabel, style: 'destructive', onPress: onConfirm }]);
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

export { notify, confirm, writeClipboard, shareFile };
