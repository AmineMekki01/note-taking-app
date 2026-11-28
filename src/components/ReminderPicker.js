import React, { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

// iOS: inline datetime picker under the chips while visible. Android: each new `request` opens the date dialog,
// then the time dialog; onPick only runs once both are set, so cancelling leaves the editor as it was.
function ReminderPicker({ visible, request, value, onPick }) {
  const first = useRef(true);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    if (first.current) { first.current = false; return; }
    const start = new Date(value ?? Date.now());
    DateTimePickerAndroid.open({ value: start, mode: 'date', minimumDate: new Date(), onChange: (event, date) => {
      if (event.type !== 'set') return;
      DateTimePickerAndroid.open({ value: date, mode: 'time', onChange: (e, time) => { if (e.type === 'set') onPick(time.getTime()); } });
    } });
  }, [request]);
  if (Platform.OS === 'android' || !visible) return null;
  return <DateTimePicker value={new Date(value ?? Date.now())} mode="datetime" display="inline" minimumDate={new Date()} onChange={(_, date) => date && onPick(date.getTime())} />;
}

export { ReminderPicker };
