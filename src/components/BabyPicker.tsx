import { useEffect, useRef } from 'react';
import { Alert, Image, Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useApp, useBaby } from '@/data/AppState';
import { useNow } from '@/data/hooks';
import { selectBaby } from '@/data/repo';
import { formatAge } from '@/lib/time';
import type { BabySex } from '@/data/types';
import { brandFor, useTheme } from '@/theme/theme';
import { Icon } from './Icon';
import { Chip, Row, T } from './ui';

/** The baby's kangaroo (girl / boy look), or their initial when no sex is set. */
export function BabyAvatar({ name, sex, size = 44 }: { name: string; sex?: BabySex | null; size?: number }) {
  const { cat, look } = useTheme();
  const k = cat('breast');
  const brand = brandFor(sex, look);
  if (brand.face) {
    return (
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: brand.tint, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}
      >
        {/* The face crop is square and centered on the head, so it fills the circle evenly. */}
        <Image source={brand.face} resizeMode="contain" style={{ width: size * 0.96, height: size * 0.96, opacity: look === 'night' ? 0.55 : 1 }} />
      </View>
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: k.tile, alignItems: 'center', justifyContent: 'center' }}>
      <T size={Math.round(size * 0.4)} weight="800" color={k.icon}>
        {name.slice(0, 1).toUpperCase()}
      </T>
    </View>
  );
}

/** Baby switcher on the tabs (spec §1): shows who you're looking at, tap to change or add. */
export function BabySwitcher({ note }: { note?: string | null }) {
  const router = useRouter();
  const baby = useBaby();
  const { c } = useTheme();
  const now = useNow(60_000);
  const age = formatAge(baby.birthDate, now);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${baby.name}, ${age}. Switch or add a baby`}
      onPress={() => router.push('/baby/switch')}
      style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }}
    >
      <BabyAvatar name={baby.name} sex={baby.sex} />
      <View style={{ flexShrink: 1 }}>
        <Row gap={4}>
          <T size={20} weight="800" numberOfLines={1} style={{ flexShrink: 1 }}>
            {baby.name}
          </T>
          <Icon name="chevronDown" size={16} color={c.muted} strokeWidth={2.4} />
        </Row>
        <T size={13} weight="600" muted>
          {age}
        </T>
        {note ? (
          <T size={12} muted>
            {note}
          </T>
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * Top of every log sheet when the family has more than one baby: who this entry is for.
 * An entry being edited stays with its baby.
 */
export function SheetBaby() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const { babies } = useApp();
  const baby = useBaby();
  const { c } = useTheme();

  // If another phone removes this baby, the app falls back to a sibling. Close instead of saving to the wrong child.
  const current = useRef(baby);
  useEffect(() => {
    const was = current.current;
    if (was.id && babies.length && !babies.some((b) => b.id === was.id)) {
      Alert.alert(`${was.name} was removed`, 'Nothing was saved.');
      router.back();
      return;
    }
    current.current = baby;
  }, [babies, baby, router]);

  if (babies.length < 2) return null;
  if (id) {
    return (
      <T size={15} weight="800" style={{ textAlign: 'center' }}>
        {`For ${baby.name}`}
      </T>
    );
  }
  return (
    <View accessibilityLabel="Who is this for?" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
      {babies.map((b) => (
        <Chip key={b.id} label={b.name} selected={b.id === baby.id} onPress={() => selectBaby(db, b)} color={c.primary} />
      ))}
    </View>
  );
}
