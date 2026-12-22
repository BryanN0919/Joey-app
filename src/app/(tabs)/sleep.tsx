import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import { useSleepPlan } from '@/components/PlanOption';
import { Alert, Pressable, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import * as Haptics from 'expo-haptics';
import { BabySwitcher } from '@/components/BabyPicker';
import { Icon } from '@/components/Icon';
import { useTabPad } from '@/components/TimerPill';
import { useSaved } from '@/components/Toast';
import { EmptyState } from '@/components/EmptyState';
import { RollingText } from '@/components/RollingText';
import { Button, Card, Row, Screen, T } from '@/components/ui';
import { useOpenEntry } from '@/components/useOpenEntry';
import { canLog } from '@/lib/permissions';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { startSleep, stopSleep, undoStopSleep } from '@/data/actions';
import { useLiveQuery, useNow } from '@/data/hooks';
import { clearTimer, entriesBetween, lastEntryOfTypes } from '@/data/repo';
import type { AnyEntry, Entry } from '@/data/types';
import { planRestOfDay } from '@/lib/sleep';
import { learnRhythm, predictNap, LEARN_AFTER } from '@/lib/insights';
import { isCheckInReady } from '@/lib/sleepPlan';
import { DAY, formatAge, formatClock, formatDuration, startOfDay } from '@/lib/time';
import { elapsed, isRunning } from '@/lib/timer';
import { useTheme } from '@/theme/theme';

/** S-SLEEP-01 Sleep Home. Nap windows start from the age range and learn from this baby's own naps. */
export default function SleepHome() {
  const db = useSQLiteContext();
  const saved = useSaved();
  const baby = useBaby();
  const { settings, timer } = useApp();
  const tabPad = useTabPad();
  const { c, cat, dark } = useTheme();
  const k = cat('sleep');
  const now = useNow(1000);
  const day = startOfDay(now);
  const person = useMe();
  const me = person.id;
  const openEntry = useOpenEntry();
  const router = useRouter();
  const sleepPlan = useSleepPlan(baby.id);
  const planNote = !sleepPlan ? 'Make a plan' : sleepPlan.finishedAt !== null ? 'Complete' : isCheckInReady(sleepPlan, now) ? 'Check-in ready' : `Week ${sleepPlan.week + 1} of ${sleepPlan.weeks.length}`;
  const sleepTimer = timer('sleep');
  const fmt = (t: number) => formatClock(t, settings.use24h);

  const lastSleep = useLiveQuery((d) => lastEntryOfTypes(d, baby.id, ['sleep']), ['entries'], [baby.id]);
  const recent = useLiveQuery((d) => entriesBetween(d, baby.id, day - DAY / 2, day + DAY), ['entries'], [baby.id, day]) ?? [];
  const sleeps = recent.filter((e): e is Entry<'sleep'> => e.type === 'sleep');
  const todays = sleeps.filter((e) => (e.endTime ?? now) > day && e.data.kind === 'nap').sort((a, b) => a.startTime - b.startTime);
  const lastNight = sleeps.find((e) => e.data.kind === 'night' && e.endTime && e.endTime > day - DAY / 4);

  const lastWake = lastSleep?.endTime ?? null;
  const history = useLiveQuery((d) => entriesBetween(d, baby.id, day - 14 * DAY, day + DAY), ['entries'], [baby.id, day]) ?? NO_ENTRIES;
  const minute = Math.floor(now / 60_000);
  const rhythm = useMemo(() => learnRhythm(history, baby.birthDate, minute * 60_000, lastWake ?? minute * 60_000), [history, baby.birthDate, minute, lastWake]);
  const band = rhythm.band;
  const learned = rhythm.personalized;
  const win = !sleepTimer && lastWake ? predictNap(lastWake, rhythm) : null;
  const plan = !sleepTimer && lastWake ? planRestOfDay(lastWake, baby.birthDate, now, 19.5, learned ? rhythm : undefined) : [];
  const winMin = Math.round(rhythm.mid - rhythm.half);
  const winMax = Math.round(rhythm.mid + rhythm.half);

  const onSleep = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (sleepTimer) {
      const snap = sleepTimer;
      const id = await stopSleep(db, sleepTimer, me);
      saved('Sleep saved', () => undoStopSleep(db, id, snap, me));
    } else {
      await startSleep(db, baby.id, me);
      saved('Sleep started', () => clearTimer(db, baby.id, 'sleep'));
    }
  };

  const heroFg = dark ? c.ink : '#FFFFFF';
  const heroSoft = dark ? c.muted : '#DCDDF6';

  return (
    <Screen bottomPad={tabPad}>
      <T size={24} weight="800">
        Sleep
      </T>
      <BabySwitcher />

      <View style={{ backgroundColor: dark ? c.surface : '#3E42A0', borderRadius: 26, padding: 20, gap: 6, overflow: 'hidden', borderWidth: dark ? 1 : 0, borderColor: c.line }}>
        <View style={{ position: 'absolute', right: -36, top: -34, opacity: 0.12 }}>
          <Icon name="sleep" size={170} color={heroFg} strokeWidth={0.8} />
        </View>
        {sleepTimer ? (
          <>
            <T size={13} weight="800" color={heroSoft}>
              {isRunning(sleepTimer.segments) ? 'Asleep for' : 'Sleep paused'}
            </T>
            <T size={34} weight="800" color={heroFg}>
              {formatDuration(elapsed(sleepTimer.segments, now))}
            </T>
            <T size={15} color={heroSoft}>
              Since {fmt(sleepTimer.segments[0].start)}
            </T>
          </>
        ) : win ? (
          <>
            <Row>
              <T size={13} weight="800" color={heroSoft}>
                Next nap window
              </T>
              <View style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
                <T size={12} weight="800" color={heroFg}>
                  {learned ? `Learned from ${baby.name}` : 'Age-based'}
                </T>
              </View>
            </Row>
            <T size={32} weight="800" color={heroFg}>
              {fmt(win.start)} – {fmt(win.end)}
            </T>
            <T size={15} color={heroSoft}>
              {now < win.start ? `Opens in ${formatDuration(win.start - now)}` : now <= win.end ? 'Open now' : `Window passed ${formatDuration(now - win.end)} ago`}
            </T>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                Alert.alert(
                  'Why this time?',
                  learned
                    ? `Over the last two weeks ${baby.name} has usually been ready to sleep after ${winMin}–${winMax} minutes awake, with naps of about ${formatDuration(rhythm.napMin * 60_000)}. This is learned from ${rhythm.samples} logged naps, counting recent days and naps at this time of day most. ${baby.name} woke at ${fmt(lastWake!)}, so the window opens at ${fmt(win.start)}.\n\nThe typical range at ${formatAge(baby.birthDate, now)} is ${band.min}–${band.max} minutes.\n\nGeneral information only, not medical advice.`
                    : `${baby.name} is ${formatAge(baby.birthDate, now)}. Babies this age are often awake about ${band.min}–${band.max} minutes between sleeps. ${baby.name} woke at ${fmt(lastWake!)}, so the window opens at ${fmt(win.start)}.\n\nJoey is learning ${baby.name}'s own rhythm: ${rhythm.samples} of ${LEARN_AFTER} naps logged so far. Windows get more personal with every nap.\n\nGeneral information only, not medical advice.`,
                )
              }
              style={{ alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: dark ? c.line : 'rgba(255,255,255,0.6)', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}
            >
              <Icon name="info" size={16} color={heroFg} strokeWidth={2.4} />
              <T size={14} weight="800" color={heroFg}>
                Why this time?
              </T>
            </Pressable>
          </>
        ) : (
          <>
            <T size={13} weight="800" color={heroSoft}>
              Next nap window
            </T>
            <T size={20} weight="800" color={heroFg}>
              Log a sleep to see {baby.name}'s next window
            </T>
          </>
        )}
      </View>

      <Row style={{ backgroundColor: k.tile, borderRadius: 22, padding: 14, paddingLeft: 18, justifyContent: 'space-between' }}>
        <View>
          <T size={13} weight="800" color={k.ink}>
            {sleepTimer ? 'Asleep for' : 'Awake for'}
          </T>
          <RollingText size={26} weight="800">
            {sleepTimer ? formatDuration(elapsed(sleepTimer.segments, now)) : lastWake ? formatDuration(now - lastWake) : '—'}
          </RollingText>
        </View>
        {canLog(person) ? <Button label={sleepTimer ? 'Stop' : 'Start sleep'} icon={sleepTimer ? 'stop' : 'play'} big color={k.icon} textColor={dark ? '#0E0A08' : '#FFFFFF'} onPress={onSleep} /> : null}
      </Row>

      <Card style={{ paddingVertical: 10 }}>
        <T size={16} weight="800" style={{ marginBottom: 4 }}>
          Today's schedule
        </T>
        {todays.length === 0 && plan.length === 0 ? (
          <EmptyState compact prop="sleep" title="No naps yet today" text="Naps you log today show up here, with the rest of the day estimated." />
        ) : null}
        {todays.map((e, i) => (
          <SchedRow key={e.id} label={`Nap ${i + 1}`} note={e.endTime ? formatDuration(e.endTime - e.startTime) : 'in progress'} time={`${fmt(e.startTime)} – ${e.endTime ? fmt(e.endTime) : 'now'}`} state="done" onPress={() => openEntry(e)} />
        ))}
        {plan.map((p, i) => (
          <SchedRow
            key={`p${i}`}
            label={p.kind === 'bedtime' ? 'Bedtime' : `Nap ${todays.length + i + 1}`}
            note={i === 0 && p.kind === 'nap' ? 'Next · estimated' : 'Estimated'}
            time={`~${fmt(p.start)}`}
            state={i === 0 ? 'next' : 'later'}
          />
        ))}
      </Card>

      <Card style={{ gap: 10 }}>
        <T size={16} weight="800">
          Last night
        </T>
        {lastNight && lastNight.endTime ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 }}>
            <Fact label="Bedtime" value={fmt(lastNight.startTime)} />
            <Fact label="Woke up" value={fmt(lastNight.endTime)} />
            <Fact label="Night sleep" value={formatDuration(lastNight.endTime - lastNight.startTime)} />
          </View>
        ) : (
          <EmptyState compact prop={{ icon: 'clock', tile: k.tile, color: k.icon }} title="No night sleep yet" text="Start the timer at bedtime, or log last night, to see bedtime, wake-up and total sleep here." />
        )}
      </Card>

      <Card tint={dark ? c.surface : '#F3F1FB'} style={{ gap: 4 }}>
        <T size={13} weight="800" color={k.ink}>
          Typical at {formatAge(baby.birthDate, now)}
        </T>
        <T size={15}>
          Awake {band.min}–{band.max} min between sleeps · {band.naps} a day
        </T>
      </Card>

      <Row gap={10}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Sleep plan. ${planNote}`}
          onPress={() => router.push('/sleep-plan')}
          style={({ pressed }) => ({ flex: 1, minHeight: 80, borderRadius: 20, backgroundColor: k.tile, padding: 12, justifyContent: 'space-between', opacity: pressed ? 0.85 : 1 })}
        >
          <T size={14} weight="800" color={k.ink}>
            Sleep plan
          </T>
          <T size={11} weight="800" color={k.ink}>
            {planNote}
          </T>
        </Pressable>
        {['Age schedules', 'White noise'].map((l) => (
          <View key={l} style={{ flex: 1, minHeight: 80, borderRadius: 20, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, padding: 12, justifyContent: 'space-between', opacity: 0.6 }}>
            <T size={14} weight="800">
              {l}
            </T>
            <T size={11} muted>
              Soon
            </T>
          </View>
        ))}
      </Row>

      <T size={11} muted style={{ textAlign: 'center' }}>
        General information only, not medical advice.
      </T>
    </Screen>
  );
}

function SchedRow({ label, note, time, state, onPress }: { label: string; note: string; time: string; state: 'done' | 'next' | 'later'; onPress?: () => void }) {
  const { c, cat } = useTheme();
  const k = cat('sleep');
  return (
    <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, borderTopWidth: 1, borderTopColor: c.line }}>
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: state === 'done' ? k.icon : state === 'next' ? k.tile : 'transparent',
          borderWidth: state === 'done' ? 0 : 2,
          borderColor: state === 'next' ? k.icon : c.chipOff,
          borderStyle: state === 'later' ? 'dashed' : 'solid',
        }}
      >
        {state === 'done' ? <Icon name="check" size={14} color={c.surface} strokeWidth={3} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <T size={15} weight="800">
          {label}
        </T>
        <T size={12} muted>
          {note}
        </T>
      </View>
      <T size={14} weight="800" color={state === 'next' ? k.ink : state === 'done' ? c.ink : c.muted}>
        {time}
      </T>
    </Pressable>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ width: '33%' }}>
      <T size={12} weight="800" muted>
        {label}
      </T>
      <T size={16} weight="800">
        {value}
      </T>
    </View>
  );
}

/** Stable while the first query loads, so memoized insights don't recompute every tick. */
const NO_ENTRIES: AnyEntry[] = [];
