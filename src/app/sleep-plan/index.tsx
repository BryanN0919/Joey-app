import { useMemo } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { EmptyState } from '@/components/EmptyState';
import { Icon, type IconName } from '@/components/Icon';
import { useSleepPlan } from '@/components/PlanOption';
import { Button, Card, IconButton, Row, Screen, SectionLabel, T } from '@/components/ui';
import { useBaby } from '@/data/AppState';
import { useLiveQuery, useNow } from '@/data/hooks';
import { cancelCheckInReminder } from '@/data/napReminder';
import { deleteSleepPlan, entriesBetween } from '@/data/repo';
import type { AnyEntry } from '@/data/types';
import { learnRhythm } from '@/lib/insights';
import { checkInDue, dailySchedule, formatMinutes, isCheckInReady, METHOD_NAMES, planNotes, type SleepPlan } from '@/lib/sleepPlan';
import { DAY, HOUR, formatShortDate, startOfDay } from '@/lib/time';
import { useTheme } from '@/theme/theme';

/** The baby's sleep plan: this week's steps, the daily schedule and the next check-in. */
export default function SleepPlanScreen() {
  const router = useRouter();
  const baby = useBaby();
  const plan = useSleepPlan(baby.id);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/sleep'));

  return (
    <Screen bottomPad={60}>
      <Row gap={12}>
        <IconButton icon="chevronLeft" label="Back" onPress={back} />
        <T size={24} weight="800" style={{ flex: 1 }} numberOfLines={1}>
          {`${baby.name}'s sleep plan`}
        </T>
      </Row>
      {plan === undefined ? null : plan === null ? <Intro /> : <Plan plan={plan} />}
    </Screen>
  );
}

const PERKS: [IconName, string][] = [
  ['clock', 'About a minute to answer'],
  ['calendar', 'Four weeks, one small focus at a time'],
  ['check', 'Weekly check-ins using what you log'],
  ['info', 'Gentle options, and no sleep training under 4 months'],
];

function Intro() {
  const router = useRouter();
  const baby = useBaby();
  const { cat } = useTheme();
  const k = cat('sleep');
  return (
    <>
      <EmptyState
        prop="sleep"
        title={`A plan made for ${baby.name}`}
        text={`Answer 6 quick questions. Joey builds a 4-week plan from your answers, ${baby.name}'s age and logged sleep, then checks in each week to see what's working.`}
      />
      <Card style={{ gap: 12 }}>
        {PERKS.map(([icon, text]) => (
          <Row key={text} gap={10}>
            <Icon name={icon} size={18} color={k.icon} strokeWidth={2.2} />
            <T size={15} style={{ flex: 1 }}>
              {text}
            </T>
          </Row>
        ))}
      </Card>
      <Button label="Start the questionnaire" big color={k.icon} onPress={() => router.push('/sleep-plan/quiz')} />
      <T size={11} muted style={{ textAlign: 'center' }}>
        General information only, not medical advice.
      </T>
    </>
  );
}

/** "today", "tomorrow", "in 3 days". */
function untilText(due: number, now: number): string {
  const days = Math.round((startOfDay(due) - startOfDay(now)) / DAY);
  if (days <= 0) return due - now < HOUR ? 'within the hour' : 'later today';
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}

