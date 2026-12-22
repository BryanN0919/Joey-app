import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/theme';
import { Icon } from './Icon';
import { T } from './ui';

type ToastMsg = { text: string; actionLabel?: string; onAction?: () => void; check?: boolean };
type Shown = ToastMsg & { key: number };
const Ctx = createContext<(m: ToastMsg) => void>(() => {});

/** "Diaper logged · Undo" style confirmations (spec §14). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<Shown | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const [slide] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shownKey = useRef(0);
  const insets = useSafeAreaInsets();
  const { c, dark } = useTheme();

  // Only hides the toast it was started for, so a new toast (e.g. "Undone") isn't wiped by the old one fading out.
  const hide = useCallback(
    (key: number) => {
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => {
        if (shownKey.current === key) setMsg(null);
      });
    },
    [opacity],
  );

  const show = useCallback(
    (m: ToastMsg) => {
      if (timer.current) clearTimeout(timer.current);
      const key = ++shownKey.current;
      setMsg({ ...m, key });
      AccessibilityInfo.announceForAccessibility(m.actionLabel ? `${m.text}. ${m.actionLabel} available.` : m.text);
      slide.setValue(12);
      pop.setValue(0);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }),
        Animated.timing(slide, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        // The check pops in with a little overshoot.
        Animated.spring(pop, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }),
      ]).start();
      // A bit longer when there's an Undo, so a tired thumb can reach it.
      timer.current = setTimeout(() => hide(key), m.actionLabel ? 5000 : 3000);
    },
    [hide, opacity, pop, slide],
  );

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const checkRotate = pop.interpolate({ inputRange: [0, 1], outputRange: ['-35deg', '0deg'] });

  return (
    <Ctx.Provider value={show}>
      {children}
      {msg ? (
        <Animated.View
          pointerEvents="box-none"
          style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 150, opacity, transform: [{ translateY: slide }] }}
        >
          <View
            accessibilityLiveRegion="polite"
            style={{
              minHeight: 56,
              borderRadius: 18,
              backgroundColor: dark ? c.chipOff : '#1E2230',
              paddingLeft: msg.check ? 10 : 16,
              paddingRight: 6,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              shadowColor: '#000',
              shadowOpacity: 0.2,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 6 },
              elevation: 6,
            }}
          >
            {msg.check ? (
              <Animated.View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  backgroundColor: dark ? c.success : '#3FA24A',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: [{ scale: pop }, { rotate: checkRotate }],
                }}
              >
                <Icon name="check" size={19} color={dark ? c.ground : '#FFFFFF'} strokeWidth={3} />
              </Animated.View>
            ) : null}
            <T size={15} weight="800" color={dark ? c.ink : '#FFFFFF'} style={{ flex: 1 }}>
              {msg.text}
            </T>
            {msg.actionLabel ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={msg.actionLabel}
                hitSlop={8}
                onPress={() => {
                  msg.onAction?.();
                  hide(msg.key);
                }}
                style={{ minHeight: 48, minWidth: 64, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' }}
              >
                <T size={16} weight="800" color={dark ? c.primary : '#F7C9A0'}>
                  {msg.actionLabel}
                </T>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </Ctx.Provider>
  );
}

export function useToast() {
  return useContext(Ctx);
}

/**
 * The one way to confirm a save: a soft haptic, a toast with a check that pops in, and Undo when
 * there's something to undo. `action` replaces Undo for the rare save with a better next step.
 */
export function useSaved() {
  const toast = useToast();
  return useCallback(
    (text: string, undo?: (() => Promise<unknown>) | null, action?: { actionLabel: string; onAction: () => void }) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {});
      toast({
        text,
        check: true,
        ...(action
          ? action
          : undo
            ? {
                actionLabel: 'Undo',
                onAction: () => {
                  undo()
                    .then(() => {
                      Haptics.selectionAsync().catch(() => {});
                      toast({ text: 'Undone' });
                    })
                    .catch((err) => {
                      console.warn('[joey] undo failed', err);
                      toast({ text: "Couldn't undo" });
                    });
                },
              }
            : {}),
      });
    },
    [toast],
  );
}
