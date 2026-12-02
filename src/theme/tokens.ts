// Joey design tokens — generated from the "Design tokens & category set" board.
// Keep these in sync with the design canvas.

export type CategoryKey =
  | 'sleep'
  | 'breast'
  | 'bottle'
  | 'solids'
  | 'pump'
  | 'diaper'
  | 'growth'
  | 'medicine'
  | 'temperature'
  | 'symptom'
  | 'doctor'
  | 'activity'
  | 'note'
  | 'milestone';

export type Palette = {
  ground: string;
  surface: string;
  ink: string;
  muted: string;
  primary: string;
  onPrimary: string;
  line: string;
  scrim: string;
  chipOff: string;
  segmentTrack: string;
  danger: string;
  dangerSoft: string;
  warnSoft: string;
  warnInk: string;
  success: string;
  successSoft: string;
};

export const light: Palette = {
  ground: '#F5F2EC',
  surface: '#FFFFFF',
  ink: '#1E2230',
  muted: '#5B6070',
  primary: '#243B6B',
  onPrimary: '#FFFFFF',
  line: '#E6E1D8',
  scrim: 'rgba(30,34,48,0.45)',
  chipOff: '#D9D3C8',
  segmentTrack: '#E9E5DD',
  danger: '#B3362C',
  dangerSoft: '#F8D6D3',
  warnSoft: '#F8E7BF',
  warnInk: '#4D3A00',
  success: '#2F7A34',
  successSoft: '#D8EED7',
};

// Night Mode: dim amber, very low brightness, no blue.
export const night: Palette = {
  ground: '#0E0A08',
  surface: '#1A120E',
  ink: '#E8A872',
  muted: '#B5744A',
  primary: '#5A2E1A',
  onPrimary: '#F0B07A',
  line: '#2E2019',
  scrim: 'rgba(0,0,0,0.6)',
  chipOff: '#3A2619',
  segmentTrack: '#24170F',
  danger: '#C9603F',
  dangerSoft: '#2A1A12',
  warnSoft: '#2A1A12',
  warnInk: '#E8A872',
  success: '#C98A55',
  successSoft: '#24170F',
};

/** tile = light background, icon = strong color (also used for selected states). */
export const categories: Record<CategoryKey, { label: string; tile: string; icon: string; ink: string }> = {
  sleep: { label: 'Sleep', tile: '#DCDDF6', icon: '#4B4FB3', ink: '#3E42A0' },
  breast: { label: 'Breastfeed', tile: '#F7D9E3', icon: '#B03E68', ink: '#A03660' },
  bottle: { label: 'Bottle', tile: '#D5E7F6', icon: '#2A6C9F', ink: '#245F8C' },
  solids: { label: 'Solids', tile: '#FBE2CE', icon: '#B4581A', ink: '#9A4A14' },
  pump: { label: 'Pumping', tile: '#E7DCF5', icon: '#7447AB', ink: '#6A3E9E' },
  diaper: { label: 'Diaper', tile: '#CDEBE7', icon: '#1D7770', ink: '#186B64' },
  growth: { label: 'Growth', tile: '#D8EED7', icon: '#2F7A34', ink: '#286A2C' },
  medicine: { label: 'Medicine', tile: '#F8D6D3', icon: '#B3362C', ink: '#A2302A' },
  temperature: { label: 'Temperature', tile: '#FADBCF', icon: '#B04A2A', ink: '#9C4024' },
  symptom: { label: 'Symptom', tile: '#F8E7BF', icon: '#8A6100', ink: '#6E4E00' },
  doctor: { label: 'Doctor', tile: '#DDE3EA', icon: '#46576B', ink: '#3C4B5D' },
  activity: { label: 'Activity', tile: '#FBEFB8', icon: '#866A00', ink: '#6B5500' },
  note: { label: 'Note', tile: '#E6E6E4', icon: '#5A5D63', ink: '#4A4D52' },
  milestone: { label: 'Milestone', tile: '#F6E6B4', icon: '#8C6A00', ink: '#6E5400' },
};

export const nightCategory = { tile: '#24170F', icon: '#E8A872', ink: '#E8A872' };

export const radius = { chip: 12, input: 16, button: 20, card: 22, hero: 26, sheet: 28, pill: 999 };
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32 };
export const touch = { min: 48, primary: 64 };

export const fonts = {
  '600': 'Nunito_600SemiBold',
  '700': 'Nunito_700Bold',
  '800': 'Nunito_800ExtraBold',
} as const;
export type Weight = keyof typeof fonts;