function Plan({ plan }: { plan: SleepPlan }) {
  const db = useSQLiteContext();
  const router = useRouter();
  const baby = useBaby();
  const { c, cat, dark } = useTheme();
  const k = cat('sleep');
  const now = useNow(60_000);
  const day = startOfDay(now);
  const history = useLiveQuery((d) => entriesBetween(d, baby.id, day - 14 * DAY, day + DAY), ['entries'], [baby.id, day]) ?? NO_ENTRIES;
  const rhythm = useMemo(() => learnRhythm(history, baby.birthDate, day + 12 * HOUR), [history, baby.birthDate, day]);
  const schedule = dailySchedule(plan.answers.wakeTime, rhythm);
  const week = plan.weeks[plan.week];
  const finished = plan.finishedAt !== null;
  const ready = isCheckInReady(plan, now);
  const due = checkInDue(plan);
  const onIcon = dark ? '#0E0A08' : '#FFFFFF';
  const heroInk = dark ? c.ink : '#FFFFFF';
  const heroSoft = dark ? c.muted : '#DCDDF6';

  const startOver = () =>
    Alert.alert('Start a new plan?', `This replaces ${baby.name}'s current plan and its check-ins.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Start over',
        style: 'destructive',
        onPress: async () => {
          await cancelCheckInReminder(baby.id);
          await deleteSleepPlan(db, baby.id);
          router.push('/sleep-plan/quiz');
        },
      },
    ]);

  return (
    <>
      {/* Where you are */}
      <View style={{ backgroundColor: dark ? c.surface : '#3E42A0', borderRadius: 26, padding: 20, gap: 8, borderWidth: dark ? 1 : 0, borderColor: c.line }}>
        <T size={13} weight="800" color={heroSoft}>
          {METHOD_NAMES[plan.method]}
        </T>
        <T size={28} weight="800" color={heroInk}>
          {finished ? 'Plan complete' : `Week ${plan.week + 1} of ${plan.weeks.length}`}
        </T>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {plan.weeks.map((w, i) => (
            <View
              key={w.title}
              style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: finished || i < plan.week ? heroInk : i === plan.week ? heroSoft : 'rgba(255,255,255,0.22)', opacity: !finished && i === plan.week ? 0.7 : 1 }}
            />
          ))}
        </View>
        <T size={15} color={heroSoft}>
          {finished ? `Finished ${formatShortDate(plan.finishedAt!)}. Keep the routine going.` : week.focus}
        </T>
      </View>

      {/* Check-in */}
      {!finished ? (
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={() => router.push('/sleep-plan/check-in')}>
          <Card tint={ready ? k.tile : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: ready ? k.icon : c.segmentTrack, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="check" size={20} color={ready ? onIcon : c.muted} strokeWidth={2.6} />
            </View>
            <View style={{ flex: 1 }}>
              <T size={16} weight="800" color={ready ? k.ink : c.ink}>
                {ready ? `Week ${plan.week + 1} check-in is ready` : `Week ${plan.week + 1} check-in`}
              </T>
              <T size={13} muted>
                {ready ? "See what changed and choose what's next." : `${formatShortDate(due)}, ${untilText(due, now)}. Keep logging sleep so Joey can compare.`}
              </T>
            </View>
            {ready ? <Icon name="chevronRight" size={20} color={k.ink} strokeWidth={2.4} /> : null}
          </Card>
        </Pressable>
      ) : null}

      {/* This week */}
      {!finished ? (
        <>
          <SectionLabel>{`This week · ${week.title}`}</SectionLabel>
          <Card style={{ gap: 14 }}>
            {week.steps.map((s, i) => (
              <Row key={s} gap={12} style={{ alignItems: 'flex-start' }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: k.tile, alignItems: 'center', justifyContent: 'center' }}>
                  <T size={13} weight="800" color={k.ink}>
                    {i + 1}
                  </T>
                </View>
                <T size={15} style={{ flex: 1, lineHeight: 21 }}>
                  {s}
                </T>
              </Row>
            ))}
          </Card>
        </>
      ) : null}

      {/* Daily schedule */}
      <SectionLabel>Daily schedule</SectionLabel>
      <Card style={{ paddingVertical: 6 }}>
        {schedule.map((s, i) => (
          <Row key={s.label} style={{ minHeight: 46, justifyContent: 'space-between', borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
            <Row gap={10}>
              <Icon name={s.kind === 'wake' ? 'sun' : 'sleep'} size={18} color={k.icon} strokeWidth={2.2} />
              <T size={15} weight="700">
                {s.label}
              </T>
            </Row>
            <T size={15} weight="800">
              {s.kind === 'wake' ? formatMinutes(s.at) : `~${formatMinutes(s.at)}`}
            </T>
          </Row>
        ))}
        <T size={12} muted style={{ paddingVertical: 8, lineHeight: 17 }}>
          {rhythm.personalized
            ? `Uses ${baby.name}'s learned wake windows (about ${Math.round(rhythm.mid)} min) and naps of about ${rhythm.napMin} min.`
            : `Uses typical wake windows for ${baby.name}'s age until enough naps are logged.`}{' '}
          Follow sleepy cues over the clock.
        </T>
      </Card>

      {/* All weeks */}
      <SectionLabel>The plan</SectionLabel>
      <Card style={{ paddingVertical: 4 }}>
        {plan.weeks.map((w, i) => {
          const done = finished || i < plan.week;
          const current = !finished && i === plan.week;
          return (
            <Row key={w.title} gap={12} style={{ minHeight: 58, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: done ? k.icon : current ? k.tile : c.segmentTrack, alignItems: 'center', justifyContent: 'center' }}>
                {done ? (
                  <Icon name="check" size={15} color={onIcon} strokeWidth={3} />
                ) : (
                  <T size={13} weight="800" color={current ? k.ink : c.muted}>
                    {i + 1}
                  </T>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <T size={15} weight="800" color={current ? k.ink : c.ink}>
                  {w.title}
                </T>
                <T size={12} muted numberOfLines={1}>
                  {w.focus}
                </T>
              </View>
            </Row>
          );
        })}
      </Card>

      {plan.checkIns.length > 0 ? (
        <T size={13} muted>
          {plan.checkIns.length} check-in{plan.checkIns.length === 1 ? '' : 's'} so far · started {formatShortDate(plan.createdAt)}
        </T>
      ) : null}

      {/* Safety notes */}
      <Card tint={c.warnSoft} style={{ gap: 10 }}>
        {planNotes(baby.name, plan).map((n) => (
          <Row key={n} gap={8} style={{ alignItems: 'flex-start' }}>
            <Icon name="info" size={16} color={c.warnInk} strokeWidth={2.2} />
            <T size={13} weight="600" style={{ flex: 1, lineHeight: 18 }}>
              {n}
            </T>
          </Row>
        ))}
      </Card>

      <Button label="Start a new plan" variant="outline" color={k.icon} onPress={startOver} />
      <T size={11} muted style={{ textAlign: 'center' }}>
        Saved on this phone. General information only, not medical advice.
      </T>
    </>
  );
}

const NO_ENTRIES: AnyEntry[] = [];
