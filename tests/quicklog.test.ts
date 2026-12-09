// Fewer taps at 3 a.m.: repeat last feed, one-step quick actions, voice drafts, and what the
// lock-screen timer and widget show.
import './expo-stubs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './sqlite';
import { migrateDbIfNeeded } from '../src/data/db';
import * as repo from '../src/data/repo';
import { runQuickAction } from '../src/data/quicklog';
import type { AnyEntry, Settings } from '../src/data/types';
import { timerGlances, widgetGlance } from '../src/lib/glance';
import { isQuickAction, repeatLabel, repeatPlan } from '../src/lib/quicklog';
import { HOUR, MIN } from '../src/lib/time';
import { localNow, parseLocal, toDrafts } from '../src/lib/voice';

const S: Settings = { ...repo.DEFAULT_SETTINGS };
const at = (h: number, m = 0) => new Date(2026, 11, 5, h, m).getTime();

async function fresh() {
  const db = open();
  await migrateDbIfNeeded(db);
  const me = (await repo.ensureFamily(db, 'Sam', null)).id;
  const babyId = await repo.saveBaby(db, { name: 'Mia', birthDate: '2026-08-01' });
  return { db, me, baby: { id: babyId, name: 'Mia' } };
}

const bottle = { type: 'bottle', startTime: at(3), endTime: null, data: { amount: 120, unit: 'ml', contents: 'formula', leftover: 10 } } as unknown as AnyEntry;
const breast = { type: 'breast', startTime: at(3), endTime: at(3, 20), data: { leftSeconds: 600, rightSeconds: 0, lastSide: 'left' } } as unknown as AnyEntry;

test('quick log: repeat last feed means the same bottle, or the other breast', () => {
  assert.deepEqual(repeatPlan(bottle), { kind: 'bottle', data: { amount: 120, unit: 'ml', contents: 'formula' } }); // leftover isn't repeated
  assert.deepEqual(repeatPlan(breast), { kind: 'breast', side: 'right' });
  assert.equal(repeatPlan(null), null);
  assert.equal(repeatLabel(repeatPlan(bottle), { units: 'ml' }), '120 ml again');
  assert.match(repeatLabel(repeatPlan(bottle), { units: 'oz' })!, /^4(\.\d)? oz again$/);
  assert.equal(repeatLabel(repeatPlan(breast), S), 'Right side');
  assert.ok(isQuickAction('wet') && !isQuickAction('rm -rf') && !isQuickAction(undefined));
});

test('quick log: actions write the right entries and undo cleanly', async () => {
  const { db, me, baby } = await fresh();
  const wet = await runQuickAction(db, 'wet', baby, me, S);
  assert.equal(wet.text, 'Wet diaper logged for Mia');
  assert.equal((await repo.lastEntryOfTypes(db, baby.id, ['diaper']))?.data.kind, 'wet');
  await wet.undo!();
  assert.equal(await repo.lastEntryOfTypes(db, baby.id, ['diaper']), null);

  assert.match((await runQuickAction(db, 'feed-again', baby, me, S)).text, /No feed logged yet/);
  await repo.addEntry(db, { babyId: baby.id, type: 'bottle', startTime: Date.now() - HOUR, data: { amount: 4, unit: 'oz', contents: 'breast_milk' } }, me);
  const again = await runQuickAction(db, 'feed-again', baby, me, S);
  const last = await repo.lastEntryOfTypes(db, baby.id, ['bottle']);
  assert.ok(last && Date.now() - last.startTime < MIN && last.data.amount === 4 && last.data.contents === 'breast_milk');
  assert.match(again.text, /for Mia$/);

  // Sleep toggles; the explicit forms never do the opposite.
  assert.match((await runQuickAction(db, 'sleep-stop', baby, me, S)).text, /No sleep running/);
  await runQuickAction(db, 'sleep', baby, me, S);
  assert.equal((await repo.getTimers(db, baby.id)).length, 1);
  assert.match((await runQuickAction(db, 'sleep-start', baby, me, S)).text, /already asleep/);
  const stop = await runQuickAction(db, 'sleep', baby, me, S);
  assert.equal(stop.text, "Mia's sleep saved");
  assert.equal((await repo.getTimers(db, baby.id)).length, 0);
  await stop.undo!(); // timer comes back
  assert.equal((await repo.getTimers(db, baby.id)).length, 1);

  // Breast sides: start left, switching to right keeps one timer.
  await runQuickAction(db, 'breast-left', baby, me, S);
  await runQuickAction(db, 'breast-right', baby, me, S);
  const t = (await repo.getTimers(db, baby.id)).find((x) => x.type === 'breast')!;
  assert.deepEqual(t.segments.map((s) => s.side), ['left', 'right']);
  assert.match((await runQuickAction(db, 'feed-again', baby, me, S)).text, /bottle|already running|logged/i);
});

