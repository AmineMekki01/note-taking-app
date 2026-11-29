import { useEffect, useState } from 'react';
import * as Notifications from 'expo-notifications';

// Prefs state. useNotes hydrates it with load() and saves it, since loading and corruption cover both keys.
export function usePrefs() {
  const [notifications, setNotifications] = useState(true);
  const [theme, setTheme] = useState('System');
  const [sort, setSort] = useState('Newest');
  const [loaded, setLoaded] = useState(false);

  // ponytail: turning this back on doesn't reschedule existing reminders, only new saves do.
  useEffect(() => { if (loaded && !notifications) Notifications.cancelAllScheduledNotificationsAsync().catch(() => {}); }, [notifications, loaded]);

  const apply = prefs => { setNotifications(prefs.notifications); setTheme(prefs.theme); setSort(prefs.sort); };
  // prefs is null when nothing readable was saved: keep the defaults.
  const load = prefs => { if (prefs) apply(prefs); setLoaded(true); };
  const resetPrefs = () => apply({ notifications: true, theme: 'System', sort: 'Newest' });

  return { notifications, setNotifications, theme, setTheme, sort, setSort, load, resetPrefs };
}
