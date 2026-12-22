import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Icon } from '@/components/Icon';
import { T } from '@/components/ui';
import { useLiveQuery } from '@/data/hooks';
import { getSleepPlan } from '@/data/repo';
import { useTheme } from '@/theme/theme';

/** The baby's sleep plan, kept current as it changes. undefined while loading, null when there is none. */
export function useSleepPlan(babyId: string) {
  return useLiveQuery((d) => getSleepPlan(d, babyId), ['settings'], [babyId]);
}

/** A large answer card for the questionnaire and check-ins. */
export function PlanOption({ label, hint, selected, onPress }: { label: string; hint?: string; selected: boolean; onPress: () => void }) {
  const { c, cat, dark } = useTheme();
  const k = cat('sleep');
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => ({
        minHeight: 56,
        borderRadius: 18,
        paddingHorizontal: 16,
        paddingVertical: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: selected ? k.tile : c.surface,
        borderWidth: 2,
        borderColor: selected ? k.icon : c.line,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T size={16} weight="800" color={selected ? k.ink : c.ink}>
          {label}
        </T>
        {hint ? (
          <T size={13} muted style={{ lineHeight: 18 }}>
            {hint}
          </T>
        ) : null}
      </View>
      <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: selected ? k.icon : c.chipOff, backgroundColor: selected ? k.icon : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {selected ? <Icon name="check" size={14} color={dark ? '#0E0A08' : '#FFFFFF'} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}
