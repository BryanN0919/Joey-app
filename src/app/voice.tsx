import { useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Haptics from 'expo-haptics';
import { SheetBaby } from '@/components/BabyPicker';
import { Icon } from '@/components/Icon';
import { useToast } from '@/components/Toast';
import { Button, Card, Sheet, T } from '@/components/ui';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { useNow } from '@/data/hooks';
import { lastEntryOfTypes } from '@/data/repo';
import { readSentence, saveDrafts } from '@/data/voice';
import type { AnyEntry } from '@/data/types';
import { describeEntry } from '@/lib/summary';
import { formatClock, formatShortDate, startOfDay } from '@/lib/time';
import { toDrafts, type Draft } from '@/lib/voice';
import { fonts, radius } from '@/theme/tokens';
import { useTheme } from '@/theme/theme';

/**
 * Say or type what happened ("4 oz at 3, then a wet diaper") and confirm the entries Joey read.
 * Uses the keyboard's own dictation for now, so it works everywhere; nothing saves until Save.
 */
export default function VoiceLog() {
  const db = useSQLiteContext();
  const router = useRouter();
  const toast = useToast();
  const baby = useBaby();
  const me = useMe();
  const { settings } = useApp();
  const { c, cat, dark } = useTheme();
  const now = useNow(30_000);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ drafts: Draft[]; skipped: string[]; keep: boolean[] } | null>(null);

  const read = async () => {
    setBusy(true);
    setError(null);
    try {
      const raw = await readSentence(text, settings);
      const last = await lastEntryOfTypes(db, baby.id, ['bottle']);
      const { drafts, skipped } = toDrafts(raw, { now: Date.now(), settings, lastBottleContents: last?.type === 'bottle' ? last.data.contents : undefined });
      setResult({ drafts, skipped, keep: drafts.map(() => true) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that.");
    } finally {
      setBusy(false);
    }
  };

  const chosen = result ? result.drafts.filter((_, i) => result.keep[i]) : [];
  const save = async () => {
    if (!chosen.length || busy) return;
    setBusy(true);
    try {
      const undo = await saveDrafts(db, chosen, baby.id, me.id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast({ text: `${chosen.length === 1 ? '1 entry' : `${chosen.length} entries`} saved for ${baby.name}`, actionLabel: 'Undo', onAction: () => undo() });
      router.back();
    } catch (err) {
      console.warn('[joey] voice save failed', err);
      setError("That didn't save. Please try again.");
      setBusy(false);
    }
  };

  const when = (t: number) => `${startOfDay(t) === startOfDay(now) ? '' : `${formatShortDate(t)}, `}${formatClock(t, settings.use24h)}`;
  const describe = (d: Draft) => {
    if (d.kind === 'sleep-timer') return { type: 'sleep' as const, title: 'Start sleep timer', detail: `Asleep since ${when(d.startTime)}` };
    const e = { ...d, id: '', babyId: baby.id, createdBy: '', createdById: '', updatedBy: '', updatedAt: 0, deletedAt: null } as unknown as AnyEntry;
    const x = describeEntry(e, settings);
    return { type: d.type, title: x.title, detail: [when(d.startTime), x.detail].filter(Boolean).join(' · ') };
  };

  return (
    <Sheet title="Say it" icon="note" color={c.primary} tile={dark ? c.chipOff : '#E3E8F3'} onSave={result ? save : undefined} saveDisabled={!chosen.length || busy}>
      <SheetBaby />
      {!result ? (
        <>
          <T size={15} muted>
            Tap the microphone on the keyboard and say what happened, or type it. For example: &quot;4 ounces of formula at 3, then a wet diaper&quot; or &quot;fell asleep at 8:10&quot;.
          </T>
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            multiline
            maxLength={1000}
            placeholder="What happened?"
            placeholderTextColor={c.muted}
            accessibilityLabel="What happened"
            style={{ minHeight: 120, borderWidth: 1, borderColor: c.chipOff, borderRadius: radius.input, padding: 14, fontFamily: fonts['700'], fontSize: 18, color: c.ink, backgroundColor: c.surface, textAlignVertical: 'top' }}
          />
          {error ? (
            <Card style={{ backgroundColor: c.warnSoft, borderWidth: 0 }}>
              <T size={14} color={c.warnInk}>
                {error}
              </T>
            </Card>
          ) : null}
          <Button label={busy ? 'Reading…' : 'Read it'} big disabled={busy || text.trim().length < 3} onPress={read} />
          {busy ? <ActivityIndicator color={c.primary} /> : null}
          <T size={12} muted style={{ textAlign: 'center' }}>
            Your words are sent to Claude, Anthropic&apos;s AI, to be read. You check everything before it&apos;s saved.
          </T>
        </>
      ) : (
        <>
          <T size={14} muted>{`"${text.trim()}"`}</T>
          {result.drafts.length ? <T size={16} weight="800">{`Joey heard ${result.drafts.length === 1 ? 'this' : 'these'}. Untick anything wrong:`}</T> : null}
          {result.drafts.map((d, i) => {
            const x = describe(d);
            const k = cat(x.type);
            const on = result.keep[i];
            return (
              <Pressable
                key={i}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${x.title}, ${x.detail}`}
                onPress={() => setResult({ ...result, keep: result.keep.map((v, j) => (j === i ? !v : v)) })}
                style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, opacity: on ? 1 : 0.5 }}
              >
                <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: k.tile, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={x.type} size={20} color={k.icon} />
                </View>
                <View style={{ flex: 1 }}>
                  <T size={15} weight="800">
                    {x.title}
                  </T>
                  <T size={13} muted>
                    {x.detail}
                  </T>
                </View>
                <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: on ? c.primary : c.chipOff, backgroundColor: on ? c.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <Icon name="check" size={16} color="#FFFFFF" /> : null}
                </View>
              </Pressable>
            );
          })}
          {result.skipped.length ? (
            <Card style={{ gap: 4 }}>
              <T size={14} weight="800">
                Not added
              </T>
              {result.skipped.map((s, i) => (
                <T key={i} size={13} muted>
                  {s}
                </T>
              ))}
            </Card>
          ) : null}
          {!result.drafts.length && !result.skipped.length ? <T size={15}>Joey didn&apos;t find anything to log in that. Try saying what happened and when.</T> : null}
          {error ? (
            <T size={14} color={c.danger}>
              {error}
            </T>
          ) : null}
          {result.drafts.length ? <Button label={`Save ${chosen.length || ''}`.trim()} big disabled={!chosen.length || busy} onPress={save} /> : null}
          <Button label="Try again" variant="outline" onPress={() => setResult(null)} />
        </>
      )}
    </Sheet>
  );
}
