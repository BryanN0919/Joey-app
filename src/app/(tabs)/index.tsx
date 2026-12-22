import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Haptics from 'expo-haptics';
import { BabySwitcher } from '@/components/BabyPicker';
import { DayBar } from '@/components/DayBar';
import { JoeyMascot, type JoeyMood } from '@/components/JoeyMascot';
import { EmptyState } from '@/components/EmptyState';
import { RollingText } from '@/components/RollingText';
import { Icon, type IconName } from '@/components/Icon';
import { useTabPad } from '@/components/TimerPill';
import { useSaved } from '@/components/Toast';
import { useSleepPlan } from '@/components/PlanOption';
import { isCheckInReady } from '@/lib/sleepPlan';
import { Button, Card, IconButton, Row, Screen, T } from '@/components/ui';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { takeCelebration } from '@/data/celebrate';
import { logEntry, startSleep, stopSleep, undoStopSleep } from '@/data/actions';
import { useLiveQuery, useNow } from '@/data/hooks';
import { usePendingInvite } from '@/data/pendingInvite';
import { syncText, useSync } from '@/data/sync/SyncProvider';
import { clearTimer, entriesBetween, lastEntryOfTypes, setSetting } from '@/data/repo';
import type { AnyEntry, Units } from '@/data/types';
import { canLog } from '@/lib/permissions';
import { learnRhythm, napReminderAt, patternAlerts, predictNap, sleepRecap, LEARN_AFTER, REMIND_BEFORE_MIN, type PatternAlert } from '@/lib/insights';
import { allowNapReminders, useNapReminder, useOpenFromNapReminder } from '@/data/napReminder';
import { describeEntry, formatAmount, summarizeDay } from '@/lib/summary';
import { DAY, formatAgo, formatClock, formatAge, formatDuration, formatShortDate, startOfDay } from '@/lib/time';
import { elapsed, isRunning, runningSide } from '@/lib/timer';
import { useTheme } from '@/theme/theme';
import type { CategoryKey } from '@/theme/tokens';

