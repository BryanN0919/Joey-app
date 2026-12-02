import { Platform, Pressable, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useApp } from '@/data/AppState';
import { formatClock, formatShortDate, startOfDay } from '@/lib/time';
import { useTheme } from '@/theme/theme';
import { T } from './ui';

type Props = {
  label: string;
  value: number;
  onChange: (t: number) => void;
  mode?: 'datetime' | 'date' | 'time';
  maximum?: number;
  last?: boolean;
};

/** A labelled row with the platform's own picker: compact inline picker on iOS, dialogs on Android. */
export function TimeField({ label, value, onChange, mode = 'datetime', maximum, last }: Props) {
  const { c, night } = useTheme();
  const { settings } = useApp();
  const date = new Date(value);
  const max = maximum !== undefined ? new Date(maximum) : undefined;

  const shown =
    mode === 'date'
      ? formatShortDate(value)
      : mode === 'time'
        ? formatClock(value, settings.use24h)
        : `${startOfDay(value) === startOfDay(Date.now()) ? 'Today' : formatShortDate(value)}, ${formatClock(value, settings.use24h)}`;

  const openAndroid = () => {
    const pickTime = (base: Date) =>
      DateTimePickerAndroid.open({
        value: base,
        mode: 'time',
        is24Hour: settings.use24h,
        onValueChange: (_e, d) => onChange(d.getTime()),
      });
    if (mode === 'time') return pickTime(date);
    DateTimePickerAndroid.open({
      value: date,
      mode: 'date',
      maximumDate: max,
      onValueChange: (_e, d) => {
        const merged = new Date(d);
        merged.setHours(date.getHours(), date.getMinutes(), 0, 0);
        if (mode === 'date') onChange(merged.getTime());
        else pickTime(merged);
      },
    });
  };

  return (
    <View
      style={{
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.line,
      }}
    >
      <T size={15}>{label}</T>
      {Platform.OS === 'ios' ? (
        <DateTimePicker
          value={date}
          mode={mode}
          display="compact"
          maximumDate={max}
          themeVariant={night ? 'dark' : 'light'}
          accentColor={c.primary}
          onValueChange={(_e, d) => onChange(d.getTime())}
          accessibilityLabel={label}
        />
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${shown}. Change`} onPress={openAndroid} style={{ minHeight: 44, justifyContent: 'center' }}>
          <T size={15} weight="800" color={night ? c.ink : c.primary}>
            {shown}
          </T>
        </Pressable>
      )}
    </View>
  );
}
