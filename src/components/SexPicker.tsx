import { Image, Pressable, View } from 'react-native';
import type { BabySex } from '@/data/types';
import { brandFor, useTheme } from '@/theme/theme';
import { brands } from '@/theme/tokens';
import { T } from './ui';

const OPTIONS: { value: BabySex | null; label: string }[] = [
  { value: 'girl', label: 'Girl' },
  { value: 'boy', label: 'Boy' },
  { value: null, label: 'Not set' },
];

/**
 * Girl / Boy / Not set. Picks the kangaroo and colors on this baby's screens; "Not set" keeps the
 * neutral Joey look. Each option shows its own color so the choice previews itself.
 */
export function SexPicker({ value, onChange, disabled }: { value: BabySex | null; onChange: (v: BabySex | null) => void; disabled?: boolean }) {
  const { c, look, dark } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Girl or boy" style={{ flexDirection: 'row', gap: 10 }}>
      {OPTIONS.map((o) => {
        const on = o.value === value;
        const b = brandFor(o.value, look);
        const accent = look === 'night' ? c.ink : brands[b.key][dark ? 'dark' : 'light'].primary;
        return (
          <Pressable
            key={o.label}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            style={{
              flex: 1,
              minHeight: 112,
              borderRadius: 20,
              borderWidth: on ? 3 : 1,
              borderColor: on ? accent : c.line,
              backgroundColor: on ? b.tint : c.surface,
              alignItems: 'center',
              justifyContent: 'flex-end',
              paddingBottom: 10,
              overflow: 'hidden',
              opacity: disabled && !on ? 0.5 : 1,
            }}
          >
            {b.face ? (
              <Image source={b.face} resizeMode="contain" style={{ width: 76, height: 64, opacity: look === 'night' ? 0.55 : 1 }} />
            ) : (
              <View style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
                <T size={34} weight="800" color={c.muted}>
                  ?
                </T>
              </View>
            )}
            <T size={15} weight="800" color={on ? accent : c.ink}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
