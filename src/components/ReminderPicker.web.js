import React from 'react';
import { useTheme } from '../theme';

const pad = n => String(n).padStart(2, '0');
// datetime-local works in local time with no zone: 'YYYY-MM-DDTHH:MM'.
const toLocal = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// Inline input under the REMIND ME chips while 'Pick date & time' is selected. onPick gets epoch ms, or null when cleared.
function ReminderPicker({ visible, value, onPick }) {
  const { colors: C } = useTheme();
  if (!visible) return null;
  return <input type="datetime-local" aria-label="Reminder date and time" min={toLocal(Date.now())} value={value ? toLocal(value) : ''}
    onChange={e => onPick(e.target.value ? new Date(e.target.value).getTime() : null)}
    style={{ boxSizing: 'border-box', width: '100%', marginTop: 8, border: `1px solid ${C.line}`, borderRadius: 9, padding: '8px 11px', color: C.ink, backgroundColor: C.surface, fontSize: 15, fontFamily: 'inherit' }} />;
}

export { ReminderPicker };
