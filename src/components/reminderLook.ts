import type { ReminderType } from '@/data/types';
import type { CategoryKey } from '@/theme/tokens';
import type { IconName } from './Icon';

/** Icon and category color for each kind of reminder. */
export const REMINDER_LOOK: Record<ReminderType, { icon: IconName; color: CategoryKey }> = {
  feed: { icon: 'bottle', color: 'bottle' },
  diaper: { icon: 'diaper', color: 'diaper' },
  pump: { icon: 'pump', color: 'pump' },
  medicine: { icon: 'medicine', color: 'medicine' },
  nap: { icon: 'sleep', color: 'sleep' },
  appointment: { icon: 'doctor', color: 'doctor' },
  custom: { icon: 'clock', color: 'note' },
};
