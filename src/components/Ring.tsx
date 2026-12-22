import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * Circular timer ring. `progress` 0–1 (fills once per hour for sleep).
 * Between updates (once a second) the arc glides to its new length instead of stepping, and
 * snaps back when it wraps around to a new hour. Reduce Motion: no glide.
 */
export function Ring({ size = 232, stroke = 16, progress, track, color, children }: {
  size?: number;
  stroke?: number;
  progress: number;
  track: string;
  color: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, progress));
  const [shown] = useState(() => new Animated.Value(p));
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
  }, []);

  useEffect(() => {
    let current = p;
    shown.stopAnimation((v) => (current = v));
    if (reduce || p < current - 0.001) {
      shown.setValue(p); // wrapped to a new hour, or motion is reduced
      return;
    }
    const a = Animated.timing(shown, { toValue: p, duration: 950, easing: Easing.linear, useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [p, reduce, shown]);

  const offset = shown.interpolate({ inputRange: [0, 1], outputRange: [circ, 0] });

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}
