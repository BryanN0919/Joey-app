// The pediatrician report (HTML, printed to PDF on the phone) and CSV export. Pure, unit-tested.
import type { AnyEntry, Baby, Entry, Units } from '../data/types';
import { chartAge, growthPoints, percentileLabel, type Measure } from './growth';
import { tempGuide } from './health';
import { describeEntry, formatAmount, toUnit, bottleConsumed } from './summary';
import { DAY, addDays, formatAge, formatClock, formatDuration, formatLongDate, formatShortDate } from './time';
import { averageOf, dailySeries } from './trends';
import { formatLength, formatTemp, formatWeight } from './units';

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

export type ReportInput = {
  baby: Baby;
  /** Entries in the period, plus all growth entries (for percentiles). */
  entries: AnyEntry[];
  firstDay: number;
  days: number;
  now: number;
  units: Units & { use24h: boolean };
  preparedBy: string;
};

export function buildReportHtml({ baby, entries, firstDay, days, now, units, preparedBy }: ReportInput): string {
  const end = addDays(firstDay, days);
  const inPeriod = entries.filter((e) => !e.deletedAt && e.startTime >= firstDay && e.startTime < end);
  const of = <T extends AnyEntry['type']>(t: T) => inPeriod.filter((e) => e.type === t) as unknown as Entry<T>[];
  const series = dailySeries(inPeriod, firstDay, days, now, units.units);
  const clock = (t: number) => formatClock(t, units.use24h);
  const age = chartAge(baby.birthDate, now, baby.weeksAtBirth);
  const avg = (pick: (p: (typeof series)[number]) => number, fmt: (v: number) => string) => {
    const a = averageOf(series, pick);
    return a === null ? '—' : fmt(a);
  };
  const num = (v: number) => String(Math.round(v * 10) / 10);

  // Daily table
  const rows = series
    .map(
      (p) => `<tr><td>${esc(formatShortDate(p.day))}</td><td>${p.sleepMs ? formatDuration(p.sleepMs) : '—'}</td><td>${p.naps || '—'}</td><td>${p.feeds || '—'}</td><td>${p.bottleAmount ? esc(formatAmount(p.bottleAmount, units.units)) : '—'}</td><td>${p.wet || '—'}</td><td>${p.dirty || '—'}</td></tr>`,
    )
    .join('');
  const avgRow = `<tr class="avg"><td>Daily average*</td><td>${avg((p) => p.sleepMs, formatDuration)}</td><td>${avg((p) => p.naps, num)}</td><td>${avg((p) => p.feeds, num)}</td><td>${avg((p) => p.bottleAmount, (v) => formatAmount(v, units.units))}</td><td>${avg((p) => p.wet, num)}</td><td>${avg((p) => p.dirty, num)}</td></tr>`;

  // Feeding
  const breasts = of('breast');
  const bottles = of('bottle');
  const meals = of('solids');
  const breastMin = breasts.length ? breasts.reduce((s, e) => s + e.data.leftSeconds + e.data.rightSeconds, 0) / breasts.length / 60 : 0;
  const bottleAvg = bottles.length ? bottles.reduce((s, e) => s + toUnit(bottleConsumed(e.data), e.data.unit, units.units), 0) / bottles.length : 0;
  const newFoods = [...new Set(meals.flatMap((m) => m.data.foods.filter((f) => f.firstTime).map((f) => f.name)))];
  const reactions = meals.flatMap((m) => m.data.foods.filter((f) => f.allergic).map((f) => `${f.name} (${formatShortDate(m.startTime)}${f.symptoms?.length ? `: ${f.symptoms.join(', ')}` : ''})`));
  const feeding = [
    breasts.length ? `Breastfeeds: ${breasts.length}, about ${Math.round(breastMin)} min each` : null,
    bottles.length ? `Bottles: ${bottles.length}, about ${formatAmount(bottleAvg, units.units)} each` : null,
    meals.length ? `Solid meals: ${meals.length}${newFoods.length ? `; new foods: ${newFoods.join(', ')}` : ''}` : null,
    reactions.length ? `<strong>Possible reactions:</strong> ${reactions.join('; ')}` : null,
  ].filter(Boolean);

  // Sleep
  const sleeps = of('sleep').filter((e) => e.endTime);
  const nights = sleeps.filter((e) => e.data.kind === 'night');
  const longest = sleeps.reduce((m, e) => Math.max(m, e.endTime! - e.startTime), 0);

  // Growth
  const measures: [Measure, string, (v: number) => string][] = [
    ['weight', 'Weight', (v) => formatWeight(v, units.weight)],
    ['length', age.months >= 24 ? 'Height' : 'Length', (v) => formatLength(v, units.length)],
    ['head', 'Head circumference', (v) => formatLength(v, units.length)],
  ];
  const growth = measures
    .map(([m, label, fmt]) => {
      const pts = growthPoints(entries, m, baby.birthDate, baby.sex, baby.weeksAtBirth);
      const last = pts.at(-1);
      if (!last) return null;
      const prev = pts.at(-2);
      const pct = last.percentile !== null ? ` (${percentileLabel(last.percentile)} percentile)` : '';
      const was = prev ? `; previously ${fmt(prev.value)} on ${formatShortDate(prev.at)}${prev.percentile !== null ? `, ${percentileLabel(prev.percentile)}` : ''}` : '';
      return `${label}: ${fmt(last.value)} on ${formatShortDate(last.at)}${pct}${was}`;
    })
    .filter(Boolean);

  // Health
  const meds = new Map<string, { count: number; last: Entry<'medicine'> }>();
  for (const e of of('medicine').sort((a, b) => a.startTime - b.startTime)) {
    const k = e.data.name.trim();
    meds.set(k, { count: (meds.get(k)?.count ?? 0) + 1, last: e });
  }
  const temps = of('temperature');
  const fevers = temps.filter((t) => tempGuide(t.data, baby.birthDate, t.startTime).level !== 'normal');
  const health = [
    ...[...meds].map(([name, { count, last }]) => `${name}: ${count} dose${count === 1 ? '' : 's'}, last ${last.data.dose} ${last.data.unit} on ${formatShortDate(last.startTime)} at ${clock(last.startTime)}`),
    temps.length ? `Temperatures: ${temps.length} reading${temps.length === 1 ? '' : 's'}${fevers.length ? `; outside normal: ${fevers.map((t) => `${formatTemp(t.data.value, t.data.unit, units.temperature)} (${formatShortDate(t.startTime)} ${clock(t.startTime)})`).join(', ')}` : ', all normal'}` : null,
    ...of('symptom').map((e) => `Symptoms ${formatShortDate(e.startTime)}: ${describeEntry(e, units).title}${e.notes ? ` · ${e.notes}` : ''}`),
    ...of('doctor').map((e) => `Visit ${formatShortDate(e.startTime)}: ${describeEntry(e, units).title}${e.data.vaccines?.length ? ` · vaccines: ${e.data.vaccines.join(', ')}` : ''}`),
  ].filter(Boolean);

  const milestones = of('milestone').map((e) => `${e.data.name} (${formatShortDate(e.startTime)})`);
  const notes = of('note')
    .filter((e) => e.notes)
    .slice(0, 10)
    .map((e) => `${formatShortDate(e.startTime)}: ${e.notes}`);

  const list = (items: (string | null | false)[]) => (items.length ? `<ul>${items.map((i) => `<li>${i && i.includes('<strong>') ? i : esc(String(i))}</li>`).join('')}</ul>` : '<p class="muted">Nothing logged.</p>');
  const sex = baby.sex === 'girl' ? 'Girl' : baby.sex === 'boy' ? 'Boy' : null;

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
@page { margin: 36px 40px; }
body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #1d2433; font-size: 11.5px; line-height: 1.45; }
h1 { font-size: 20px; margin: 0 0 2px; } h2 { font-size: 13px; margin: 18px 0 6px; padding-bottom: 3px; border-bottom: 1.5px solid #d9dde8; color: #3E42A0; }
.muted { color: #6b7385; } .meta { margin: 0; color: #4a5263; }
table { width: 100%; border-collapse: collapse; margin-top: 4px; } th, td { text-align: right; padding: 4px 6px; border-bottom: 1px solid #eceef4; }
th:first-child, td:first-child { text-align: left; } th { font-size: 10px; text-transform: uppercase; letter-spacing: .04em; color: #6b7385; }
tr.avg td { font-weight: 700; border-top: 1.5px solid #c9cedb; } ul { margin: 4px 0; padding-left: 18px; } li { margin: 2px 0; }
.foot { margin-top: 22px; font-size: 9.5px; color: #6b7385; }
</style></head><body>
<h1>${esc(baby.name)} · ${days}-day summary</h1>
<p class="meta">${esc(formatLongDate(firstDay))} – ${esc(formatLongDate(Math.min(end - DAY, now)))}</p>
<p class="meta">Born ${esc(formatShortDate(new Date(baby.birthDate + 'T12:00:00').getTime()))} · ${esc(formatAge(baby.birthDate, now))} old${age.adjusted ? ` (adjusted age about ${Math.round(age.months * 10) / 10} months; born at ${baby.weeksAtBirth} weeks)` : ''}${sex ? ` · ${sex}` : ''}</p>
<p class="meta muted">Prepared by ${esc(preparedBy)} with Joey on ${esc(formatShortDate(now))}. Based on what the family logged; days with gaps may undercount.</p>

<h2>Day by day</h2>
<table><tr><th>Date</th><th>Sleep</th><th>Naps</th><th>Feeds</th><th>Bottle</th><th>Wet</th><th>Dirty</th></tr>${rows}${avgRow}</table>
<p class="muted">*Averages count only days with that item logged.</p>

<h2>Sleep</h2>
${list([sleeps.length ? `${sleeps.length} sleeps logged; ${nights.length} night sleeps` : null, longest ? `Longest single stretch: ${formatDuration(longest)}` : null].filter(Boolean))}

<h2>Feeding</h2>
${list(feeding)}

<h2>Growth</h2>
${list(growth)}
${growth.length ? `<p class="muted">Percentiles: WHO standards under 2 years, CDC charts 2–5 years${age.adjusted ? ', at adjusted age' : ''}.</p>` : ''}

<h2>Medicine, temperature and symptoms</h2>
${list(health)}

${milestones.length ? `<h2>Milestones</h2>${list(milestones)}` : ''}
${notes.length ? `<h2>Notes</h2>${list(notes)}` : ''}

<p class="foot">Made with Joey baby tracker. A record of what the family logged, not a medical assessment.</p>
</body></html>`;
}

// ---------- CSV ----------

const cell = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const isoTime = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Every entry as a spreadsheet row, oldest first. Opens in Numbers, Excel and Google Sheets. */
export function entriesToCsv(entries: AnyEntry[], units: Units, babyName: string): string {
  const header = ['Baby', 'Date', 'Start', 'End', 'Minutes', 'Type', 'Summary', 'Details', 'Notes', 'Logged by'];
  const rows = entries
    .filter((e) => !e.deletedAt)
    .sort((a, b) => a.startTime - b.startTime)
    .map((e) => {
      const { title, detail } = describeEntry(e, units);
      return [
        babyName,
        isoDate(e.startTime),
        isoTime(e.startTime),
        e.endTime ? `${isoDate(e.endTime) === isoDate(e.startTime) ? '' : `${isoDate(e.endTime)} `}${isoTime(e.endTime)}` : '',
        e.endTime ? Math.round((e.endTime - e.startTime) / 60_000) : '',
        e.type,
        title,
        detail,
        e.notes ?? '',
        e.createdBy,
      ].map(cell);
    });
  return '﻿' + [header, ...rows].map((r) => r.join(',')).join('\r\n') + '\r\n';
}
