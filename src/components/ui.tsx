import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { fonts, radius, touch, type Weight } from '@/theme/tokens';
import { useTheme } from '@/theme/theme';
import { Icon, type IconName } from './Icon';

// ---------- text ----------

type TProps = {
  children: ReactNode;
  size?: number;
  weight?: Weight;
  color?: string;
  muted?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  upper?: boolean;
};

export function T({ children, size = 16, weight = '700', color, muted, style, numberOfLines, upper }: TProps) {
  const { c } = useTheme();
  return (
    <Text
      numberOfLines={numberOfLines}
      maxFontSizeMultiplier={2}
      style={[
        {
          fontFamily: fonts[weight],
          fontSize: size,
          lineHeight: Math.round(size * 1.3),
          color: color ?? (muted ? c.muted : c.ink),
        },
        upper && { textTransform: 'uppercase', letterSpacing: 0.6 },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <T size={13} weight="800" muted upper>
      {children}
    </T>
  );
}

// ---------- layout ----------

export function Screen({ children, scroll = true, bottomPad = 120 }: { children: ReactNode; scroll?: boolean; bottomPad?: number }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const pad = { paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: bottomPad, gap: 14 };
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: c.ground }, pad]}>{children}</View>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.ground }} contentContainerStyle={pad} contentInsetAdjustmentBehavior="never">
      {children}
    </ScrollView>
  );
}

export function Card({ children, style, tint }: { children: ReactNode; style?: StyleProp<ViewStyle>; tint?: string }) {
  const { c } = useTheme();
  return (
    <View
      style={[
        { backgroundColor: tint ?? c.surface, borderRadius: radius.card, padding: 16, borderWidth: tint ? 0 : 1, borderColor: c.line },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Row({ children, style, gap = 8 }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

// ---------- buttons ----------

type BtnProps = Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  icon?: IconName;
  color?: string;
  textColor?: string;
  variant?: 'solid' | 'outline' | 'ghost';
  big?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, icon, color, textColor, variant = 'solid', big, style, onPress, ...rest }: BtnProps) {
  const { c } = useTheme();
  const bg = color ?? c.primary;
  const fg = textColor ?? (variant === 'solid' ? c.onPrimary : bg);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={(e) => {
        Haptics.selectionAsync().catch(() => {});
        onPress?.(e);
      }}
      style={({ pressed }) => [
        {
          minHeight: big ? touch.primary : touch.min,
          paddingHorizontal: 18,
          borderRadius: radius.button,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          backgroundColor: variant === 'solid' ? bg : 'transparent',
          borderWidth: variant === 'outline' ? 2 : 0,
          borderColor: bg,
          opacity: pressed ? 0.85 : rest.disabled ? 0.5 : 1,
        },
        style,
      ]}
      {...rest}
    >
      {icon ? <Icon name={icon} size={18} color={fg} strokeWidth={2.4} /> : null}
      <T size={big ? 17 : 15} weight="800" color={fg}>
        {label}
      </T>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, color }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.line,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Icon name={icon} size={20} color={color ?? c.primary} strokeWidth={2.2} />
    </Pressable>
  );
}

// ---------- choices ----------

export function Chip({ label, selected, onPress, color }: { label: string; selected: boolean; onPress: () => void; color: string }) {
  const { c, dark } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={{
        minHeight: 44,
        paddingHorizontal: 16,
        borderRadius: 22,
        justifyContent: 'center',
        backgroundColor: selected ? color : c.surface,
        borderWidth: selected ? 0 : 1,
        borderColor: c.chipOff,
      }}
    >
      <T size={14} weight={selected ? '800' : '700'} color={selected ? (dark ? '#0E0A08' : '#FFFFFF') : c.ink}>
        {label}
      </T>
    </Pressable>
  );
}

