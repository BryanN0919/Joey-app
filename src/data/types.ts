// Shapes match spec §15 (Data model). Times are epoch milliseconds.

export type EntryType =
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
export type Side = 'left' | 'right';

export type SleepData = {
  kind: 'nap' | 'night';
  location?: string;
  fellAsleepHow?: string;
  wakeMood?: 'happy' | 'neutral' | 'fussy';
};

export type BreastData = {
  leftSeconds: number;
  rightSeconds: number;
  lastSide: Side;
  latch?: 'good' | 'ok' | 'poor';
};

export type BottleData = {
  amount: number;
  unit: 'oz' | 'ml';
  contents: 'formula' | 'breast_milk' | 'mixed';
  leftover?: number;
};

export type DiaperData = {
  kind: 'wet' | 'dirty' | 'both' | 'dry';
  color?: 'yellow' | 'green' | 'brown' | 'black' | 'red' | 'white';
  consistency?: 'runny' | 'seedy' | 'soft' | 'formed' | 'hard';
  size?: 's' | 'm' | 'l';
  rash?: boolean;
  cream?: boolean;
  blowout?: boolean;
};

export type AllergySymptom = 'rash' | 'hives' | 'vomiting' | 'swelling' | 'other';
export type Severity = '1' | '2' | '3';

export type SolidFood = {
  name: string;
  amount?: 'taste' | 'some' | 'lots';
  reaction?: 'loved' | 'liked' | 'disliked' | 'refused';
  allergic?: boolean;
  symptoms?: AllergySymptom[];
  severity?: Severity;
  /** Worked out when the meal is saved. */
  firstTime?: boolean;
  /** Set when the food came from a scanned label, so later scans can be checked against reactions. */
  barcode?: string;
  allergens?: string[];
};
export type SolidsData = { meal?: 'breakfast' | 'lunch' | 'dinner' | 'snack'; foods: SolidFood[] };

export type PumpData = {
  leftAmount: number;
  rightAmount: number;
  unit: 'oz' | 'ml';
  destination?: 'fed' | 'fridge' | 'freezer';
};

/** Always metric; shown in the units from settings. */
export type GrowthData = { weightKg?: number; lengthCm?: number; headCm?: number; measuredAt?: 'home' | 'doctor' };

/** The list of saved medicines comes from past entries, so there is no separate table to sync. */
export type MedicineData = {
  name: string;
  dose: number;
  unit: 'ml' | 'mg' | 'drops' | 'tablet' | 'IU';
  /** Shortest time between doses, as entered by the family from the label or their doctor. */
  minHours?: number;
};

export type TemperatureData = { value: number; unit: 'F' | 'C'; method?: 'forehead' | 'ear' | 'armpit' | 'rectal' | 'oral' };

export type SymptomData = { symptoms: string[]; severity?: Severity };

export type DoctorData = {
  visitType: 'well' | 'sick' | 'specialist' | 'er';
  provider?: string;
  vaccines?: string[];
  followUpDate?: string; // YYYY-MM-DD
};

export type ActivityKind = 'tummy' | 'bath' | 'play' | 'outdoors' | 'reading' | 'skin' | 'screenfree' | 'custom';
export type ActivityData = { activity: ActivityKind; customName?: string };

export type NoteData = { tag?: string };

export type MilestoneCategory = 'motor' | 'social' | 'language' | 'cognitive';
export type MilestoneData = { name: string; category: MilestoneCategory };

export type EntryDataMap = {
  sleep: SleepData & PhotoData;
  breast: BreastData & PhotoData;
  bottle: BottleData & PhotoData;
  solids: SolidsData & PhotoData;
  pump: PumpData & PhotoData;
  diaper: DiaperData & PhotoData;
  growth: GrowthData & PhotoData;
  medicine: MedicineData & PhotoData;
  temperature: TemperatureData & PhotoData;
  symptom: SymptomData & PhotoData;
  doctor: DoctorData & PhotoData;
  activity: ActivityData & PhotoData;
  note: NoteData & PhotoData;
  milestone: MilestoneData & PhotoData;
};

export type Entry<T extends EntryType = EntryType> = {
  id: string;
  babyId: string;
  type: T;
  startTime: number;
  endTime: number | null;
  notes: string | null;
  data: EntryDataMap[T];
  /** Caregiver names, for display. */
  createdBy: string;
  updatedBy: string;
  createdById: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  version: number;
};

export type AnyEntry = { [K in EntryType]: Entry<K> }[EntryType];

/** `activity` is on the first segment of an activity timer, so every phone knows what is being timed. */
export type Segment = { side?: Side; activity?: ActivityData; start: number; end?: number };

export type TimerType = 'sleep' | 'breast' | 'pump' | 'activity';

export type ActiveTimer = {
  id: string;
  babyId: string;
  type: TimerType;
  segments: Segment[];
  startedBy: string; // caregiver id
  updatedAt: number;
};

/** Picks the girl or boy look for this baby's screens; null shows the neutral Joey look. */
export type BabySex = 'girl' | 'boy';

export type Baby = {
  id: string;
  familyId: string;
  name: string;
  birthDate: string; // YYYY-MM-DD
  sex: BabySex | null;
  /** Weeks of pregnancy at birth (22–42), for adjusted age. null = full term or not set. */
  weeksAtBirth: number | null;
};

export type Permission = 'full' | 'log' | 'view';

/** The caregiver using this phone, in the family being shown. */
export type Me = {
  id: string;
  familyId: string;
  /** Account this caregiver belongs to; null until data from before accounts is claimed. */
  accountId: string | null;
  name: string;
  permission: Permission;
};

export type Caregiver = {
  id: string;
  name: string;
  role: string;
  permission: Permission;
  /** When they last added an entry, or null. */
  lastLoggedAt: number | null;
};

/** A family this phone holds, for switching between them. */
/** babyName has every baby's name: "Mia & Leo". */
export type FamilyLink = { familyId: string; babyName: string | null; active: boolean };

export type Settings = {
  units: 'oz' | 'ml';
  weight: 'lb' | 'kg';
  length: 'in' | 'cm';
  temperature: 'F' | 'C';
  use24h: boolean;
  /** Light or dark; 'system' follows the phone. Night Mode overrides it. */
  appearance: 'system' | 'light' | 'dark';
  nightMode: boolean;
  /** Celebration sounds (milestone chime). Never played in Night Mode. */
  sounds: boolean;
  /** "Nap window opens in 15 min" notifications on this phone. */
  napReminders: boolean;
  /** Feed, pump, medicine and visit reminders, quiet hours and caregiver alerts on this phone. */
  reminders: ReminderPrefs;
};

export type ReminderPrefs = {
  feed: { on: boolean; hours: number };
  pump: { on: boolean; hours: number };
  medicine: boolean;
  visits: boolean;
  /** Quiet hours, minutes after midnight. Reminders move to the end; caregiver alerts wait silently. */
  quiet: { on: boolean; start: number; end: number };
  /** "Alex logged a bottle": which kinds of entry from other caregivers to hear about. */
  caregivers: { on: boolean; types: EntryType[] };
};

/** Photos saved on an entry (any type): file names in this phone's photo folder. */
export type PhotoData = { photos?: string[] };

export type Units = Pick<Settings, 'units' | 'weight' | 'length' | 'temperature'>;
