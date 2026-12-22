import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { Button, SectionLabel, T } from '@/components/ui';
import { addPhotos, photoUri } from '@/data/photos';
import { useTheme } from '@/theme/theme';

export const MAX_PHOTOS = 4;

/** A saved photo, or a placeholder when it lives on another caregiver's phone. */
export function Photo({ name, size, radius = 14 }: { name: string; size: number | 'fill'; radius?: number }) {
  const { c } = useTheme();
  const uri = photoUri(name);
  const box = size === 'fill' ? { width: '100%' as const, height: '100%' as const } : { width: size, height: size };
  const big = size === 'fill' || size >= 80;
  if (uri) return <Image source={{ uri }} style={{ ...box, borderRadius: radius, backgroundColor: c.segmentTrack }} accessibilityIgnoresInvertColors />;
  return (
    <View style={{ ...box, borderRadius: radius, backgroundColor: c.segmentTrack, alignItems: 'center', justifyContent: 'center', padding: 6 }}>
      <Icon name="camera" size={size === 'fill' ? 28 : Math.min(28, size / 3)} color={c.muted} strokeWidth={1.8} />
      {big ? (
        <T size={10} muted style={{ textAlign: 'center' }}>
          On another phone
        </T>
      ) : null}
    </View>
  );
}

/** Photos on a log entry: thumbnails with remove, plus Take photo / Choose. */
export function PhotoField({ value, onChange, color }: { value: string[]; onChange: (v: string[]) => void; color: string }) {
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  const room = MAX_PHOTOS - value.length;
  const add = async (source: 'camera' | 'library') => {
    setBusy(true);
    try {
      const names = await addPhotos(source, room);
      if (names.length) onChange([...value, ...names]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <SectionLabel>Photos</SectionLabel>
      {value.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {value.map((n) => (
            <View key={n}>
              <Photo name={n} size={76} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove photo"
                hitSlop={8}
                onPress={() => onChange(value.filter((x) => x !== n))}
                style={{ position: 'absolute', top: -6, right: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="close" size={13} color={c.surface} strokeWidth={3} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {room > 0 ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="Take photo" icon="camera" variant="outline" color={color} style={{ flex: 1 }} disabled={busy} onPress={() => add('camera')} />
          <Button label="Choose" icon="plus" variant="outline" color={color} style={{ flex: 1 }} disabled={busy} onPress={() => add('library')} />
        </View>
      ) : null}
    </View>
  );
}
