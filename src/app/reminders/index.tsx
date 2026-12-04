import { useCallback, useState } from 'react';
import { Linking, Pressable, Switch, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Icon } from '@/components/Icon';
import { REMINDER_LOOK } from '@/components/reminderLook';
import { TimeField } from '@/components/TimeField';
import { Button, Card, IconButton, Row, Screen, SectionLabel, T, ToggleRow } from '@/components/ui';
import { useApp, useMe } from '@/data/AppState';
import { useLiveQuery, useNow } from '@/data/hooks';
import { askForNotifications, notificationPermission, type Permission } from '@/data/notifications';
import { entriesSince, getReminders, setReminderEnabled, setSetting } from '@/data/repo';
import type { Reminder, ReminderType } from '@/data/types';
import { hhmmToTime, timeToHhmm } from '@/lib/clock';
import { canEdit, canLog } from '@/lib/permissions';
import { afterQuiet, describeReminder, isForMe, nextTimes } from '@/lib/reminders';
import { DAY, dayLabel, formatClock } from '@/lib/time';
import { useTheme } from '@/theme/theme';


const WAITING: Partial<Record<ReminderType, string>> = {
  feed: 'Starts after the next feed',
  diaper: 'Starts after the next diaper',
  pump: 'Starts after the next session',
  medicine: 'Starts after the next dose',
  nap: 'Starts when the baby wakes',
};

/** S-REM-01 Reminders list, with this phone's notification settings (S-REM-03). */
export default function Reminders() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { babies, timers, settings } = useApp();
  const me = useMe();
  const { c, cat } = useTheme();
  const now = useNow(30_000);
  const [permission, setPermission] = useState<Permission | null>(null);
  const reminders = useLiveQuery(getReminders, ['reminders', 'babies', 'family'], []) ?? [];
  const ids = babies.map((b) => b.id);
  const since = Math.floor(now / DAY) * DAY - 7 * DAY;
  const entries = useLiveQuery((d) => entriesSince(d, ids, since), ['entries'], [ids.join(), since]) ?? [];

  useFocusEffect(
    useCallback(() => {
      notificationPermission().then(setPermission);
    }, []),
  );

  const next = (r: Reminder) => {
    const baby = babies.find((b) => b.id === r.babyId);
    if (!baby) return '';
    if (!isForMe(r, me.id)) return r.enabled ? 'Not on this phone' : 'Off';
    const t = nextTimes(r, { entries, timers, baby, now })[0];
    if (!t) return WAITING[r.type] ?? 'Nothing coming up';
    const at = r.data.loud ?? r.type === 'medicine' ? t : afterQuiet(t, settings);
    return `Next: ${dayLabel(new Date(at).setHours(0, 0, 0, 0), now)}, ${formatClock(at, settings.use24h)}`;
  };

  const row = (r: Reminder, i: number) => {
    const look = REMINDER_LOOK[r.type];
    const k = cat(look.color);
    const mine = canEdit(me, r.createdById);
    const baby = babies.length > 1 ? babies.find((b) => b.id === r.babyId)?.name : null;
    return (
      <Pressable
        key={r.id}
        accessibilityRole="button"
        accessibilityLabel={`${describeReminder(r)}. ${next(r)}.${mine ? ' Edit' : ''}`}
        disabled={!mine}
        onPress={() => router.push({ pathname: '/reminders/edit', params: { id: r.id } })}
        style={{ minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, paddingVertical: 8 }}
      >
        <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: k.tile, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={look.icon} size={20} color={k.icon} />
        </View>
        <View style={{ flex: 1 }}>
          <T size={15} weight="800">
            {baby ? `${baby} · ${describeReminder(r)}` : describeReminder(r)}
          </T>
          <T size={13} muted>
            {next(r)}
          </T>
        </View>
        <Switch
          value={r.enabled}
          disabled={!mine}
          onValueChange={(v) => setReminderEnabled(db, r.id, v)}
          trackColor={{ true: c.primary, false: c.chipOff }}
          thumbColor="#FFFFFF"
          accessibilityLabel={`${describeReminder(r)} on`}
        />
      </Pressable>
    );
  };

  const on = reminders.filter((r) => r.enabled);
  const off = reminders.filter((r) => !r.enabled);

  return (
    <Screen bottomPad={60}>
      <Row gap={12}>
        <IconButton icon="chevronLeft" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/more'))} />
        <T size={24} weight="800">
          Reminders
        </T>
      </Row>

      {permission && permission !== 'granted' ? (
        <Card style={{ gap: 10, backgroundColor: c.warnSoft, borderWidth: 0 }}>
          <T size={15} weight="800" color={c.warnInk}>
            Notifications are off for Joey
          </T>
          <T size={14} color={c.warnInk}>
            Reminders can't reach this phone until they're turned on.
          </T>
          <Button
            label={permission === 'denied' ? 'Open settings' : 'Turn on notifications'}
            onPress={async () => (permission === 'denied' ? Linking.openSettings() : setPermission(await askForNotifications()))}
          />
        </Card>
      ) : null}

      {canLog(me) ? <Button label="New reminder" icon="plus" big onPress={() => router.push('/reminders/edit')} /> : null}

      {reminders.length === 0 ? (
        <Card style={{ gap: 6, alignItems: 'center', paddingVertical: 24 }}>
          <T size={17} weight="800">
            No reminders yet
          </T>
          <T size={14} muted style={{ textAlign: 'center' }}>
            Feed, diaper, medicine, nap window or anything else. Everyone in the family sees the same list.
          </T>
        </Card>
      ) : null}
      {on.length ? (
        <>
          <SectionLabel>On</SectionLabel>
          <Card style={{ paddingVertical: 2 }}>{on.map(row)}</Card>
        </>
      ) : null}
      {off.length ? (
        <>
          <SectionLabel>Off</SectionLabel>
          <Card style={{ paddingVertical: 2 }}>{off.map(row)}</Card>
        </>
      ) : null}

      <SectionLabel>On this phone</SectionLabel>
      <Card style={{ paddingVertical: 2 }}>
        <ToggleRow label="Quiet hours" value={settings.quietHours} onChange={(v) => setSetting(db, 'quietHours', v)} color={c.primary} last={!settings.quietHours} />
        {settings.quietHours ? (
          <>
            <TimeField label="From" mode="time" value={hhmmToTime(settings.quietStart, now)} onChange={(t) => setSetting(db, 'quietStart', timeToHhmm(t))} />
            <TimeField label="Until" mode="time" value={hhmmToTime(settings.quietEnd, now)} onChange={(t) => setSetting(db, 'quietEnd', timeToHhmm(t))} />
          </>
        ) : null}
        <ToggleRow label="Timers running long" value={settings.timerAlerts} onChange={(v) => setSetting(db, 'timerAlerts', v)} color={c.primary} last />
      </Card>
      <T size={13} muted>
        During quiet hours, reminders wait until they end. Medicine still comes through, and you can let any reminder through when you edit it. A reminder that counts from someone else&apos;s log moves once this phone has synced.
      </T>
    </Screen>
  );
}
