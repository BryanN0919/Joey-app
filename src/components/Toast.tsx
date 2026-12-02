import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/theme';
import { T } from './ui';

type ToastMsg = { text: string; actionLabel?: string; onAction?: () => void };
const Ctx = createContext<(m: ToastMsg) => void>(() => {});

/** "Diaper logged · Undo" style confirmations (spec §14). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const { c, night } = useTheme();

  const hide = useCallback(() => {
    Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => setMsg(null));
  }, [opacity]);

  const show = useCallback(
    (m: ToastMsg) => {
      if (timer.current) clearTimeout(timer.current);
      setMsg(m);
      AccessibilityInfo.announceForAccessibility(m.text);
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
      timer.current = setTimeout(hide, 4000);
    },
    [hide, opacity],
  );

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return (
    <Ctx.Provider value={show}>
      {children}
      {msg ? (
        <Animated.View
          pointerEvents="box-none"
          style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 150, opacity }}
        >
          <View
            accessibilityLiveRegion="polite"
            style={{
              minHeight: 52,
              borderRadius: 18,
              backgroundColor: night ? c.chipOff : '#1E2230',
              paddingLeft: 16,
              paddingRight: 6,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <T size={15} weight="800" color={night ? c.ink : '#FFFFFF'} style={{ flex: 1 }}>
              {msg.text}
            </T>
            {msg.actionLabel ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  msg.onAction?.();
                  hide();
                }}
                style={{ minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' }}
              >
                <T size={15} weight="800" color={night ? c.ink : '#F7C9A0'}>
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
