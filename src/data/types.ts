// Shapes match spec §15 (Data model). Times are epoch milliseconds.

export type EntryType = 'sleep' | 'breast' | 'bottle' | 'diaper';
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

export type EntryDataMap = {
  sleep: SleepData;
  breast: BreastData;
  bottle: BottleData;
  diaper: DiaperData;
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

export type Segment = { side?: Side; start: number; end?: number };

export type TimerType = 'sleep' | 'breast';

export type ActiveTimer = {
  id: string;
  babyId: string;
  type: TimerType;
  segments: Segment[];
  startedBy: string; // caregiver id
  updatedAt: number;
};

export type Baby = {
  id: string;
  familyId: string;
  name: string;
  birthDate: string; // YYYY-MM-DD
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
export type FamilyLink = { familyId: string; babyName: string | null; active: boolean };

export type Settings = {
  units: 'oz' | 'ml';
  use24h: boolean;
  /** Light or dark; 'system' follows the phone. Night Mode overrides it. */
  appearance: 'system' | 'light' | 'dark';
  nightMode: boolean;
};
