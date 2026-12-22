import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, View, type ImageSourcePropType } from 'react-native';

export type JoeyMood = 'idle' | 'wave' | 'sleep' | 'cheer';

/**
 * The kangaroo, alive. Built from one still image with motion and small overlays:
 * - wave:  a happy wiggle and hop with a waving paw (plays once, then idles)
 * - sleep: slow breathing, a sleepy tilt and floating "z"s (loops)
 * - cheer: three happy jumps with a burst of stars (plays once, then idles)
 * - idle:  gentle breathing
 * Respects Reduce Motion: shows the still image (and the "z"s / stars without movement).
 * Uses the built-in Animated API with the native driver, so it runs in Expo Go.
 */
export function JoeyMascot({
  source,
  sleepingSource,
  mood,
  size = 104,
  onDone,
}: {
  source: ImageSourcePropType;
  /** Eyes-closed version; when given, the eyes slowly close in the sleep mood. */
  sleepingSource?: ImageSourcePropType | null;
  mood: JoeyMood;
  size?: number;
  onDone?: () => void;
}) {
  const reduce = useReduceMotion();
  const rot = useState(() => new Animated.Value(0))[0]; // degrees
  const lift = useState(() => new Animated.Value(0))[0]; // px, negative = up
  const scale = useState(() => new Animated.Value(1))[0];
  const fx = useState(() => new Animated.Value(0))[0]; // 0..1 drives overlays (paw, stars, z's)
  const eyesShut = useState(() => new Animated.Value(0))[0]; // 0 open … 1 closed (crossfade to the sleeping image)

  useEffect(() => {
    rot.stopAnimation();
    lift.stopAnimation();
    scale.stopAnimation();
    fx.stopAnimation();
    eyesShut.stopAnimation();
    // Eyes close slowly when Joey falls asleep and open quickly when the baby wakes.
    const eyes = Animated.timing(eyesShut, { toValue: mood === 'sleep' ? 1 : 0, duration: reduce ? 0 : mood === 'sleep' ? 1200 : 250, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    eyes.start();
    rot.setValue(0);
    lift.setValue(0);
    scale.setValue(1);
    fx.setValue(0);
    if (reduce) {
      fx.setValue(mood === 'idle' ? 0 : 1);
      if (mood === 'wave' || mood === 'cheer') {
        const t = setTimeout(() => onDone?.(), 1500);
        return () => clearTimeout(t);
      }
      return;
    }

    const ease = Easing.inOut(Easing.quad);
    const to = (v: Animated.Value, toValue: number, duration: number, easing = ease) => Animated.timing(v, { toValue, duration, easing, useNativeDriver: true });
    let anim: Animated.CompositeAnimation;

    if (mood === 'wave') {
      anim = Animated.parallel([
        Animated.sequence([to(rot, -8, 140), to(rot, 8, 220), to(rot, -7, 220), to(rot, 6, 220), to(rot, 0, 180)]),
        Animated.sequence([to(lift, -10, 180, Easing.out(Easing.quad)), to(lift, 0, 260, Easing.bounce)]),
        Animated.sequence([to(fx, 1, 200), Animated.delay(900), to(fx, 0, 300)]),
      ]);
    } else if (mood === 'cheer') {
      const jump = () => Animated.sequence([
        Animated.parallel([to(lift, -26, 200, Easing.out(Easing.quad)), to(scale, 1.08, 200)]),
        Animated.parallel([to(lift, 0, 240, Easing.in(Easing.quad)), to(scale, 1, 240)]),
      ]);
      anim = Animated.parallel([
        Animated.sequence([jump(), jump(), jump()]),
        Animated.sequence([to(rot, -6, 220), to(rot, 6, 300), to(rot, -4, 300), to(rot, 0, 240)]),
        to(fx, 1, 1500, Easing.out(Easing.cubic)),
      ]);
    } else if (mood === 'sleep') {
      anim = Animated.parallel([
        to(rot, 7, 900),
        Animated.loop(Animated.sequence([to(scale, 0.965, 1800), to(scale, 1, 1800)])),
        Animated.loop(Animated.sequence([to(fx, 1, 2600, Easing.linear), to(fx, 0, 0)])),
      ]);
    } else {
      anim = Animated.loop(Animated.sequence([to(scale, 1.025, 1600), to(scale, 1, 1600)]));
    }
    anim.start(({ finished }) => {
      if (finished && (mood === 'wave' || mood === 'cheer')) onDone?.();
    });
    return () => anim.stop();
    // onDone is a callback from the parent; restarting on mood change only is intended.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood, reduce]);

  const h = Math.round(size * (688 / 720));
  const spin = rot.interpolate({ inputRange: [-30, 30], outputRange: ['-30deg', '30deg'] });

  return (
    <View style={{ width: size, height: h }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={{ transformOrigin: 'bottom', transform: [{ translateY: lift }, { rotate: spin }, { scale }], opacity: mood === 'sleep' ? 0.9 : 1 }}>
        <Image source={source} resizeMode="contain" style={{ width: size, height: h }} />
        {sleepingSource ? (
          <Animated.Image source={sleepingSource} resizeMode="contain" style={{ position: 'absolute', left: 0, top: 0, width: size, height: h, opacity: eyesShut }} />
        ) : null}
      </Animated.View>

      {mood === 'wave' ? <WavingPaw fx={fx} size={size} reduce={reduce} /> : null}
      {mood === 'sleep' ? <Zzz fx={fx} size={size} /> : null}
      {mood === 'cheer' ? <Stars fx={fx} size={size} /> : null}
    </View>
  );
}

function WavingPaw({ fx, size, reduce }: { fx: Animated.Value; size: number; reduce: boolean }) {
  const swing = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(swing, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.timing(swing, { toValue: -1, duration: 180, useNativeDriver: true }),
      ]),
      { iterations: 4 },
    );
    a.start();
    return () => a.stop();
  }, [reduce, swing]);
  const rotate = swing.interpolate({ inputRange: [-1, 1], outputRange: ['-25deg', '25deg'] });
  return (
    <Animated.Text style={{ position: 'absolute', left: -size * 0.08, top: size * 0.12, fontSize: size * 0.26, opacity: fx, transformOrigin: 'bottom', transform: [{ rotate }] }}>
      👋
    </Animated.Text>
  );
}

/** Three "z"s that drift up and fade, staggered, on a loop driven by fx (0 → 1). */
function Zzz({ fx, size }: { fx: Animated.Value; size: number }) {
  return (
    <>
      {[0, 1, 2].map((i) => {
        const start = i / 3;
        const p = fx.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
        // Each z runs its own third-shifted cycle.
        const phase = Animated.modulo(Animated.add(p, start), 1);
        const y = phase.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.45] });
        const x = phase.interpolate({ inputRange: [0, 1], outputRange: [0, size * 0.12] });
        const op = phase.interpolate({ inputRange: [0, 0.15, 0.75, 1], outputRange: [0, 1, 0.8, 0] });
        return (
          <Animated.Text
            key={i}
            style={{ position: 'absolute', right: size * 0.02, top: size * 0.28, fontSize: size * (0.14 + i * 0.03), fontWeight: '800', color: '#4B4FB3', opacity: op, transform: [{ translateX: x }, { translateY: y }] }}
          >
            z
          </Animated.Text>
        );
      })}
    </>
  );
}

const STAR_COLORS = ['#F5A53A', '#B03E68', '#2A6C9F', '#2F7A34', '#8C6A00', '#7447AB', '#F49AB9', '#86BEEC'];

/** A burst of stars from behind Joey, driven by fx (0 → 1). */
function Stars({ fx, size }: { fx: Animated.Value; size: number }) {
  return (
    <>
      {STAR_COLORS.map((color, i) => {
        const angle = (i / STAR_COLORS.length) * Math.PI * 2 - Math.PI / 2;
        const dist = size * (0.55 + (i % 2) * 0.15);
        const x = fx.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * dist] });
        const y = fx.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * dist] });
        const op = fx.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] });
        const sc = fx.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.3, 1.2, 0.8] });
        return (
          <Animated.Text
            key={i}
            style={{ position: 'absolute', left: size / 2 - 8, top: size * 0.35, fontSize: 16, color, opacity: op, transform: [{ translateX: x }, { translateY: y }, { scale: sc }] }}
          >
            ★
          </Animated.Text>
        );
      })}
    </>
  );
}

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}