/** S-HOME-01 Home Dashboard */
export default function Home() {
  const db = useSQLiteContext();
  const router = useRouter();
  const saved = useSaved();
  const baby = useBaby();
  const { settings, timer } = useApp();
  const tabPad = useTabPad();
  const { c, cat, dark, brand } = useTheme();
  const now = useNow(1000);
  const dayStart = startOfDay(now);
  const person = useMe();
  const me = person.id;
  const mayLog = canLog(person);
  usePendingInvite();
  const syncNote = syncText(useSync());

  const today = useLiveQuery((d) => entriesBetween(d, baby.id, dayStart, dayStart + DAY), ['entries'], [baby.id, dayStart]) ?? [];
  const lastSleep = useLiveQuery((d) => lastEntryOfTypes(d, baby.id, ['sleep']), ['entries'], [baby.id]);
  const lastFeed = useLiveQuery((d) => lastEntryOfTypes(d, baby.id, ['breast', 'bottle']), ['entries'], [baby.id]);
  const lastBreast = useLiveQuery((d) => lastEntryOfTypes(d, baby.id, ['breast']), ['entries'], [baby.id]);
  const lastDiaper = useLiveQuery((d) => lastEntryOfTypes(d, baby.id, ['diaper']), ['entries'], [baby.id]);

  // Two weeks of log, for the learned nap window, the daily recap and pattern alerts.
  const history = useLiveQuery((d) => entriesBetween(d, baby.id, dayStart - 14 * DAY, dayStart + DAY), ['entries'], [baby.id, dayStart]) ?? NO_ENTRIES;

  const sleepPlan = useSleepPlan(baby.id);
  const checkInReady = !!sleepPlan && isCheckInReady(sleepPlan, now);

  const lastPump = useLiveQuery((d) => lastEntryOfTypes(d, baby.id, ['pump']), ['entries'], [baby.id]);
  const pumping = lastPump && now - lastPump.startTime < 7 * DAY; // only families who pump see the card

  const sleepTimer = timer('sleep');
  const breastTimer = timer('breast');
  const asleep = !!sleepTimer;
  const lastWake = lastSleep?.endTime ?? null;
  const summary = summarizeDay(today, dayStart, dayStart + DAY, now, settings.units);
  const s = cat('sleep');

  const onSleepButton = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (sleepTimer) {
      const snapshot = sleepTimer;
      const id = await stopSleep(db, sleepTimer, me);
      saved('Sleep saved', () => undoStopSleep(db, id, snapshot, me));
    } else {
      await startSleep(db, baby.id, me);
      saved('Sleep started', () => clearTimer(db, baby.id, 'sleep'));
    }
  };

  const logWet = async () => {
    const undo = await logEntry(db, { babyId: baby.id, type: 'diaper', startTime: Date.now(), data: { kind: 'wet' } }, me);
    saved('Wet diaper logged', undo);
  };

  const nextSide = lastBreast?.type === 'breast' ? (lastBreast.data.lastSide === 'left' ? 'Right' : 'Left') : null;
  // Insights only need to change once a minute, not on every timer tick.
  const minute = Math.floor(now / 60_000);
  const insights = useMemo(() => {
    const t = minute * 60_000;
    return {
      rhythm: learnRhythm(history, baby.birthDate, t, lastWake ?? t),
      recap: sleepRecap(history, t, baby.name, baby.sex),
      alerts: patternAlerts(history, t, baby.name),
    };
  }, [history, baby.birthDate, baby.name, baby.sex, minute, lastWake]);
  const nap = !asleep && lastWake ? predictNap(lastWake, insights.rhythm) : null;
  const learned = insights.rhythm.personalized;

  useNapReminder({
    enabled: settings.napReminders && !settings.nightMode,
    babyId: baby.id,
    babyName: baby.name,
    at: nap ? napReminderAt(nap, now) : null,
    windowStart: nap?.start ?? null,
    use24h: settings.use24h,
  });
  const openSleep = useCallback((path: '/sleep' | '/sleep-plan/check-in') => (path === '/sleep' ? router.navigate(path) : router.push(path)), [router]);
  useOpenFromNapReminder(openSleep);
  const toggleReminders = async () => {
    Haptics.selectionAsync().catch(() => {});
    if (settings.napReminders) return setSetting(db, 'napReminders', false);
    if (await allowNapReminders()) {
      await setSetting(db, 'napReminders', true);
      saved(`Reminder set for ${REMIND_BEFORE_MIN} min before each nap window`);
    }
  };
  const firstDay = lastFeed === null && lastSleep === null && lastDiaper === null && !asleep;

  // Joey's mood: a one-off moment (wave on launch, cheer for a milestone) wins; otherwise sleep with the baby.
  const [joeyMoment, setJoeyMoment] = useState<'wave' | 'cheer' | null>(() => (wavedThisLaunch ? null : 'wave'));
  useEffect(() => {
    wavedThisLaunch = true;
  }, []);
  // A milestone was just saved: cheer once Home is back on screen and the sheet has slid away.
  useFocusEffect(
    useCallback(() => {
      if (!takeCelebration()) return;
      const t = setTimeout(() => setJoeyMoment('cheer'), 450);
      return () => clearTimeout(t);
    }, []),
  );
  const joeyMood: JoeyMood = joeyMoment ?? (asleep ? 'sleep' : 'idle');

  return (
    <Screen bottomPad={tabPad}>
      {/* Header */}
      <Row style={{ justifyContent: 'space-between' }}>
        <BabySwitcher note={[formatShortDate(now), syncNote].filter(Boolean).join(' · ')} />
        <IconButton icon={settings.nightMode ? 'sun' : 'sleep'} label={settings.nightMode ? 'Turn off Night Mode' : 'Turn on Night Mode'} onPress={() => setSetting(db, 'nightMode', !settings.nightMode)} />
      </Row>

      {/* Girl / boy brand card. Hidden in Night Mode and when no sex is set. */}
      {brand.mascot && !settings.nightMode ? (
        <View style={{ backgroundColor: brand.tint, borderRadius: 26, paddingVertical: 14, paddingLeft: 20, paddingRight: 116, minHeight: 112, justifyContent: 'center', zIndex: 1 }}>
          <T size={20} weight="800" color={c.primary}>
            {greeting(now)}, {baby.name}!
          </T>
          <T size={13} weight="600" muted>
            {formatAge(baby.birthDate, now)} old today
          </T>
          {/* Vertically centered and fully inside the card. Waves on launch, sleeps with the baby, cheers for milestones. */}
          <View pointerEvents="none" style={{ position: 'absolute', right: 10, top: 6, bottom: 6, width: 104, justifyContent: 'center' }}>
            <JoeyMascot source={brand.mascot} sleepingSource={brand.sleeping} size={104} mood={joeyMood} onDone={() => setJoeyMoment(null)} />
          </View>
        </View>
      ) : null}

      {/* Sleep hero */}
      <Pressable accessibilityRole="button" accessibilityLabel={mayLog ? 'Open sleep log' : 'Open sleep'} onPress={() => (mayLog ? router.push('/log/sleep') : router.navigate('/sleep'))}>
        <View style={{ backgroundColor: s.tile, borderRadius: 26, padding: 18, paddingLeft: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -28, top: -30, opacity: 0.16 }}>
            <Icon name="sleep" size={150} color={s.icon} strokeWidth={1} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Row gap={6}>
              <Icon name="sleep" size={18} color={s.ink} strokeWidth={2.2} />
              <T size={14} weight="800" color={s.ink}>
                {asleep ? (isRunning(sleepTimer.segments) ? 'Asleep for' : 'Sleep paused') : 'Awake for'}
              </T>
            </Row>
            <RollingText size={36} weight="800" style={{ letterSpacing: -0.5 }}>
              {asleep ? formatDuration(elapsed(sleepTimer.segments, now)) : lastWake ? formatDuration(now - lastWake) : '—'}
            </RollingText>
            <T size={13} weight="600" muted>
              {asleep ? `Started ${formatClock(sleepTimer.segments[0].start, settings.use24h)}` : lastWake ? `Woke ${formatClock(lastWake, settings.use24h)} · by ${lastSleep?.updatedBy}` : 'No sleep logged yet'}
            </T>
          </View>
          {mayLog ? <Button label={asleep ? 'Stop' : 'Start sleep'} icon={asleep ? 'stop' : 'play'} big color={s.icon} textColor={dark ? '#0E0A08' : '#FFFFFF'} onPress={onSleepButton} /> : null}
        </View>
      </Pressable>

      {/* Since-last cards */}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <SinceCard
          k="breast"
          icon="breast"
          label={breastTimer ? 'Feeding now' : 'Last feed'}
          value={breastTimer ? formatDuration(elapsed(breastTimer.segments, now)) : lastFeed ? formatAgo(lastFeed.endTime ?? lastFeed.startTime, now) : '—'}
          detail={breastTimer ? `${runningSide(breastTimer.segments) === 'right' ? 'Right' : 'Left'} side` : lastFeed ? shortFeed(lastFeed, settings) : 'No feeds yet'}
          chip={!breastTimer && nextSide ? `Next side: ${nextSide}` : undefined}
          onPress={() => !mayLog ? router.navigate('/timeline') : router.push(lastFeed?.type === 'bottle' && !breastTimer ? '/log/bottle' : '/log/breast')}
        />
        <SinceCard
          k="diaper"
          icon="diaper"
          label="Last diaper"
          value={lastDiaper ? formatAgo(lastDiaper.startTime, now) : '—'}
          detail={lastDiaper ? `${describeEntry(lastDiaper, settings).title.replace(' diaper', '')} · by ${lastDiaper.createdBy}` : 'None yet'}
          onPress={() => (mayLog ? router.push('/log/diaper') : router.navigate('/timeline'))}
        />
      </View>

      {pumping ? (
        <Row>
          <SinceCard
            k="pump"
            icon="pump"
            label="Last pump"
            value={formatAgo(lastPump.endTime ?? lastPump.startTime, now)}
            detail={describeEntry(lastPump, settings).title}
            onPress={() => (mayLog ? router.push('/log/pump') : router.navigate('/timeline'))}
          />
        </Row>
      ) : null}

      {firstDay && mayLog ? (
        <EmptyState
          prop="bottle"
          title="Log your first feed"
          text="Joey starts showing patterns and nap windows as soon as you log."
          action={{ label: 'Log a bottle', onPress: () => router.push('/log/bottle') }}
        />
      ) : null}

      {/* Next nap */}
      {nap ? (
        <Pressable accessibilityRole="button" onPress={() => router.navigate('/sleep')}>
          <Card style={{ gap: 10 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={8}>
                <T size={13} weight="800" color={s.ink}>
                  Next nap window
                </T>
                <View style={{ backgroundColor: learned ? s.tile : c.successSoft, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 }}>
                  <T size={12} weight="800" color={learned ? s.ink : dark ? c.ink : '#1E5B26'}>
                    {learned ? `Learned from ${baby.name}` : 'Age-based estimate'}
                  </T>
                </View>
              </Row>
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: settings.napReminders }}
                accessibilityLabel={`Remind me ${REMIND_BEFORE_MIN} minutes before the nap window`}
                hitSlop={10}
                onPress={toggleReminders}
                style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: settings.napReminders ? s.icon : 'transparent', borderWidth: settings.napReminders ? 0 : 1.5, borderColor: c.line }}
              >
                <Icon name={settings.napReminders ? 'bell' : 'bellOff'} size={18} color={settings.napReminders ? (dark ? '#0E0A08' : '#FFFFFF') : c.muted} strokeWidth={2.2} />
              </Pressable>
            </Row>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <T size={24} weight="800">
                {formatClock(nap.start, settings.use24h)} – {formatClock(nap.end, settings.use24h)}
              </T>
              <T size={14} muted>
                {now < nap.start ? `in ${formatDuration(nap.start - now)}` : now <= nap.end ? 'open now' : 'window passed'}
              </T>
            </Row>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: dark ? c.segmentTrack : '#ECEAF8', overflow: 'hidden' }}>
              <View style={{ width: `${Math.min(100, ((now - (lastWake ?? now)) / (nap.end - (lastWake ?? now))) * 100)}%`, height: '100%', backgroundColor: s.icon, borderRadius: 4 }} />
            </View>
            <T size={11} weight="600" muted>
              {learned
                ? `Based on ${baby.name}'s last ${insights.rhythm.samples} naps${settings.napReminders ? ` · reminder ${REMIND_BEFORE_MIN} min before` : ''}. General information only.`
                : `Learning ${baby.name}'s rhythm · ${insights.rhythm.samples} of ${LEARN_AFTER} naps. General information only.`}
            </T>
          </Card>
        </Pressable>
      ) : null}

      {/* Sleep plan check-in */}
      {checkInReady ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/sleep-plan/check-in')}>
          <Card tint={s.tile} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: s.icon, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="check" size={20} color={dark ? '#0E0A08' : '#FFFFFF'} strokeWidth={2.6} />
            </View>
            <View style={{ flex: 1 }}>
              <T size={16} weight="800" color={s.ink}>
                Sleep plan: week {sleepPlan.week + 1} check-in
              </T>
              <T size={13} muted>
                See how {baby.name}'s sleep changed and choose what's next.
              </T>
            </View>
            <Icon name="chevronRight" size={20} color={s.ink} strokeWidth={2.4} />
          </Card>
        </Pressable>
      ) : null}

      {/* Pattern alerts */}
      {insights.alerts.map((a) => (
        <AlertCard key={a.id} alert={a} />
      ))}

      {/* Today summary */}
      <Pressable accessibilityRole="button" accessibilityLabel="Today's totals. Open timeline" onPress={() => router.navigate('/timeline')}>
        <Card style={{ flexDirection: 'row', paddingHorizontal: 6, paddingVertical: 14 }}>
          <Stat value={formatDuration(summary.sleepMs)} label="Sleep" />
          <Stat value={String(summary.naps)} label="Naps" />
          <Stat value={String(summary.feeds)} label={summary.bottleAmount ? `Feeds · ${formatAmount(summary.bottleAmount, settings.units)}` : 'Feeds'} />
          <Stat value={String(summary.wet)} label="Wet" />
          <Stat value={String(summary.dirty)} label="Dirty" />
        </Card>
      </Pressable>

      {/* Daily recap */}
      {insights.recap ? (
        <Card style={{ gap: 6 }}>
          <Row gap={6}>
            <Icon name="sleep" size={16} color={s.ink} strokeWidth={2.2} />
            <T size={13} weight="800" color={s.ink}>
              Last 24 hours
            </T>
          </Row>
          <T size={16} weight="700" style={{ lineHeight: 22 }}>
            {insights.recap.text}
          </T>
        </Card>
      ) : null}

      <Pressable accessibilityRole="button" onPress={() => router.navigate('/timeline')}>
        <Card style={{ gap: 8 }}>
          <T size={13} weight="800" muted>
            Today
          </T>
          <DayBar entries={today} dayStart={dayStart} now={now} />
        </Card>
      </Pressable>

      {/* Quick log */}
      {mayLog ? (
        <>
          <T size={16} weight="800">
            Quick log
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <QuickTile k="sleep" label="Sleep" onPress={() => router.push('/log/sleep')} />
            <QuickTile k="breast" label="Breast" onPress={() => router.push('/log/breast')} />
            <QuickTile k="bottle" label="Bottle" onPress={() => router.push('/log/bottle')} />
            <QuickTile k="diaper" label="Diaper" onPress={() => router.push('/log/diaper')} />
            <QuickTile k="diaper" label="Wet · 1 tap" onPress={logWet} />
            <QuickTile label="More…" icon="plus" onPress={() => router.push('/quick-add')} />
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function shortFeed(e: AnyEntry, units: Units) {
  if (e.type === 'breast') {
    const side = e.data.lastSide === 'left' ? 'Left' : 'Right';
    const mins = Math.round((e.data.lastSide === 'left' ? e.data.leftSeconds : e.data.rightSeconds) / 60);
    return `Breast · ${side} ${mins}m`;
  }
  return describeEntry(e, units).title;
}

function SinceCard({ k, icon, label, value, detail, chip, onPress }: { k: CategoryKey; icon: IconName; label: string; value: string; detail: string; chip?: string; onPress: () => void }) {
  const { cat, c, dark } = useTheme();
  const t = cat(k);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}. ${detail}`} onPress={onPress} style={{ flex: 1 }}>
      <View style={{ backgroundColor: t.tile, borderRadius: 22, padding: 16, gap: 4, minHeight: 124 }}>
        <Row gap={6}>
          <Icon name={icon} size={17} color={t.ink} strokeWidth={2.2} />
          <T size={13} weight="800" color={t.ink}>
            {label}
          </T>
        </Row>
        <RollingText size={22} weight="800">
          {value}
        </RollingText>
        <T size={13} weight="600" muted numberOfLines={2}>
          {detail}
        </T>
        {chip ? (
          <View style={{ alignSelf: 'flex-start', marginTop: 4, backgroundColor: dark ? c.chipOff : '#FFFFFF', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 }}>
            <T size={12} weight="800" color={t.ink}>
              {chip}
            </T>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** A gentle heads-up about a pattern, always with when to call the doctor. */
function AlertCard({ alert }: { alert: PatternAlert }) {
  const { c } = useTheme();
  const ink = c.warnInk;
  return (
    <Card tint={c.warnSoft} style={{ gap: 8 }}>
      <Row gap={8}>
        <Icon name="trend" size={18} color={ink} strokeWidth={2.2} />
        <T size={15} weight="800" color={ink} style={{ flex: 1 }}>
          {alert.title}
        </T>
      </Row>
      <T size={14} style={{ lineHeight: 20 }}>
        {alert.text}
      </T>
      <View style={{ flexDirection: 'row', gap: 8, backgroundColor: c.surface, borderRadius: 12, padding: 10 }}>
        <Icon name="doctor" size={16} color={ink} strokeWidth={2.2} />
        <T size={13} weight="600" style={{ flex: 1, lineHeight: 18 }}>
          {alert.doctor}
        </T>
      </View>
      <T size={11} weight="600" muted>
        Based on what's been logged. General information only, not medical advice.
      </T>
    </Card>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <RollingText size={17} weight="800">
        {value}
      </RollingText>
      <T size={12} muted style={{ textAlign: 'center' }}>
        {label}
      </T>
    </View>
  );
}

function QuickTile({ k, label, icon, onPress }: { k?: CategoryKey; label: string; icon?: IconName; onPress: () => void }) {
  const { cat, c } = useTheme();
  const t = k ? cat(k) : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: '31%',
        flexGrow: 1,
        minHeight: 76,
        borderRadius: 20,
        backgroundColor: t ? t.tile : c.surface,
        borderWidth: t ? 0 : 1,
        borderColor: c.line,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Icon name={icon ?? (k as CategoryKey)} size={26} color={t ? t.ink : c.primary} />
      <T size={14} weight="800" color={t ? t.ink : c.primary}>
        {label}
      </T>
    </Pressable>
  );
}

/** Joey waves once per app launch, not every time Home is opened. */
let wavedThisLaunch = false;

function greeting(now: number) {
  const h = new Date(now).getHours();
  return h < 5 ? 'Sweet dreams' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Stable while the first query loads, so memoized insights don't recompute every tick. */
const NO_ENTRIES: AnyEntry[] = [];
