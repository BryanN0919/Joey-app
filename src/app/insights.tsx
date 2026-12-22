import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { BarChart, GrowthChart } from '@/components/Charts';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { Button, Card, IconButton, Row, Screen, SectionLabel, Segmented, T } from '@/components/ui';
import { useApp, useBaby } from '@/data/AppState';
import { useLiveQuery, useNow } from '@/data/hooks';
import { entriesBetween, entriesOfType } from '@/data/repo';
import type { AnyEntry } from '@/data/types';
import { chartAge, curveLines, growthPoints, MAX_MONTHS, percentileLabel, type Measure } from '@/lib/growth';
import { formatAmount } from '@/lib/summary';
import { DAY, addDays, formatDuration, formatShortDate, startOfDay } from '@/lib/time';
import { averageOf, dailySeries, milkStash, type DayPoint } from '@/lib/trends';
import { cmTo, formatLength, formatWeight } from '@/lib/units';
import { useTheme } from '@/theme/theme';

type Tab = 'trends' | 'growth' | 'milk';

/** Insights: weekly and monthly trends, growth percentiles and the milk stash. */
export default function Insights() {
  const router = useRouter();
  const baby = useBaby();
  const [tab, setTab] = useState<Tab>('trends');
  return (
    <Screen bottomPad={60}>
      <Row gap={12}>
        <IconButton icon="chevronLeft" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <T size={24} weight="800" style={{ flex: 1 }} numberOfLines={1}>
          {`${baby.name}'s insights`}
        </T>
      </Row>
      <Segmented
        options={[
          { value: 'trends', label: 'Trends' },
          { value: 'growth', label: 'Growth' },
          { value: 'milk', label: 'Milk stash' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'trends' ? <Trends /> : tab === 'growth' ? <Growth /> : <Milk />}
    </Screen>
  );
}

const WEEKDAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function Trends() {
  const baby = useBaby();
  const { settings } = useApp();
  const { cat } = useTheme();
  const now = useNow(60_000);
  const today = startOfDay(now);
  const [range, setRange] = useState<'7' | '30'>('7');
  const days = Number(range);
  const first = addDays(today, -(days - 1));
  const entries = useLiveQuery((d) => entriesBetween(d, baby.id, first, today + DAY), ['entries'], [baby.id, first, today]) ?? NO_ENTRIES;
  const series = useMemo(() => dailySeries(entries, first, days, now, settings.units), [entries, first, days, now, settings.units]);
  const label = (p: DayPoint) => (days === 7 ? WEEKDAY[new Date(p.day).getDay()] : String(new Date(p.day).getDate()));
  const bars = (pick: (p: DayPoint) => number, fmt: (v: number) => string) =>
    series.map((p) => ({ key: String(p.day), label: label(p), value: pick(p), tip: `${formatShortDate(p.day)}: ${fmt(pick(p))}` }));

  const charts: { title: string; color: string; pick: (p: DayPoint) => number; fmt: (v: number) => string }[] = [
    { title: 'Sleep', color: cat('sleep').icon, pick: (p) => p.sleepMs, fmt: (v) => formatDuration(v) },
    { title: 'Naps', color: cat('sleep').icon, pick: (p) => p.naps, fmt: (v) => `${Math.round(v * 10) / 10} naps` },
    { title: 'Feeds', color: cat('breast').icon, pick: (p) => p.feeds, fmt: (v) => `${Math.round(v * 10) / 10} feeds` },
    { title: 'Bottle amount', color: cat('bottle').icon, pick: (p) => p.bottleAmount, fmt: (v) => formatAmount(v, settings.units) },
    { title: 'Wet diapers', color: cat('diaper').icon, pick: (p) => p.wet, fmt: (v) => `${Math.round(v * 10) / 10} wet` },
    { title: 'Dirty diapers', color: cat('diaper').icon, pick: (p) => p.dirty, fmt: (v) => `${Math.round(v * 10) / 10} dirty` },
  ];
  const anything = series.some((p) => p.sleepMs || p.feeds || p.wet || p.dirty);

  return (
    <>
      <Segmented
        options={[
          { value: '7', label: 'Week' },
          { value: '30', label: 'Month' },
        ]}
        value={range}
        onChange={setRange}
      />
      {!anything ? (
        <EmptyState prop="sleep" title="Nothing to chart yet" text={`Charts fill in as you log ${baby.name}'s sleep, feeds and diapers.`} />
      ) : (
        charts.map((ch) => (
          <Card key={ch.title} style={{ gap: 6 }}>
            <T size={16} weight="800">
              {ch.title}
            </T>
            <BarChart bars={bars(ch.pick, ch.fmt)} color={ch.color} average={averageOf(series, ch.pick)} format={ch.fmt} labelEvery={days === 7 ? 1 : 5} />
          </Card>
        ))
      )}
      <T size={11} muted style={{ textAlign: 'center' }}>
        Averages count only days with something logged. Tap a bar to read it.
      </T>
    </>
  );
}

function Growth() {
  const router = useRouter();
  const baby = useBaby();
  const { settings } = useApp();
  const { c, cat } = useTheme();
  const now = useNow(60_000);
  const [measure, setMeasure] = useState<Measure>('weight');
  const entries = useLiveQuery((d) => entriesOfType(d, baby.id, 'growth'), ['entries'], [baby.id]) ?? NO_ENTRIES;
  const age = chartAge(baby.birthDate, now, baby.weeksAtBirth);
  const points = growthPoints(entries, measure, baby.birthDate, baby.sex, baby.weeksAtBirth);
  const last = points.at(-1);
  const toUnit = (v: number) => (measure === 'weight' ? (settings.weight === 'kg' ? v : v * 2.20462) : cmTo(v, settings.length));
  const fmt = (v: number) => (measure === 'weight' ? formatWeight(v, settings.weight) : formatLength(v, settings.length));
  const xMax = Math.min(MAX_MONTHS[measure], Math.max(6, Math.ceil(Math.max(age.months, last?.months ?? 0) / 3) * 3 + 3));
  const color = cat('growth').icon;

  if (!baby.sex) {
    return <EmptyState prop="growth" title="Set girl or boy first" text="Growth charts are different for girls and boys. Choose one in More → Baby to see percentiles." action={{ label: 'Open More', onPress: () => router.navigate('/more') }} />;
  }

  const curves = curveLines(baby.sex, measure, 0, xMax).map((cv) => ({ p: cv.p, points: cv.points.map(([m, v]) => [m, toUnit(v)] as [number, number]) }));
  const dots = points
    .filter((p) => p.months <= xMax)
    .map((p) => ({ x: p.months, y: toUnit(p.value), tip: `${formatShortDate(p.at)}: ${fmt(p.value)}${p.percentile !== null ? `, ${percentileLabel(p.percentile)} percentile` : ''}` }));
  const unitLabel = measure === 'weight' ? settings.weight : settings.length;

  return (
    <>
      <Segmented
        options={[
          { value: 'weight', label: 'Weight' },
          { value: 'length', label: age.months >= 24 ? 'Height' : 'Length' },
          { value: 'head', label: 'Head' },
        ]}
        value={measure}
        onChange={setMeasure}
      />
      {last ? (
        <Card style={{ gap: 2 }}>
          <T size={13} weight="800" color={cat('growth').ink}>
            Latest · {formatShortDate(last.at)}
          </T>
          <T size={24} weight="800">
            {fmt(last.value)}
          </T>
          <T size={14} muted>
            {last.percentile !== null ? `${percentileLabel(last.percentile)} percentile` : 'Outside the chart’s age range'}
            {points.length > 1 && points.at(-2)!.percentile !== null && last.percentile !== null ? ` · was ${percentileLabel(points.at(-2)!.percentile!)}` : ''}
          </T>
        </Card>
      ) : null}
      <Card style={{ gap: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T size={16} weight="800">{`${measure === 'weight' ? 'Weight' : measure === 'head' ? 'Head circumference' : age.months >= 24 ? 'Height' : 'Length'} (${unitLabel})`}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
            <T size={12} weight="700" muted>
              {baby.name}
            </T>
          </View>
        </Row>
        <GrowthChart curves={curves} dots={dots} color={color} xMax={xMax} yLabel={(v) => String(Math.round(v * 10) / 10)} />
      </Card>
      {age.adjusted ? (
        <Card tint={c.warnSoft} style={{ flexDirection: 'row', gap: 8 }}>
          <Icon name="info" size={16} color={c.warnInk} strokeWidth={2.2} />
          <T size={13} weight="600" style={{ flex: 1, lineHeight: 18 }}>
            {`${baby.name} was born at ${baby.weeksAtBirth} weeks, so measurements are plotted at adjusted age (${Math.round(age.months * 10) / 10} months today) until 2 years.`}
          </T>
        </Card>
      ) : null}
      <Button label="Log a measurement" icon="growth" variant="outline" color={color} onPress={() => router.push('/log/growth')} />
      <T size={11} muted style={{ lineHeight: 16 }}>
        Curves show the 3rd, 15th, 50th, 85th and 97th percentiles. Under 2 years: WHO Child Growth Standards; 2–5 years: CDC growth charts. Home measurements vary; your pediatrician looks at the trend over time. General information only, not medical advice.
      </T>
    </>
  );
}

function Milk() {
  const router = useRouter();
  const baby = useBaby();
  const { settings } = useApp();
  const { c, cat } = useTheme();
  const now = useNow(60_000);
  const data = useLiveQuery(async (d) => [...(await entriesOfType(d, baby.id, 'pump')), ...(await entriesOfType(d, baby.id, 'bottle'))], ['entries'], [baby.id]);
  const stash = useMemo(() => (data ? milkStash(data, now, settings.units) : null), [data, now, settings.units]);
  const k = cat('pump');
  const amt = (v: number) => formatAmount(v, settings.units);
  if (!stash) return null;
  const empty = stash.fridge + stash.freezer === 0 && stash.expired.length === 0;

  return (
    <>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {(['fridge', 'freezer'] as const).map((w) => (
          <Card key={w} tint={k.tile} style={{ flex: 1, gap: 2 }}>
            <T size={13} weight="800" color={k.ink}>
              {w === 'fridge' ? 'Fridge' : 'Freezer'}
            </T>
            <T size={26} weight="800">
              {amt(stash[w])}
            </T>
            <T size={12} muted>
              {stash.batches.filter((b) => b.where === w).length} batches
            </T>
          </Card>
        ))}
      </View>
      {stash.expiringSoon.length ? (
        <Card tint={c.warnSoft} style={{ gap: 4 }}>
          <T size={14} weight="800" color={c.warnInk}>
            Use soon
          </T>
          {stash.expiringSoon.map((b) => (
            <T key={b.id} size={13}>{`${amt(b.amount)} in the ${b.where}, pumped ${formatShortDate(b.pumpedAt)}: use within ${formatDuration(b.expiresAt - now)}`}</T>
          ))}
        </Card>
      ) : null}
      {empty ? (
        <EmptyState prop="pump" title="No milk stored yet" text="Log a pump and choose Fridge or Freezer to start the stash. Breast milk bottles are taken from the oldest milk first." action={{ label: 'Log a pump', onPress: () => router.push('/log/pump') }} />
      ) : (
        <>
          <SectionLabel>Batches · oldest first</SectionLabel>
          <Card style={{ paddingVertical: 4 }}>
            {stash.batches.map((b, i) => (
              <Row key={b.id} style={{ minHeight: 48, justifyContent: 'space-between', borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                <View>
                  <T size={15} weight="800">
                    {amt(b.amount)}
                  </T>
                  <T size={12} muted>{`${b.where === 'fridge' ? 'Fridge' : 'Freezer'} · pumped ${formatShortDate(b.pumpedAt)}`}</T>
                </View>
                <T size={13} weight="700" muted>{`Good until ${formatShortDate(b.expiresAt)}`}</T>
              </Row>
            ))}
            {stash.expired.map((b) => (
              <Row key={b.id} style={{ minHeight: 48, justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: c.line }}>
                <T size={14} weight="700" color={c.danger}>{`${amt(b.amount)} · ${b.where}`}</T>
                <T size={12} weight="700" color={c.danger}>{`Past guideline since ${formatShortDate(b.expiresAt)}`}</T>
              </Row>
            ))}
          </Card>
        </>
      )}
      <T size={11} muted style={{ lineHeight: 16 }}>
        Stash counts pumps saved to the fridge or freezer, minus breast milk bottles (half for mixed). Guideline (CDC): fridge up to 4 days, freezer best within 6 months. Thawed milk: use within 24 hours and never refreeze.
      </T>
    </>
  );
}

const NO_ENTRIES: AnyEntry[] = [];
