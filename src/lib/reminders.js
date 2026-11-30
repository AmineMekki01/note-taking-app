import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { toPlainText } from './markdown';

// Web has no local notifications. e2e specs stand in for the native module with window.__morrowNotifications.
const N = globalThis.__morrowNotifications ?? (Platform.OS === 'web' ? null : Notifications);
// Every Notifications call goes through here: unavailable or throwing gives the fallback.
const call = async (name, args = [], fallback) => { try { return N ? await N[name](...args) : fallback; } catch (_) { return fallback; } };

call('setNotificationHandler', [{ handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: false, shouldSetBadge: false }) }]);

// from: one shared clock lets callers compare labels without ms drift.
const reminderDate = (label, from = Date.now()) => {
  const d = new Date(from);
  if (label === 'Later today') d.setHours(d.getHours() + 3);
  else if (label === 'Tomorrow morning') { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); }
  else if (label === 'Next week') { d.setDate(d.getDate() + 7); d.setHours(9, 0, 0, 0); }
  else return null;
  return d;
};

// 'granted' | 'denied' | 'undetermined', or null where notifications are unavailable (web).
const permissionStatus = () => call('getPermissionsAsync', [], null).then(r => r?.status ?? null);
// Only prompts while undetermined; otherwise resolves to the current status.
const requestPermission = () => call('requestPermissionsAsync', [], null).then(r => r?.status ?? null);

const cancelReminder = id => id ? call('cancelScheduledNotificationAsync', [id]) : Promise.resolve();
const cancelAllReminders = () => call('cancelAllScheduledNotificationsAsync');

// A locked note never shows its title or text.
const reminderContent = note => {
  const data = { noteId: note.id };
  if (note.locked) return { title: 'Locked note', data };
  const text = toPlainText(note.body ?? '').replace(/\s+/g, ' ').trim();
  const body = text.length > 100 ? `${text.slice(0, 99).trimEnd()}…` : text;
  return { title: note.title.trim() || 'Untitled', ...(body && { body }), data };
};

// Replaces any existing notification for the note; returns the new id (or undefined if none scheduled).
// allowed: the Settings toggle is on and permission is granted.
const scheduleReminder = async (note, allowed) => {
  await cancelReminder(note.notificationId);
  // Past times are skipped: an unchanged passed reminder can still be saved with an edited body.
  if (!allowed || note.archived || !(note.remindAt > Date.now())) return undefined;
  return call('scheduleNotificationAsync', [{ content: reminderContent(note), trigger: { date: new Date(note.remindAt) } }]);
};

// Calls onNoteId once per tapped notification: warm taps and the tap that cold-started the app.
const onReminderTap = onNoteId => {
  const seen = new Set();
  const handle = response => {
    const key = response?.notification?.request?.identifier;
    const noteId = response?.notification?.request?.content?.data?.noteId;
    if (!noteId || seen.has(key)) return;
    seen.add(key);
    onNoteId(noteId);
  };
  call('getLastNotificationResponseAsync', [], null).then(handle);
  let sub = null, removed = false;
  call('addNotificationResponseReceivedListener', [handle], null).then(s => { if (removed) s?.remove(); else sub = s; });
  return () => { removed = true; sub?.remove(); };
};

export { reminderDate, permissionStatus, requestPermission, cancelReminder, cancelAllReminders, reminderContent, scheduleReminder, onReminderTap };
