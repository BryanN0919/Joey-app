import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Image, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { Photo } from '@/components/PhotoField';
import { Button, Sheet, Segmented, T } from '@/components/ui';
import { useBaby } from '@/data/AppState';
import { useLiveQuery } from '@/data/hooks';
import { photoUri } from '@/data/photos';
import { getEntry } from '@/data/repo';
import { formatAge, formatLongDate } from '@/lib/time';
import { useTheme } from '@/theme/theme';
import { brands, fonts } from '@/theme/tokens';

const NEUTRAL = require('../../assets/mascot-neutral.png');

type Style = 'brand' | 'cream' | 'night';

/** A shareable card for a milestone: Joey, the baby's name, what they did, their age and the date. */
export default function MilestoneCard() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const baby = useBaby();
  const { brand, cat } = useTheme();
  const k = cat('milestone');
  const entry = useLiveQuery((d) => getEntry(d, id ?? ''), ['entries'], [id]);
  const card = useRef<ComponentRef<typeof View>>(null);
  const [style, setStyle] = useState<Style>('brand');
  const [busy, setBusy] = useState(false);

  if (!entry || entry.type !== 'milestone') {
    return (
      <Sheet title="Milestone card" icon="milestone" color={k.ink} tile={k.tile}>
        <T size={16}>{entry === undefined ? '' : 'This milestone was not found.'}</T>
      </Sheet>
    );
  }

  const photo = ((entry.data as { photos?: string[] }).photos ?? []).find((p) => photoUri(p));
  const palette = (brands[brand.key] ?? brands.neutral).light;
  const look =
    style === 'night'
      ? { bg: '#0F1A33', ink: '#FFFFFF', soft: '#AFC0E6', accent: '#F2C46D' }
      : style === 'cream'
        ? { bg: '#FBF6EE', ink: '#2B2A33', soft: '#7A7468', accent: palette.primary }
        : { bg: brand.tint, ink: palette.primary, soft: '#5E6478', accent: palette.primary };

  const share = async () => {
    setBusy(true);
    try {
      const uri = await captureRef(card as unknown as Parameters<typeof captureRef>[0], { format: 'png', quality: 1, result: 'tmpfile', width: 1080 });
      if (!(await Sharing.isAvailableAsync())) return Alert.alert('Sharing is not available on this device');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: entry.data.name });
    } catch (err) {
      console.warn('[joey] card failed', err);
      Alert.alert("Couldn't make the card", 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="Milestone card" icon="milestone" color={k.ink} tile={k.tile}>
      {/* The card that gets shared, 4:5 like a social post. */}
      <View ref={card} collapsable={false} style={{ aspectRatio: 4 / 5, borderRadius: 28, overflow: 'hidden', backgroundColor: look.bg, padding: 24, justifyContent: 'space-between' }}>
        <View style={{ gap: 4 }}>
          <T size={13} weight="800" color={look.soft} upper>
            {formatLongDate(entry.startTime)}
          </T>
          <T size={30} weight="800" color={look.ink} style={{ lineHeight: 36 }} numberOfLines={3}>
            {entry.data.name}
          </T>
          <T size={16} weight="700" color={look.soft}>
            {`${baby.name} · ${formatAge(baby.birthDate, entry.startTime)} old`}
          </T>
        </View>
        {photo ? (
          <View style={{ flex: 1, marginVertical: 16, borderRadius: 20, overflow: 'hidden', borderWidth: 4, borderColor: '#FFFFFF' }}>
            <Photo name={photo} size="fill" radius={16} />
          </View>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: look.accent }} />
            <T size={13} weight="800" color={look.soft} style={{ fontFamily: fonts['800'] }}>
              Joey
            </T>
          </View>
          <Image source={brand.mascot ?? NEUTRAL} style={{ width: photo ? 92 : 150, height: photo ? 92 : 150, marginRight: -6, marginBottom: -10 }} resizeMode="contain" accessibilityIgnoresInvertColors />
        </View>
      </View>

      <Segmented
        options={[
          { value: 'brand', label: 'Joey' },
          { value: 'cream', label: 'Cream' },
          { value: 'night', label: 'Night' },
        ]}
        value={style}
        onChange={setStyle}
      />
      {!photo ? (
        <T size={13} muted>
          Add a photo to this milestone to put it on the card.
        </T>
      ) : null}
      <Button label={busy ? 'Making the card…' : 'Share card'} icon="share" big color={k.icon} disabled={busy} onPress={share} />
      <Button label={photo ? 'Edit milestone' : 'Add a photo'} variant="outline" color={k.ink} onPress={() => router.push({ pathname: '/log/milestone', params: { id: entry.id } })} />
    </Sheet>
  );
}
