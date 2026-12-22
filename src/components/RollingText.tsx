import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import { T } from './ui';

/**
 * Text that rolls when its value changes: the new value slides up a few points and fades in, like
 * a counter ticking over. Use it for numbers on cards ("1h 42m", "5", "24m ago"). It doesn't animate
 * on first show or when Reduce Motion is on. Pass a plain string as `children`.
 */
export function RollingText({ children, ...props }: Omit<ComponentProps<typeof T>, 'children'> & { children: string }) {
  const [shift] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(1));
  const last = useRef(children);
  const reduce = useRef(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((r) => (reduce.current = r)).catch(() => {});
  }, []);

  useEffect(() => {
    if (last.current === children) return;
    last.current = children;
    if (reduce.current) return;
    shift.setValue(8);
    fade.setValue(0.25);
    Animated.parallel([
      Animated.timing(shift, { toValue: 0, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
  }, [children, fade, shift]);

  return (
    <Animated.View style={{ transform: [{ translateY: shift }], opacity: fade }}>
      <T {...props}>{children}</T>
    </Animated.View>
  );
}
