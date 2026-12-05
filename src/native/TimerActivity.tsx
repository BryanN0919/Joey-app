// Lock screen and Dynamic Island while a sleep or breastfeeding timer runs (iOS 16.2+, needs a
// development or store build). Runs in the widget runtime: only Expo UI, props and plain JS here,
// nothing from the rest of the app (the 'widget' directive compiles it apart).
import { HStack, Image, Link, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { activityBackgroundTint, font, foregroundStyle, monospacedDigit, padding } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';
import type { TimerGlance } from '@/lib/glance';

const TimerActivity = (props: TimerGlance, env: LiveActivityEnvironment) => {
  'widget';
  const navy = '#243B6B';
  const orange = '#F28C38';
  const ink = env.colorScheme === 'dark' ? '#FFFFFF' : navy;
  const icon = props.kind === 'sleep' ? 'moon.zzz.fill' : 'drop.fill';
  const accent = props.kind === 'sleep' ? '#7C8FD9' : orange;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  const still = (ms: number) => {
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600);
    return h ? `${h}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
  };
  const clock = (size: number) =>
    props.pausedMs !== null ? (
      <Text modifiers={[font({ size, weight: 'bold', design: 'rounded' }), monospacedDigit(), foregroundStyle(ink)]}>{still(props.pausedMs)}</Text>
    ) : (
      <Text date={new Date(props.countFrom)} dateStyle="timer" modifiers={[font({ size, weight: 'bold', design: 'rounded' }), monospacedDigit(), foregroundStyle(ink)]} />
    );
  const label = `${props.babyName} · ${props.title}${props.side ? ` · ${props.side}` : ''}`;
  const stop = props.kind === 'sleep' ? 'Woke up' : 'Open';

  return {
    banner: (
      <HStack spacing={12} modifiers={[padding({ all: 16 }), activityBackgroundTint(env.colorScheme === 'dark' ? '#0E1A33' : '#F5F2EC')]}>
        <Image systemName={icon} modifiers={[font({ size: 28 }), foregroundStyle(accent)]} />
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(ink)]}>{label}</Text>
          {clock(30)}
        </VStack>
        <Spacer />
        <Link destination={props.stopUrl}>
          <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle(accent)]}>{stop}</Text>
        </Link>
      </HStack>
    ),
    compactLeading: <Image systemName={icon} modifiers={[foregroundStyle(accent)]} />,
    compactTrailing: props.pausedMs !== null ? <Text modifiers={[monospacedDigit()]}>{still(props.pausedMs)}</Text> : <Text date={new Date(props.countFrom)} dateStyle="timer" modifiers={[monospacedDigit(), foregroundStyle(accent)]} />,
    minimal: <Image systemName={icon} modifiers={[foregroundStyle(accent)]} />,
    expandedLeading: <Image systemName={icon} modifiers={[font({ size: 24 }), foregroundStyle(accent)]} />,
    expandedCenter: <Text modifiers={[font({ size: 15, weight: 'semibold' })]}>{label}</Text>,
    expandedTrailing: clock(22),
    expandedBottom: (
      <Link destination={props.stopUrl}>
        <Text modifiers={[font({ size: 16, weight: 'bold' }), foregroundStyle(accent)]}>{props.kind === 'sleep' ? 'Stop sleep: woke up' : 'Open the feeding timer'}</Text>
      </Link>
    ),
  };
};

export default createLiveActivity<TimerGlance>('TimerActivity', TimerActivity);
