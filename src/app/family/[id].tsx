import { useState } from 'react';
import { Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, ChipGroup, IconButton, Row, Screen, SectionLabel, T } from '@/components/ui';
import { useBaby, useMe } from '@/data/AppState';
import { removeCaregiver, setCaregiverPermission } from '@/data/family';
import { useLiveQuery } from '@/data/hooks';
import { getCaregivers } from '@/data/repo';
import { useSync } from '@/data/sync/SyncProvider';
import type { Permission } from '@/data/types';
import { familyErrorText } from '@/lib/invites';
import { canManage, permissionLabel, PERMISSIONS, roleLabel } from '@/lib/permissions';
import { useTheme } from '@/theme/theme';

/** S-FAM-04 Caregiver Detail (permission and remove; per-baby access comes later). */
export default function CaregiverDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const baby = useBaby();
  const me = useMe();
  const { syncNow, waiting, refused } = useSync();
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  const list = useLiveQuery((d) => getCaregivers(d, me.familyId), ['family'], [me.familyId]);
  const person = list?.find((g) => g.id === id);
  const isMe = id === me.id;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const run = async (fn: () => Promise<unknown>, leave: boolean) => {
    setBusy(true);
    try {
      await fn();
      if (leave) back();
      await syncNow();
    } catch (err) {
      Alert.alert("Couldn't save", familyErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  const changeTo = (p: Permission) => {
    if (!person || p === person.permission) return;
    const go = () => run(() => setCaregiverPermission(id, p), false);
    if (!isMe) return go();
    Alert.alert('Lower your own access?', "You won't be able to change it back yourself.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Change', style: 'destructive', onPress: go },
    ]);
  };

  const unsent = isMe && waiting + refused ? ` ${waiting + refused} changes on this phone haven't synced and will be lost.` : '';
  const remove = () =>
    Alert.alert(
      isMe ? `Leave ${baby.name}'s family?` : `Remove ${person?.name}?`,
      isMe
        ? `${baby.name}'s data will be removed from this phone. What you logged stays with the family.${unsent}`
        : `They lose access, and ${baby.name}'s data is removed from their phone the next time it syncs. What they logged stays.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: isMe ? 'Leave' : 'Remove', style: 'destructive', onPress: () => run(() => removeCaregiver(id), true) },
      ],
    );

  return (
    <Screen bottomPad={60}>
      <Row gap={12}>
        <IconButton icon="chevronLeft" label="Back" onPress={back} />
        <T size={24} weight="800" style={{ flex: 1 }} numberOfLines={1}>
          {person ? (isMe ? `${person.name} (you)` : person.name) : list ? 'No longer in this family' : ''}
        </T>
      </Row>
      {person ? (
        <>
          <T size={16} muted>
            {roleLabel(person.role)}
          </T>
          <SectionLabel>Permission</SectionLabel>
          {canManage(me) ? (
            <ChipGroup options={PERMISSIONS} value={person.permission} onChange={(v) => v && !busy && changeTo(v)} color={c.primary} allowNone={false} />
          ) : (
            <T size={16}>{permissionLabel(person.permission)}</T>
          )}
          <T size={14} muted>
            {PERMISSIONS.find((p) => p.value === person.permission)?.detail}
          </T>
          {isMe || canManage(me) ? (
            <Button label={isMe ? 'Leave this family' : 'Remove from family'} variant="outline" color={c.danger} disabled={busy} onPress={remove} style={{ marginTop: 16 }} />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