export function ChipGroup<V extends string>({
  options,
  value,
  onChange,
  color,
  allowNone = true,
}: {
  options: { value: V; label: string }[];
  value: V | undefined;
  onChange: (v: V | undefined) => void;
  color: string;
  allowNone?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => (
        <Chip
          key={o.value}
          label={o.label}
          color={color}
          selected={value === o.value}
          onPress={() => onChange(value === o.value && allowNone ? undefined : o.value)}
        />
      ))}
    </View>
  );
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
}) {
  const { c, dark } = useTheme();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: c.segmentTrack, borderRadius: 16, padding: 4 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{ flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? (dark ? c.chipOff : c.surface) : 'transparent' }}
          >
            <T size={15} weight="800">
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------- form rows ----------

export function ToggleRow({ label, value, onChange, color, last }: { label: string; value: boolean; onChange: (v: boolean) => void; color: string; last?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>
      <T size={15}>{label}</T>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: color, false: c.chipOff }} thumbColor="#FFFFFF" accessibilityLabel={label} />
    </View>
  );
}

export function NotesField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <SectionLabel>Notes</SectionLabel>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="Anything to remember?"
        placeholderTextColor={c.muted}
        multiline
        accessibilityLabel="Notes"
        style={{
          minHeight: 72,
          borderWidth: 1,
          borderColor: c.chipOff,
          borderRadius: radius.input,
          paddingHorizontal: 14,
          paddingVertical: 12,
          fontFamily: fonts['600'],
          fontSize: 15,
          color: c.ink,
          backgroundColor: c.surface,
          textAlignVertical: 'top',
        }}
      />
    </View>
  );
}

export function Stepper({
  value,
  label,
  onMinus,
  onPlus,
  color,
}: {
  value: string;
  label: string;
  onMinus: () => void;
  onPlus: () => void;
  color: string;
}) {
  const { c } = useTheme();
  const btn = (icon: IconName, onPress: () => void, a11y: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: c.chipOff, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name={icon} size={18} color={color} strokeWidth={2.6} />
    </Pressable>
  );
  return (
    <Row gap={6}>
      {btn('minus', onMinus, `Less ${label}`)}
      <T size={16} weight="800" style={{ minWidth: 64, textAlign: 'center' }}>
        {value}
      </T>
      {btn('plus', onPlus, `More ${label}`)}
    </Row>
  );
}

// ---------- sheet chrome ----------

export function Sheet({ children, title, icon, color, tile, onSave, saveLabel = 'Save', saveDisabled }: {
  children: ReactNode;
  title: string;
  icon: IconName;
  color: string;
  tile: string;
  onSave?: () => void;
  saveLabel?: string;
  saveDisabled?: boolean;
}) {
  const { c } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      <View style={{ paddingTop: 10, paddingHorizontal: 20, paddingBottom: 6, gap: 6 }}>
        <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: c.chipOff, alignSelf: 'center' }} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={{ minHeight: 44, minWidth: 64, justifyContent: 'center' }}>
            <T size={16} muted>
              Cancel
            </T>
          </Pressable>
          <Row>
            <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: tile, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} size={18} color={color} strokeWidth={2.2} />
            </View>
            <T size={20} weight="800">
              {title}
            </T>
          </Row>
          {onSave ? (
            <Pressable accessibilityRole="button" disabled={saveDisabled} onPress={onSave} style={{ minHeight: 44, minWidth: 64, alignItems: 'flex-end', justifyContent: 'center', opacity: saveDisabled ? 0.4 : 1 }}>
              <T size={16} weight="800" color={color}>
                {saveLabel}
              </T>
            </Pressable>
          ) : (
            <View style={{ minWidth: 64 }} />
          )}
        </Row>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 32, gap: 16 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {children}
      </ScrollView>
    </View>
  );
}

export function LoggedBy({ name, extra }: { name: string; extra?: string }) {
  const { c, dark } = useTheme();
  return (
    <Row>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: dark ? c.chipOff : '#FBE2CE', alignItems: 'center', justifyContent: 'center' }}>
        <T size={12} weight="800" color={dark ? c.ink : '#8A4210'}>
          {name.slice(0, 1).toUpperCase()}
        </T>
      </View>
      <T size={13} muted style={{ flex: 1 }}>
        Logged by {name}
        {extra ? ` · ${extra}` : ''}
      </T>
    </Row>
  );
}

export const s = StyleSheet.create({
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
});
