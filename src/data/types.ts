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
  /** From a barcode scan or food search: a copy, so later label changes don't rewrite the past. */
  product?: FoodProduct;
  /** Roughly how much was eaten, for nutrient totals. */
  grams?: number;
};

/** Nutrients per 100 g. Any can be missing: labels and databases list different ones. */
export type Nutrients = Partial<Record<NutrientKey, number>>;
export type NutrientKey = 'kcal' | 'protein' | 'fat' | 'carbs' | 'sugars' | 'fiber' | 'sodium' | 'iron' | 'zinc' | 'calcium' | 'vitaminC' | 'vitaminD';
/** Allergens parents are usually asked to introduce one at a time. */
export type Allergen = 'milk' | 'egg' | 'peanut' | 'treeNut' | 'soy' | 'wheat' | 'fish' | 'shellfish' | 'sesame';

export type FoodProduct = {
  source: 'off' | 'usda';
  /** Barcode for packaged food, database id for generic food. */
  code: string;
  name: string;
  brand?: string;
  per100g: Nutrients;
  /** The label's serving, e.g. { grams: 113, label: '1 pouch' }. */
  serving?: { grams: number; label: string };
  /** One countable piece for whole foods, e.g. { grams: 50, label: 'large egg' }, so amounts are "½ egg", not spoonfuls. */
  unit?: { grams: number; label: string };
  allergens?: Allergen[];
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
  sleep: SleepData;
  breast: BreastData;
  bottle: BottleData;
  solids: SolidsData;
  pump: PumpData;
  diaper: DiaperData;
  growth: GrowthData;
  medicine: MedicineData;
  temperature: TemperatureData;
  symptom: SymptomData;
  doctor: DoctorData;
  activity: ActivityData;
  note: NoteData;
  milestone: MilestoneData;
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

/** Asked as "Gender" on setup; growth charts will need it. Empty when the family prefers not to say. */
export type BabySex = 'girl' | 'boy';

export type Baby = {
  id: string;
  familyId: string;
  name: string;
  birthDate: string; // YYYY-MM-DD
  sex: BabySex | null;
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
  /** Reminders wait until quiet hours end, unless they're marked to come through anyway. */
  quietHours: boolean;
  quietStart: string; // "HH:MM"
  quietEnd: string;
  /** "Sleep timer running 4h — still asleep?" and the like. */
  timerAlerts: boolean;
};

export type Units = Pick<Settings, 'units' | 'weight' | 'length' | 'temperature'>;

// ---------- reminders (spec §8) ----------

export type ReminderType = 'feed' | 'diaper' | 'pump' | 'medicine' | 'nap' | 'appointment' | 'custom';

export type ReminderData = {
  /** Text for custom and appointment reminders. */
  title?: string;
  /** Hours after the last feed, diaper, pump or dose. */
  every?: number;
  /** Daily times, "HH:MM". */
  times?: string[];
  /** Days of the week for daily times, 0 = Sunday. Empty or missing = every day. */
  days?: number[];
  /** One-off time (appointments). */
  at?: number;
  /** Minutes before the age-based nap window opens. */
  lead?: number;
  /** Which medicine, and the dose "Mark given" logs. */
  medicine?: { name: string; dose: number; unit: MedicineData['unit'] };
  /** Fires during quiet hours too (medicine by default). */
  loud?: boolean;
};

export type Reminder = {
  id: string;
  babyId: string;
  type: ReminderType;
  data: ReminderData;
  /** Caregiver ids whose phones get it; empty = everyone. */
  recipients: string[];
  enabled: boolean;
  createdById: string;
  updatedAt: number;
};
