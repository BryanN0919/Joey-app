import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { PlanOption } from '@/components/PlanOption';
import { useSaved } from '@/components/Toast';
import { Button, Sheet, T } from '@/components/ui';
import { useBaby } from '@/data/AppState';
import { scheduleCheckInReminder } from '@/data/napReminder';
import { entriesBetween, saveSleepPlan } from '@/data/repo';
import { buildPlan, checkInDue, QUESTIONS, type PlanAnswers } from '@/lib/sleepPlan';
import { DAY } from '@/lib/time';
import { useTheme } from '@/theme/theme';

/** Sleep plan questionnaire: one question at a time, then the plan is built. */
export default function SleepPlanQuiz() {
  const db = useSQLiteContext();
  const router = useRouter();
  const saved = useSaved();
  const baby = useBaby();
  const { c, cat } = useTheme();
  const k = cat('sleep');
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Partial<PlanAnswers>>({});
  const [busy, setBusy] = useState(false);

  const q = QUESTIONS[step];
  const last = step === QUESTIONS.length - 1;
  const complete = QUESTIONS.every((x) => answers[x.key] !== undefined);

  const choose = (value: PlanAnswers[keyof PlanAnswers]) => {
    setAnswers((a) => ({ ...a, [q.key]: value }));
    // Move on by itself, after a beat so the tick is seen.
    if (!last) setTimeout(() => setStep((s) => Math.min(s + 1, QUESTIONS.length - 1)), 220);
  };

  const build = async () => {
    if (!complete || busy) return;
    setBusy(true);
    try {
      const now = Date.now();
      const entries = await entriesBetween(db, baby.id, now - 14 * DAY, now);
      const plan = buildPlan({ babyId: baby.id, name: baby.name, birthISO: baby.birthDate, answers: answers as PlanAnswers, entries, now });
      await saveSleepPlan(db, plan);
      scheduleCheckInReminder(baby.id, baby.name, 0, checkInDue(plan));
      saved(`${baby.name}'s sleep plan is ready`);
      router.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="Sleep plan" icon="sleep" color={k.icon} tile={k.tile}>
      {/* Progress */}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {QUESTIONS.map((x, i) => (
          <Pressable
            key={x.key}
            accessibilityRole="button"
            accessibilityLabel={`Question ${i + 1}`}
            disabled={i > step && answers[QUESTIONS[i - 1].key] === undefined}
            onPress={() => setStep(i)}
            style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= step ? k.icon : c.segmentTrack }}
          />
        ))}
      </View>
      <T size={13} weight="800" muted>
        Question {step + 1} of {QUESTIONS.length}
      </T>
      <T size={24} weight="800">
        {q.title(baby.name)}
      </T>

      <View style={{ gap: 10 }} accessibilityRole="radiogroup">
        {q.options.map((o) => (
          <PlanOption key={String(o.value)} label={o.label} hint={o.hint} selected={answers[q.key] === o.value} onPress={() => choose(o.value)} />
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
        {step > 0 ? <Button label="Back" variant="outline" color={k.icon} style={{ flex: 1 }} onPress={() => setStep(step - 1)} /> : null}
        {last ? (
          <Button label={busy ? 'Building…' : 'Build my plan'} big color={k.icon} style={{ flex: 2 }} disabled={!complete || busy} onPress={build} />
        ) : (
          <Button label="Next" color={k.icon} style={{ flex: 2 }} disabled={answers[q.key] === undefined} onPress={() => setStep(step + 1)} />
        )}
      </View>

      <T size={11} muted style={{ textAlign: 'center' }}>
        General information only, not medical advice.
      </T>
    </Sheet>
  );
}
