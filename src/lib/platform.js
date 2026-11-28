import { Alert, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';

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

export { notify, confirm, writeClipboard };
