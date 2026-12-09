// Choices offered on the log sheets. Labels here are also used in the Timeline.
import type { ActivityData, ActivityKind, AllergySymptom, BabySex, DoctorData, MilestoneCategory, PumpData, Severity, SolidFood, SolidsData, TemperatureData } from '../data/types';

type Opt<V extends string> = { value: V; label: string };
export const labelOf = <V extends string>(opts: Opt<V>[], v: V | undefined) => opts.find((o) => o.value === v)?.label;

/** Asked when a baby is added (spec S-ONB-04). "Prefer not to say" is saved as empty. */
export const GENDERS: Opt<BabySex | 'unsaid'>[] = [
  { value: 'girl', label: 'Girl' },
  { value: 'boy', label: 'Boy' },
  { value: 'unsaid', label: 'Prefer not to say' },
];
export const sexFromGender = (g: BabySex | 'unsaid' | undefined): BabySex | null => (g === 'girl' || g === 'boy' ? g : null);

export const SEVERITY: Opt<Severity>[] = [
  { value: '1', label: 'Mild' },
  { value: '2', label: 'Moderate' },
  { value: '3', label: 'Severe' },
];

export const MEALS: Opt<NonNullable<SolidsData['meal']>>[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
  { value: 'snack', label: 'Snack' },
];
export const FOOD_AMOUNTS: Opt<NonNullable<SolidFood['amount']>>[] = [
  { value: 'taste', label: 'Taste' },
  { value: 'some', label: 'Some' },
  { value: 'lots', label: 'Lots' },
];
export const REACTIONS: Opt<NonNullable<SolidFood['reaction']>>[] = [
  { value: 'loved', label: 'Loved' },
  { value: 'liked', label: 'Liked' },
  { value: 'disliked', label: 'Disliked' },
  { value: 'refused', label: 'Refused' },
];
export const ALLERGY: Opt<AllergySymptom>[] = [
  { value: 'rash', label: 'Rash' },
  { value: 'hives', label: 'Hives' },
  { value: 'vomiting', label: 'Vomiting' },
  { value: 'swelling', label: 'Swelling' },
  { value: 'other', label: 'Other' },
];
export const COMMON_FOODS = ['Avocado', 'Banana', 'Sweet potato', 'Carrot', 'Peas', 'Apple', 'Pear', 'Oatmeal', 'Egg', 'Yogurt', 'Peanut butter', 'Chicken', 'Broccoli', 'Squash'];

export const DESTINATIONS: Opt<NonNullable<PumpData['destination']>>[] = [
  { value: 'fed', label: 'Fed now' },
  { value: 'fridge', label: 'Fridge' },
  { value: 'freezer', label: 'Freezer' },
];

export const TEMP_METHODS: Opt<NonNullable<TemperatureData['method']>>[] = [
  { value: 'forehead', label: 'Forehead' },
  { value: 'ear', label: 'Ear' },
  { value: 'armpit', label: 'Armpit' },
  { value: 'rectal', label: 'Rectal' },
  { value: 'oral', label: 'Oral' },
];

export const SYMPTOMS = ['Cough', 'Congestion', 'Fever', 'Vomiting', 'Diarrhea', 'Rash', 'Teething', 'Fussy', 'Spit-up', 'Other'];

export const VISITS: Opt<DoctorData['visitType']>[] = [
  { value: 'well', label: 'Well visit' },
  { value: 'sick', label: 'Sick visit' },
  { value: 'specialist', label: 'Specialist' },
  { value: 'er', label: 'ER' },
];
export const VACCINES = ['HepB', 'RSV', 'Rotavirus', 'DTaP', 'Hib', 'Pneumococcal', 'Polio', 'Flu', 'COVID-19', 'MMR', 'Chickenpox', 'HepA', 'Other'];

export const ACTIVITIES: Opt<ActivityKind>[] = [
  { value: 'tummy', label: 'Tummy time' },
  { value: 'bath', label: 'Bath' },
  { value: 'play', label: 'Play' },
  { value: 'outdoors', label: 'Outdoors' },
  { value: 'reading', label: 'Reading' },
  { value: 'skin', label: 'Skin-to-skin' },
  { value: 'screenfree', label: 'Screen-free time' },
  { value: 'custom', label: 'Custom' },
];
export const activityLabel = (a: ActivityData | undefined) => a?.customName || labelOf(ACTIVITIES, a?.activity) || 'Activity';

export const NOTE_TAGS = ['Memory', 'Question for doctor', 'Routine', 'Other'];

export const MILESTONE_CATEGORIES: Opt<MilestoneCategory>[] = [
  { value: 'motor', label: 'Motor' },
  { value: 'social', label: 'Social' },
  { value: 'language', label: 'Language' },
  { value: 'cognitive', label: 'Cognitive' },
];
export const MILESTONES: Record<MilestoneCategory, string[]> = {
  motor: ['Holds head up', 'Rolls over', 'Sits without support', 'Crawls', 'Pulls to stand', 'First steps'],
  social: ['First smile', 'First laugh', 'Knows familiar faces', 'Plays peekaboo', 'Waves bye-bye', 'Claps hands'],
  language: ['Coos', 'Babbles', 'Turns to own name', 'Says mama or dada', 'First word'],
  cognitive: ['Follows things with eyes', 'Reaches for a toy', 'Passes a toy hand to hand', 'Looks for hidden things', 'Points at things'],
};
