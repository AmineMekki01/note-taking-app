import { useState } from 'react';

// Prefs state. useNotes hydrates it with load() and saves it, since loading and corruption cover both keys.
export function usePrefs() {
  const [notifications, setNotifications] = useState(true);
  const [theme, setTheme] = useState('System');
  const [sort, setSort] = useState('Newest');

  const apply = prefs => { setNotifications(prefs.notifications); setTheme(prefs.theme); setSort(prefs.sort); };
  // prefs is null when nothing readable was saved: keep the defaults.
  const load = prefs => { if (prefs) apply(prefs); };
  const resetPrefs = () => apply({ notifications: true, theme: 'System', sort: 'Newest' });

  return { notifications, setNotifications, theme, setTheme, sort, setSort, load, resetPrefs };
}
