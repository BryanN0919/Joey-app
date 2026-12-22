import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { CategoryKey } from '@/theme/tokens';

// One custom SVG icon set for both platforms (24×24, 2px stroke, round caps).
const PATHS: Record<string, string> = {
  sleep: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  breast: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  bottle: 'M10 2.5h4M10.5 2.5v3L8 9v10.5A2 2 0 0 0 10 21.5h4a2 2 0 0 0 2-2V9l-2.5-3.5v-3M8 13h8',
  solids: 'M12 2.5c1.9 0 3.5 2 3.5 4.5S13.9 11.5 12 11.5 8.5 9.5 8.5 7 10.1 2.5 12 2.5z M12 11.5V21',
  pump: 'M5 10a7 7 0 0 1 14 0z M12 10v4 M9 14h6v6H9z',
  diaper: 'M3 6h18v4c0 5-4 8-9 8s-9-3-9-8z M8 10c1 2 2.5 3 4 3s3-1 4-3',
  growth: 'M2.5 8h19v8h-19z M6.5 8v3 M10.5 8v4 M14.5 8v3 M18.5 8v4',
  medicine: 'M4.6 15.9l8.2-9.8a3.5 3.5 0 0 1 5.4 4.5l-8.2 9.8a3.5 3.5 0 0 1-5.4-4.5z M9.6 9.1l4.8 5.8',
  temperature: 'M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z',
  symptom: 'M12 3.5l9 16H3z M12 10v4 M12 17h.01',
  doctor: 'M6 3v6a4 4 0 0 0 8 0V3 M10 13v3a5 5 0 0 0 10 0v-2',
  activity:
    'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  note: 'M4 20h4L19 9l-4-4L4 16z',
  milestone: 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.3l-5.5 3 1-6.2L3 9.7l6.2-.9z',
  // UI icons
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  list: 'M10 6h10M10 12h10M10 18h7',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  chevronLeft: 'M15 5l-7 7 7 7',
  chevronRight: 'M9 5l7 7-7 7',
  chevronDown: 'M6 9l6 6 6-6',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  scan: 'M4 8V5h3 M17 5h3v3 M20 16v3h-3 M7 19H4v-3 M8 9v6 M11 9v6 M14 9v6 M16.5 9v6',
  info: 'M12 11v5M12 8h.01',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20.5a2.2 2.2 0 0 0 4 0',
  bellOff: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20.5a2.2 2.2 0 0 0 4 0 M4 4l16 16',
  trend: 'M3 17l6-6 4 4 8-8 M15 7h6v6',
  chart: 'M5 20V11 M10 20V5 M15 20v-6 M20 20V8 M3 20h18',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4z M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7',
  share: 'M12 15V3 M7 8l5-5 5 5 M5 13v7h14v-7',
  file: 'M6 3h8l4 4v14H6z M14 3v4h4',
  calendar: 'M3.5 10h17M8 3v4M16 3v4',
  bars: 'M8 4v16M16 4v16',
  sun: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  grid: '',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M8 5v14M16 5v14',
  stop: '',
  clock: 'M12 7v5l3 2',
  minus: 'M5 12h14',
  lock: 'M8 11V8a4 4 0 0 1 8 0v3',
};

export type IconName = keyof typeof PATHS | CategoryKey;

type Props = { name: IconName; size?: number; color: ColorValue; strokeWidth?: number };

export function Icon({ name, size = 24, color, strokeWidth = 2 }: Props) {
  const common = {
    fill: 'none',
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  const d = PATHS[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      {d && name !== 'play' ? <Path d={d} {...common} /> : null}
      {name === 'activity' || name === 'sun' ? <Circle cx={12} cy={12} r={4} {...common} /> : null}
      {name === 'doctor' ? <Circle cx={20} cy={12} r={2} {...common} /> : null}
      {name === 'list' ? (
        <>
          <Circle cx={5} cy={6} r={1.2} {...common} />
          <Circle cx={5} cy={12} r={1.2} {...common} />
          <Circle cx={5} cy={18} r={1.2} {...common} />
        </>
      ) : null}
      {name === 'info' || name === 'clock' ? <Circle cx={12} cy={12} r={9} {...common} /> : null}
      {name === 'calendar' ? <Rect x={3.5} y={5} width={17} height={15} rx={2.5} {...common} /> : null}
      {name === 'lock' ? <Rect x={5} y={11} width={14} height={10} rx={2} {...common} /> : null}
      {name === 'play' ? <Path d={PATHS.play} fill={color} stroke="none" /> : null}
      {name === 'stop' ? <Rect x={6} y={6} width={12} height={12} rx={2} fill={color} stroke="none" /> : null}
      {name === 'grid' ? (
        <>
          <Rect x={4} y={4} width={6} height={6} rx={1.5} {...common} />
          <Rect x={14} y={4} width={6} height={6} rx={1.5} {...common} />
          <Rect x={4} y={14} width={6} height={6} rx={1.5} {...common} />
          <Rect x={14} y={14} width={6} height={6} rx={1.5} {...common} />
        </>
      ) : null}
    </Svg>
  );
}
