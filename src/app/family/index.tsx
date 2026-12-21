import { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { BabyAvatar } from '@/components/BabyPicker';
import { Icon } from '@/components/Icon';
import { Button, Card, IconButton, Row, Screen, SectionLabel, T } from '@/components/ui';
import { useApp, useBabyNames, useMe } from '@/data/AppState';
import { pendingInvites, revokeInvite, type Invite } from '@/data/family';
import { useLiveQuery, useNow } from '@/data/hooks';
import { getCaregivers, getFamilies, switchFamily } from '@/data/repo';
import { familyErrorText } from '@/lib/invites';
import { canManage, permissionLabel, roleLabel } from '@/lib/permissions';
import { formatAge, formatAgo, formatShortDate } from '@/lib/time';
import { useTheme } from '@/theme/theme';

/** S-FAM-01 Family Overview. */
export default function Family() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { babies } = useApp();
  const names = useBabyNames();
  const me = useMe();
  const { c } = useTheme();
  const now = useNow(60_000);
  const manage = canManage(me);
  const caregivers = useLiveQuery((d) => getCaregivers(d, me.familyId), ['family', 'entries'], [me.familyId]) ?? [];
  const families = useLiveQuery(getFamilies, ['family', 'babies'], []) ?? [];
  const [invites, setInvites] = useState<Invite[]>([]);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const loadInvites = useCallback(async () => {
    if (!manage || !me.familyId) return;
    try {
      setInvites(await pendingInvites(me.familyId));
      setInviteError(null);
    } catch (err) {
      setInviteError(familyErrorText(err));
    }
  }, [manage, me.familyId]);
  useFocusEffect(
    useCallback(() => {
      loadInvites();
    }, [loadInvites]),
  );

  const cancelInvite = (i: Invite) =>
    Alert.alert('Cancel this invite?', 'Its code will stop working.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel invite',
        style: 'destructive',
        onPress: async () => {
          try {
            await revokeInvite(i.id);
          } catch (err) {
            Alert.alert("Couldn't cancel", familyErrorText(err));
          }
          loadInvites();
        },
      },
    ]);

  return (
    <Screen bottomPad={60}>
      <Row gap={12}>
        <IconButton icon="chevronLeft" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <T size={24} weight="800" style={{ flex: 1 }} numberOfLines={1}>
          {`${names}'s family`}
        </T>
      </Row>

      <SectionLabel>{babies.length > 1 ? 'Babies' : 'Baby'}</SectionLabel>
      <Card style={{ gap: 12 }}>
        {babies.map((b) => (
          <Row key={b.id} gap={12}>
            <BabyAvatar name={b.name} sex={b.sex} />
            <View style={{ flex: 1 }}>
              <T size={16} weight="800">
                {b.name}
              </T>
              <T size={13} muted>
                {formatAge(b.birthDate, now)}
              </T>
            </View>
          </Row>
        ))}
        {manage ? <Button label="Add another baby" icon="plus" variant="outline" onPress={() => router.push('/baby/add')} /> : null}
      </Card>

      <SectionLabel>Caregivers</SectionLabel>
      <Card style={{ paddingVertical: 2 }}>
        {caregivers.map((g, i) => (
          <Pressable
            key={g.id}
            accessibilityRole="button"
            accessibilityLabel={`${g.name}, ${roleLabel(g.role)}, ${permissionLabel(g.permission)}`}
            onPress={() => router.push({ pathname: '/family/[id]', params: { id: g.id } })}
            style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}
          >
            <View style={{ flex: 1 }}>
              <T size={16} weight="800">
                {g.id === me.id ? `${g.name} (you)` : g.name}
              </T>
              <T size={13} muted>
                {`${roleLabel(g.role)} · ${permissionLabel(g.permission)}${g.lastLoggedAt ? ` · logged ${formatAgo(g.lastLoggedAt, now)}` : ''}`}
              </T>
            </View>
            <Icon name="chevronRight" size={18} color={c.muted} />
          </Pressable>
        ))}
      </Card>

      {manage ? (
        <>
          <Button label="Invite a caregiver" icon="plus" big onPress={() => router.push('/family/invite')} />
          {invites.length || inviteError ? <SectionLabel>Waiting to join</SectionLabel> : null}
          {inviteError ? (
            <T size={14} muted>
              {inviteError}
            </T>
          ) : null}
          {invites.map((i) => (
            <Card key={i.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <T size={15} weight="800">{`${roleLabel(i.role)} · ${permissionLabel(i.permission)}`}</T>
                <T size={13} muted>{`Expires ${formatShortDate(i.expires_at)}`}</T>
              </View>
              <Button label="Cancel" variant="ghost" color={c.danger} accessibilityLabel={`Cancel invite for ${roleLabel(i.role)}`} onPress={() => cancelInvite(i)} />
            </Card>
          ))}
        </>
      ) : null}

      {families.length > 1 ? (
        <>
          <SectionLabel>Your families</SectionLabel>
          {families.map((f) => (
            <Button
              key={f.familyId}
              label={f.active ? `${f.babyName ?? 'Family'} · showing now` : `Switch to ${f.babyName ?? 'family'}`}
              variant="outline"
              disabled={f.active}
              onPress={async () => {
                if (!(await switchFamily(db, f.familyId))) Alert.alert('Not ready yet', "This family hasn't finished downloading. Try again in a moment.");
              }}
            />
          ))}
        </>
      ) : null}
      <Button label="I have an invite" variant="ghost" onPress={() => router.push('/join')} />
    </Screen>
  );
}
