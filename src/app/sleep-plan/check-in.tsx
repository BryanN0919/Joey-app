import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { PlanOption, useSleepPlan } from '@/components/PlanOption';
import { useSaved } from '@/components/Toast';
import { Button, Card, Row, Sheet, T } from '@/components/ui';
import { useBaby } from '@/data/AppState';
import { useLiveQuery, useNow } from '@/data/hooks';
import { cancelCheckInReminder, scheduleCheckInReminder } from '@/data/napReminder';
import { entriesBetween, saveSleepPlan } from '@/data/repo';
import { checkInDue, compareStats, decisionText, recommend, recordCheckIn, sleepStats, type CheckIn, type Feeling, type Stuck } from '@/lib/sleepPlan';
import { formatDuration } from '@/lib/time';
import { useTheme } from '@/theme/theme';

const FEELINGS: { value: Feeling; label: string }[] = [
  { value: 'better', label: 'Better' },
  { value: 'same', label: 'About the same' },
  { value: 'harder', label: 'Harder' },
];
const STUCK: { value: Stuck; label: string }[] = [
  { value: 'most', label: 'Most days' },
  { value: 'some', label: 'Some days' },
  { value: 'rarely', label: 'Hardly at all' },
];

/** Weekly check-in: what the log shows, two quick questions, then move on or repeat the week. */
export default function SleepPlanCheckIn() {
  const db = useSQLiteContext();
  const router = useRouter();
  const saved = useSaved();
  const baby = useBaby();
  const plan = useSleepPlan(baby.id);
  const { c, cat } = useTheme();
  const k = cat('sleep');
  const now = useNow(60_000);
  const [feeling, setFeeling] = useState<Feeling>();
  const [stuck, setStuck] = useState<Stuck>();
  const [busy, setBusy] = useState(false);

  const from = plan?.weekStartedAt ?? now;
  const week = useLiveQuery((d) => entriesBetween(d, baby.id, from, now), ['entries'], [baby.id, from, Math.floor(now / 60_000)]);

  if (!plan || plan.finishedAt !== null) {
    return (
      <Sheet title="Check-in" icon="sleep" color={k.icon} tile={k.tile}>
        <T size={16}>{plan === undefined ? '' : plan === null ? `${baby.name} doesn't have a sleep plan yet.` : `${baby.name}'s plan is complete.`}</T>
      </Sheet>
    );
  }

  const stats = sleepStats(week ?? [], from, now);
  const rows = compareStats(plan.baseline, stats, (ms) => formatDuration(ms));
  const suggestion = feeling && stuck ? recommend(plan, feeling, stuck) : null;
  const other: CheckIn['decision'] | null = suggestion === null ? null : suggestion === 'repeat' ? (plan.week >= plan.weeks.length - 1 ? 'finish' : 'next') : 'repeat';
  const labelFor = (d: CheckIn['decision']) => (d === 'finish' ? 'Finish the plan' : d === 'next' ? `Start week ${plan.week + 2}` : 'Repeat this week');

  const save = async (decision: CheckIn['decision']) => {
    if (!feeling || !stuck || busy) return;
    setBusy(true);
    try {
      const next = recordCheckIn(plan, { feeling, stuck, decision, stats, now: Date.now() });
      await saveSleepPlan(db, next);
      if (next.finishedAt === null) scheduleCheckInReminder(baby.id, baby.name, next.week, checkInDue(next));
      else cancelCheckInReminder(baby.id);
      saved(decision === 'finish' ? 'Plan complete. Well done!' : decision === 'next' ? `On to week ${next.week + 1}` : 'Another week on this step');
      router.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={`Week ${plan.week + 1} check-in`} icon="sleep" color={k.icon} tile={k.tile}>
      <T size={15} muted>
        {plan.weeks[plan.week].title}
      </T>

      {/* What the log shows */}
      <Card style={{ gap: 4 }}>
        <T size={13} weight="800" color={k.ink}>
          From what you logged
        </T>
        {rows.length === 0 ? (
          <T size={14} muted style={{ paddingVertical: 6 }}>
            Not enough sleep logged this week to compare yet. Your answers below still count.
          </T>
        ) : (
          <>
            <Row style={{ paddingTop: 4 }}>
              <View style={{ flex: 1.4 }} />
              <T size={11} weight="800" muted style={{ flex: 1, textAlign: 'right' }}>
                AT START
              </T>
              <T size={11} weight="800" muted style={{ flex: 1, textAlign: 'right' }}>
                THIS WEEK
              </T>
            </Row>
            {rows.map((r) => (
              <Row key={r.label} style={{ minHeight: 40, borderTopWidth: 1, borderTopColor: c.line }}>
                <T size={14} weight="700" style={{ flex: 1.4 }}>
                  {r.label}
                </T>
                <T size={14} muted style={{ flex: 1, textAlign: 'right' }}>
                  {r.before}
                </T>
                <T size={14} weight="800" color={r.better === true ? c.success : r.better === false ? c.warnInk : c.ink} style={{ flex: 1, textAlign: 'right' }}>
                  {r.better === true ? '↑ ' : r.better === false ? '↓ ' : ''}
                  {r.now}
                </T>
              </Row>
            ))}
          </>
        )}
      </Card>

      <T size={18} weight="800">
        How did this week feel?
      </T>
      <View style={{ gap: 8 }} accessibilityRole="radiogroup">
        {FEELINGS.map((o) => (
          <PlanOption key={o.value} label={o.label} selected={feeling === o.value} onPress={() => setFeeling(o.value)} />
        ))}
      </View>

      <T size={18} weight="800">
        How often could you follow the steps?
      </T>
      <View style={{ gap: 8 }} accessibilityRole="radiogroup">
        {STUCK.map((o) => (
          <PlanOption key={o.value} label={o.label} selected={stuck === o.value} onPress={() => setStuck(o.value)} />
        ))}
      </View>

      {suggestion && other ? (
        <Card tint={k.tile} style={{ gap: 12 }}>
          <T size={15} weight="700" color={k.ink} style={{ lineHeight: 21 }}>
            {decisionText(baby.name, plan, suggestion)}
          </T>
          <Button label={labelFor(suggestion)} big color={k.icon} disabled={busy} onPress={() => save(suggestion)} />
          <Button label={labelFor(other)} variant="ghost" color={k.ink} disabled={busy} onPress={() => save(other)} />
        </Card>
      ) : null}

      <T size={11} muted style={{ textAlign: 'center' }}>
        If sleep suddenly gets much worse, or {baby.name} seems unwell, talk to your doctor. General information only, not medical advice.
      </T>
    </Sheet>
  );
}