test('voice: drafts are checked, times read on the phone clock, doubtful ones refused', () => {
  const now = at(3, 40);
  assert.deepEqual(localNow(now), { now: '2026-12-05 03:40', weekday: 'Saturday' });
  assert.equal(parseLocal('2026-12-05 03:00'), at(3));
  assert.equal(parseLocal('2026-13-05 03:00'), null);
  assert.equal(parseLocal('3pm'), null);

  const { drafts, skipped } = toDrafts(
    [
      { type: 'bottle', start: '2026-12-05 03:00', amount: 4, unit: 'oz', contents: null },
      { type: 'diaper', start: null, diaper: 'wet' },
      { type: 'sleep', start: '2026-12-05 03:20', end: null },
      { type: 'breast', start: '2026-12-05 01:00', left_minutes: 10, right_minutes: 5, side: 'right' },
      { type: 'sleep', start: '2026-12-04 13:00', end: '2026-12-04 14:30' },
      { type: 'pump', amount: 6, unit: 'oz' },
      { type: 'solids', foods: ['banana', 'banana', ' oatmeal '] },
      { type: 'note', note: 'Seemed fussy after the bath' },
    ],
    { now, settings: S, lastBottleContents: 'breast_milk' },
  );
  const refused = toDrafts(
    [
      { type: 'bottle', start: '2026-12-05 03:00', amount: null },
      { type: 'diaper', start: '2026-12-05 09:00', diaper: 'dirty' },
      { type: 'bottle', amount: 90, unit: 'oz' },
      { type: 'medicine', medicine: 'Tylenol', amount: 2.5, dose_unit: null },
      { type: 'temperature', temperature: 38.5 },
      { type: 'dance' },
    ],
    { now, settings: S, lastBottleContents: 'breast_milk' },
  );
  assert.equal(drafts.length, 8);
  const [b, d, sl, br, nap, pump, solids, note] = drafts;
  assert.deepEqual(b, { kind: 'entry', type: 'bottle', startTime: at(3), endTime: null, data: { amount: 4, unit: 'oz', contents: 'breast_milk' }, notes: null });
  assert.equal(d.kind === 'entry' && d.startTime, now);
  assert.deepEqual(sl, { kind: 'sleep-timer', startTime: at(3, 20) });
  assert.ok(br.kind === 'entry' && br.endTime === at(1, 15));
  assert.deepEqual(br.kind === 'entry' && br.data, { leftSeconds: 600, rightSeconds: 300, lastSide: 'right' });
  assert.ok(nap.kind === 'entry' && (nap.data as { kind: string }).kind === 'nap');
  assert.deepEqual(pump.kind === 'entry' && pump.data, { leftAmount: 3, rightAmount: 3, unit: 'oz' });
  assert.deepEqual(solids.kind === 'entry' && solids.data, { foods: [{ name: 'Banana' }, { name: 'Oatmeal' }] });
  assert.ok(note.kind === 'entry' && note.notes === 'Seemed fussy after the bath');
  assert.deepEqual(skipped, []);
  assert.equal(refused.drafts.length, 0);
  assert.match(refused.skipped.join('\n'), /bottle: say how much[\s\S]*diaper: the time is in the future[\s\S]*bottle: say how much[\s\S]*medicine: say the medicine[\s\S]*temperature: say the temperature in °F[\s\S]*Something: Joey can't log that/);
  // At most 12 entries from one message.
  assert.equal(toDrafts(Array.from({ length: 20 }, () => ({ type: 'diaper', diaper: 'wet' })), { now, settings: S }).drafts.length, 12);
  // Garbage from the server never throws.
  assert.deepEqual(toDrafts(null as never, { now, settings: S }), { drafts: [], skipped: [] });
  assert.equal(toDrafts([{ type: 'sleep', start: '2026-12-05 03:00', end: '2026-12-05 02:00' }], { now, settings: S }).skipped[0], 'sleep: it ends before it starts');
  assert.match(toDrafts([{ type: 'diaper', start: '2026-12-01 03:00', diaper: 'wet' }], { now, settings: S }).skipped[0], /more than 2 days ago/);
});

test('glance: lock-screen timers and the widget show the right thing', () => {
  const now = at(4);
  const timers = [
    { id: 't1', babyId: 'b1', type: 'sleep', segments: [{ start: at(3, 20) }] },
    { id: 't2', babyId: 'b2', type: 'breast', segments: [{ side: 'left', start: at(3), end: at(3, 10) }] },
    { id: 't3', babyId: 'b1', type: 'pump', segments: [{ start: at(3) }] },
  ] as never;
  const babies = [{ id: 'b1', name: 'Mia' }, { id: 'b2', name: 'Leo' }];
  const [sleep, feed, ...rest] = timerGlances(timers, babies, now);
  assert.equal(rest.length, 0); // pumping has no lock-screen timer
  assert.deepEqual([sleep.title, sleep.countFrom, sleep.pausedMs, sleep.stopUrl], ['Asleep', at(3, 20), null, 'joey://quick?action=sleep-stop&baby=Mia']);
  assert.deepEqual([feed.title, feed.pausedMs, feed.side, feed.babyName], ['Feeding paused', 10 * MIN, null, 'Leo']);

  const g = widgetGlance(babies[0], { lastFeed: bottle, lastDiaper: null, timers, repeatLabel: '4 oz again', units: S });
  assert.deepEqual([g.babyName, g.lastFeedAt, g.lastDiaperAt, g.asleepSince, g.repeatLabel], ['Mia', at(3), undefined, at(3, 20), '4 oz again']);
  // No nulls anywhere: iOS can't store them in widget data.
  assert.ok(!Object.values(g).includes(null));
  assert.ok(!('lastDiaperAt' in g));
  assert.match(g.lastFeed, /Bottle/);
});
