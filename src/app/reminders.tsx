import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { TimeField } from '@/components/TimeField';
import { Card, ChipGroup, Chip, IconButton, Row, Screen, SectionLabel, T, ToggleRow } from '@/components/ui';
import { useApp, useBaby } from '@/data/AppState';
import { allowNapReminders } from '@/data/napReminder';
import { setSetting } from '@/data/repo';
import type { EntryType, ReminderPrefs } from '@/data/types';
import { ALERT_TYPES, alertLabel, minutesLabel } from '@/lib/reminders';
import { useTheme } from '@/theme/theme';

const HOURS = [2, 2.5, 3, 3.5, 4].map((h) => ({ value: String(h), label: `${h}h` }));
const PUMP_HOURS = [2, 3, 4, 5, 6].map((h) => ({ value: String(h), label: `${h}h` }));

const toTime = (mins: number) => new Date(2026, 0, 1, Math.floor(mins / 60), mins % 60).getTime();
const toMinutes = (t: number) => new Date(t).getHours() * 60 + new Date(t).getMinutes();

/** Reminders and notifications on this phone: what to be reminded about, quiet hours, caregiver alerts. */
export default function Reminders() {
  const db = useSQLiteContext();
  const router = useRouter();
  const baby = useBaby();
  const { settings } = useApp();
  const { c } = useTheme();
  const r = settings.reminders;

  /** Saves a change; turning something on asks for notification permission first. */
  const update = async (next: ReminderPrefs, turningOn = false) => {
    if (turningOn && !(await allowNapReminders())) return;
    await setSetting(db, 'reminders', next);
  };

  return (
    <Screen bottomPad={60}>
      <Row gap={12}>
        <IconButton icon="chevronLeft" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/more'))} />
        <T size={24} weight="800" style={{ flex: 1 }}>
          Reminders
        </T>
      </Row>
      <T size={14} muted>
        Reminders follow what's logged, so they move when anyone in the family logs a feed or dose. They're set on this phone; each caregiver chooses their own.
      </T>

      <SectionLabel>Feeding and pumping</SectionLabel>
      <Card style={{ gap: 10 }}>
        <ToggleRow label="Feed reminders" value={r.feed.on} color={c.primary} onChange={(v) => update({ ...r, feed: { ...r.feed, on: v } }, v)} last={!r.feed.on} />
        {r.feed.on ? (
          <View style={{ gap: 8, paddingBottom: 6 }}>
            <T size={13} muted>{`Remind me this long after ${baby.name}'s last feed starts:`}</T>
            <ChipGroup allowNone={false} options={HOURS} value={String(r.feed.hours)} color={c.primary} onChange={(v) => v && update({ ...r, feed: { ...r.feed, hours: Number(v) } })} />
          </View>
        ) : null}
        <ToggleRow label="Pumping reminders" value={r.pump.on} color={c.primary} onChange={(v) => update({ ...r, pump: { ...r.pump, on: v } }, v)} last={!r.pump.on} />
        {r.pump.on ? (
          <View style={{ gap: 8, paddingBottom: 6 }}>
            <T size={13} muted>Remind me this long after the last pump:</T>
            <ChipGroup allowNone={false} options={PUMP_HOURS} value={String(r.pump.hours)} color={c.primary} onChange={(v) => v && update({ ...r, pump: { ...r.pump, hours: Number(v) } })} />
          </View>
        ) : null}
      </Card>

      <SectionLabel>Health</SectionLabel>
      <Card>
        <ToggleRow label="Medicine: next dose allowed" value={r.medicine} color={c.primary} onChange={(v) => update({ ...r, medicine: v }, v)} />
        <ToggleRow label="Checkups and follow-ups" value={r.visits} color={c.primary} onChange={(v) => update({ ...r, visits: v }, v)} last />
      </Card>
      <T size={12} muted>
        Medicine reminders use the minimum hours between doses saved with each medicine, and only say when another dose is allowed, never that one is needed. Checkups follow the usual schedule (1, 2, 4, 6, 9, 12, 15, 18 months…), when vaccines are often given, unless a visit is already logged. General information only, not medical advice.
      </T>

      <SectionLabel>From other caregivers</SectionLabel>
      <Card style={{ gap: 10 }}>
        <ToggleRow label="Tell me when someone logs" value={r.caregivers.on} color={c.primary} onChange={(v) => update({ ...r, caregivers: { ...r.caregivers, on: v } }, v)} last={!r.caregivers.on} />
        {r.caregivers.on ? (
          <View style={{ gap: 8, paddingBottom: 6 }}>
            <T size={13} muted>For example "Alex logged a bottle". Choose what you hear about:</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {ALERT_TYPES.map((t: EntryType) => {
                const on = r.caregivers.types.includes(t);
                return (
                  <Chip
                    key={t}
                    label={alertLabel(t)}
                    selected={on}
                    color={c.primary}
                    onPress={() => update({ ...r, caregivers: { ...r.caregivers, types: on ? r.caregivers.types.filter((x) => x !== t) : [...r.caregivers.types, t] } })}
                  />
                );
              })}
            </View>
          </View>
        ) : null}
      </Card>
      {r.caregivers.on ? (
        <T size={12} muted>
          Arrives when this phone syncs their entry, which happens while Joey is open or was used recently.
        </T>
      ) : null}

      <SectionLabel>Quiet hours</SectionLabel>
      <Card>
        <ToggleRow label="Quiet hours" value={r.quiet.on} color={c.primary} onChange={(v) => update({ ...r, quiet: { ...r.quiet, on: v } })} last={!r.quiet.on} />
        {r.quiet.on ? (
          <>
            <TimeField label="From" mode="time" value={toTime(r.quiet.start)} onChange={(t) => update({ ...r, quiet: { ...r.quiet, start: toMinutes(t) } })} />
            <TimeField label="Until" mode="time" value={toTime(r.quiet.end)} onChange={(t) => update({ ...r, quiet: { ...r.quiet, end: toMinutes(t) } })} last />
          </>
        ) : null}
      </Card>
      {r.quiet.on ? (
        <T size={12} muted>
          {`From ${minutesLabel(r.quiet.start, settings.use24h)} to ${minutesLabel(r.quiet.end, settings.use24h)}, reminders wait until quiet hours end and caregiver alerts stay silent. The nap window reminder has its own switch on Home.`}
        </T>
      ) : null}
    </Screen>
  );
}
