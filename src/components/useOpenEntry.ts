import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp, useMe } from '@/data/AppState';
import type { AnyEntry } from '@/data/types';
import { canEdit } from '@/lib/permissions';
import { describeEntry } from '@/lib/summary';
import { formatClock } from '@/lib/time';

/** Opens an entry for editing, or just shows its details when this person may not change it. */
export function useOpenEntry() {
  const router = useRouter();
  const me = useMe();
  const { settings } = useApp();
  return (e: AnyEntry) => {
    if (canEdit(me, e.createdById)) {
      router.push({ pathname: `/log/${e.type}`, params: { id: e.id } });
      return;
    }
    const d = describeEntry(e, settings);
    Alert.alert(d.title, [formatClock(e.startTime, settings.use24h), d.detail, e.notes && d.detail.includes(e.notes) ? null : e.notes, `Logged by ${e.createdBy}`].filter(Boolean).join('\n'));
  };
}
