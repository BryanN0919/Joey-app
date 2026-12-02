import { TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';
import { SectionLabel, T } from './ui';

/** Labelled one-line input with an optional error underneath. */
export function TextField({ label, error, style, ...rest }: TextInputProps & { label: string; error?: string | null }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <SectionLabel>{label}</SectionLabel>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        style={[
          {
            minHeight: 56,
            borderWidth: 1,
            borderColor: error ? c.danger : c.chipOff,
            borderRadius: radius.input,
            paddingHorizontal: 14,
            fontFamily: fonts['700'],
            fontSize: 17,
            color: c.ink,
            backgroundColor: c.surface,
          },
          style,
        ]}
        {...rest}
      />
      {error ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite">
          <T size={14} color={c.danger}>
            {error}
          </T>
        </View>
      ) : null}
    </View>
  );
}
