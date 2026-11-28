import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: false, shouldSetBadge: false }) });

// from: one shared clock lets callers compare labels without ms drift.
const reminderDate = (label, from = Date.now()) => {
  const d = new Date(from);
  if (label === 'Later today') d.setHours(d.getHours() + 3);
  else if (label === 'Tomorrow morning') { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); }
  else if (label === 'Next week') { d.setDate(d.getDate() + 7); d.setHours(9, 0, 0, 0); }
  else return null;
  return d;
};

const cancelReminder = id => id ? Notifications.cancelScheduledNotificationAsync(id).catch(() => {}) : Promise.resolve();

// Replaces any existing notification for the note; returns the new id (or undefined if none scheduled).
const scheduleReminder = async (note, enabled) => {
  await cancelReminder(note.notificationId);
  // Past times are skipped: an unchanged passed reminder can still be saved with an edited body.
  if (!enabled || !(note.remindAt > Date.now())) return undefined;
  const date = new Date(note.remindAt);
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') return undefined;
    return await Notifications.scheduleNotificationAsync({ content: { title: note.title, body: note.body }, trigger: { date } });
  } catch (_) { return undefined; }
};

export { reminderDate, cancelReminder, scheduleReminder };
