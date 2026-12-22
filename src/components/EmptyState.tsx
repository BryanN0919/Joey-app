import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, View } from 'react-native';
import { useTheme } from '@/theme/theme';
import type { CategoryKey } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { Button, Card, T } from './ui';

const NEUTRAL = require('../../assets/mascot-neutral.png');

/**
 * A friendly, branded "nothing here yet": the baby's kangaroo (girl / boy, or the neutral Joey pair)
 * holding up what belongs here — a bottle for feeds, a moon for sleep — with a line of help and an
 * optional next step. The item bobs gently (still with Reduce Motion).
 */
export function EmptyState({
  prop,
  title,
  text,
  action,
  compact,
}: {
  /** The category the item comes from (sets its icon and colors), or a plain icon. */
  prop: CategoryKey | { icon: IconName; tile: string; color: string };
  title: string;
  text: string;
  action?: { label: string; onPress: () => void };
  /** Smaller, for use inside another card. */
  compact?: boolean;
}) {
  const { brand, cat, look, c } = useTheme();
  const item = typeof prop === 'string' ? { icon: prop as IconName, tile: cat(prop).tile, color: cat(prop).icon } : prop;
  const size = compact ? 84 : 124;
  const source = brand.mascot ?? NEUTRAL;
  const ratio = brand.mascot ? 688 / 720 : 560 / 505;
  const bob = useBob();

  const body = (
    <View style={{ alignItems: 'center', gap: compact ? 6 : 8, paddingVertical: compact ? 4 : 10 }}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ width: size * 1.25, height: size * ratio, alignItems: 'center', marginBottom: 4 }}
      >
        <Image source={source} resizeMode="contain" style={{ width: size, height: size * ratio, opacity: look === 'night' ? 0.6 : 1 }} />
        {/* The item, held up by Joey's paw. */}
        <Animated.View
          style={{
            position: 'absolute',
            right: 0,
            bottom: size * 0.12,
            width: size * 0.42,
            height: size * 0.42,
            borderRadius: size * 0.21,
            backgroundColor: item.tile,
            borderWidth: 3,
            borderColor: c.surface,
            alignItems: 'center',
            justifyContent: 'center',
            transform: [
              { translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) },
              { rotate: bob.interpolate({ inputRange: [0, 1], outputRange: ['-6deg', '6deg'] }) },
            ],
          }}
        >
          <Icon name={item.icon} size={size * 0.22} color={item.color} strokeWidth={2.2} />
        </Animated.View>
      </View>
      <T size={compact ? 16 : 18} weight="800" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T size={14} muted style={{ textAlign: 'center', maxWidth: 300 }}>
        {text}
      </T>
      {action ? <Button label={action.label} variant="outline" onPress={action.onPress} style={{ marginTop: 6, alignSelf: 'stretch' }} /> : null}
    </View>
  );
  return compact ? body : <Card style={{ paddingVertical: 18 }}>{body}</Card>;
}

function useBob() {
  const [v] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (reduce || cancelled) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(v, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(v, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
        loop.start();
      });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [v]);
  return v;
}
