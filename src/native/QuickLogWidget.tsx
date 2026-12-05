// Home-screen and lock-screen widget: time since the last feed, diaper and sleep, with one-tap
// logging links (they open Joey's joey://quick links, which log and show Undo). Widget runtime:
// only Expo UI, props and plain JS here.
import { HStack, Image, Link, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { WidgetGlance } from '@/lib/glance';

const QuickLogWidget = (props: WidgetGlance, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#FFFFFF' : '#243B6B';
  const muted = dark ? '#B8C2D9' : '#6B7280';
  const ground = dark ? '#0E1A33' : '#F5F2EC';
  const q = `baby=${encodeURIComponent(props.babyName)}`;
  const url = (action: string) => `${props.scheme}://quick?action=${action}&${q}`;
  const ago = (label: string, at: number | null, color: string) => (
    <HStack spacing={6}>
      <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(color)]}>{label}</Text>
      {at ? <Text date={new Date(at)} dateStyle="relative" modifiers={[font({ size: 13 }), foregroundStyle(muted)]} /> : <Text modifiers={[font({ size: 13 }), foregroundStyle(muted)]}>—</Text>}
    </HStack>
  );
  const button = (label: string, action: string, icon: 'drop' | 'arrow.clockwise' | 'sun.max' | 'moon.zzz', color: string) => (
    <Link destination={url(action)}>
      <VStack spacing={2} modifiers={[padding({ vertical: 6, horizontal: 8 })]}>
        <Image systemName={icon} modifiers={[font({ size: 20 }), foregroundStyle(color)]} />
        <Text modifiers={[font({ size: 11, weight: 'semibold' }), foregroundStyle(ink)]}>{label}</Text>
      </VStack>
    </Link>
  );

  if (env.widgetFamily === 'accessoryRectangular' || env.widgetFamily === 'accessoryInline') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={[containerBackground('clear', 'widget'), widgetURL(`${props.scheme}://`)]}>
        <Text modifiers={[font({ size: 13, weight: 'bold' })]}>{props.asleepSince ? `${props.babyName} asleep` : props.babyName}</Text>
        {props.asleepSince ? <Text date={new Date(props.asleepSince)} dateStyle="timer" /> : <Text>{props.lastFeedAt ? 'Fed' : 'No feed yet'}</Text>}
        {!props.asleepSince && props.lastFeedAt ? <Text date={new Date(props.lastFeedAt)} dateStyle="relative" /> : null}
      </VStack>
    );
  }

  const status = (
    <VStack alignment="leading" spacing={4}>
      <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle(ink)]}>{props.babyName}</Text>
      {props.asleepSince ? ago('Asleep', props.asleepSince, '#7C8FD9') : null}
      {ago('Fed', props.lastFeedAt, '#F28C38')}
      {ago('Diaper', props.lastDiaperAt, '#4E9A6A')}
    </VStack>
  );

  if (env.widgetFamily === 'systemSmall') {
    return <VStack alignment="leading" modifiers={[containerBackground(ground, 'widget'), widgetURL(`${props.scheme}://`)]}>{status}</VStack>;
  }

  return (
    <HStack spacing={8} modifiers={[containerBackground(ground, 'widget')]}>
      {status}
      <Spacer />
      {button('Wet', 'wet', 'drop', '#4E9A6A')}
      {props.repeatLabel ? button(props.repeatLabel, 'feed-again', 'arrow.clockwise', '#F28C38') : button('Feed', 'feed-again', 'arrow.clockwise', '#F28C38')}
      {button(props.asleepSince ? 'Woke' : 'Sleep', 'sleep', props.asleepSince ? 'sun.max' : 'moon.zzz', '#7C8FD9')}
    </HStack>
  );
};

export default createWidget<WidgetGlance>('QuickLogWidget', QuickLogWidget, {
  babyName: 'Joey',
  lastFeed: '',
  lastFeedAt: null,
  lastDiaperAt: null,
  asleepSince: null,
  repeatLabel: null,
  scheme: 'joey',
});
