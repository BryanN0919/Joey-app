// The ten categories added after step 2: units, guidance, descriptions, and storage in the real on-device database.
import './expo-stubs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './sqlite';
import { migrateDbIfNeeded } from '../src/data/db';
import * as repo from '../src/data/repo';
import { finishTimer } from '../src/data/actions';
import type { AnyEntry, EntryDataMap, EntryType, Units } from '../src/data/types';
import { checkDose, cleanSolids, savedMedicines, tempGuide, triedFoods } from '../src/lib/health';
import { describeEntry } from '../src/lib/summary';
import { HOUR, MIN } from '../src/lib/time';
import { timedActivity } from '../src/lib/timer';
import { cmFrom, formatLength, formatWeight, kgFromLbOz, lbOzFromKg, parseNumber } from '../src/lib/units';

const US: Units = { units: 'oz', weight: 'lb', length: 'in', temperature: 'F' };
const METRIC: Units = { units: 'ml', weight: 'kg', length: 'cm', temperature: 'C' };
const at = (h: number, m = 0) => new Date(2026, 11, 1, h, m).getTime();

async function fresh() {
  const db = open();
  await migrateDbIfNeeded(db);
  const me = (await repo.ensureFamily(db, 'Sam', null)).id;
  const babyId = await repo.saveBaby(db, { name: 'Mia', birthDate: '2026-08-01' });
  return { db, me, babyId };
}

test('units: typed numbers, weight and length', () => {
  assert.equal(parseNumber(' 4,5 '), 4.5);
  assert.equal(parseNumber('.5'), 0.5);
  for (const bad of ['', '.', 'abc', '1.2.3', '-1', '1e5']) assert.equal(parseNumber(bad), null, bad);
  assert.deepEqual(lbOzFromKg(kgFromLbOz(12, 4.5)), { lb: 12, oz: 4.5 });
  assert.deepEqual(lbOzFromKg(kgFromLbOz(11, 15.97)), { lb: 12, oz: 0 }); // never "11 lb 16 oz"
  assert.equal(formatWeight(5.5, 'kg'), '5.5 kg');
  assert.equal(formatLength(cmFrom(24.5, 'in'), 'in'), '24.5 in');
});

test('temperature guidance depends on age and works in both units', () => {
  const level = (value: number, unit: 'F' | 'C', birth: string) => tempGuide({ value, unit }, birth, at(12)).level;
  assert.equal(level(100.4, 'F', '2026-10-15'), 'urgent'); // under 3 months
  assert.equal(level(38, 'C', '2026-10-15'), 'urgent');
  assert.equal(level(100.3, 'F', '2026-10-15'), 'normal');
  assert.equal(level(35.9, 'C', '2026-10-15'), 'urgent');
  assert.equal(level(100.4, 'F', '2026-06-01'), 'fever');
  assert.equal(level(104, 'F', '2026-06-01'), 'urgent');
  assert.equal(level(35.9, 'C', '2026-06-01'), 'low');
  assert.equal(level(38, 'C', 'unknown'), 'urgent'); // no birth date: take the careful answer
});

test('medicine: last dose and minimum time count every caregiver', async () => {
  const { db, me, babyId } = await fresh();
  const give = (by: string, time: number, name: string) => repo.addEntry(db, { babyId, type: 'medicine', startTime: time, data: { name, dose: 2.5, unit: 'ml', minHours: 6 } }, by);
  const first = await give(me, at(8), 'Ibuprofen');
  await give('someone-else', at(10), 'ibuprofen ');
  await give(me, at(11), 'Vitamin D');
  const doses = await repo.entriesOfType(db, babyId, 'medicine');
  assert.deepEqual(savedMedicines(doses).map((m) => m.name), ['Vitamin D', 'ibuprofen ']);

  const now = checkDose(doses, 'Ibuprofen', at(15), 6);
  assert.equal(now.last?.startTime, at(10));
  assert.equal(now.notBefore, at(16));
  assert.equal(now.tooSoon, true);
  assert.equal(checkDose(doses, 'Ibuprofen', at(16), 6).tooSoon, false);
  assert.equal(checkDose(doses, 'Ibuprofen', at(5), 6).tooSoon, true); // a past dose added just before a logged one
  assert.equal(checkDose(doses, 'Ibuprofen', at(15), undefined).tooSoon, false);
  assert.equal(checkDose([doses.find((d) => d.id === first)!], 'Ibuprofen', at(8), 6, first).tooSoon, false); // editing itself
  await repo.deleteEntry(db, first);
  assert.equal((await repo.entriesOfType(db, babyId, 'medicine')).length, 2);
});

test('solids: first time is worked out from earlier meals', async () => {
  const { db, me, babyId } = await fresh();
  const id = await repo.addEntry(db, { babyId, type: 'solids', startTime: at(8), data: { foods: [{ name: 'Banana' }] } }, me);
  const meals = await repo.entriesOfType(db, babyId, 'solids');
  assert.deepEqual(triedFoods(meals), ['Banana']);
  const d = cleanSolids({ meal: 'lunch', foods: [{ name: 'banana' }, { name: 'Egg', allergic: false, symptoms: ['rash'] }] }, meals, at(12));
  assert.equal(d.foods[0].firstTime, undefined);
  assert.equal(d.foods[1].firstTime, true);
  assert.equal(d.foods[1].symptoms, undefined); // turned off again, so not kept
  assert.equal(cleanSolids({ foods: [{ name: 'Banana' }] }, meals, at(8), id).foods[0].firstTime, true); // editing that first meal
});

test('every new category is stored, read back and described', async () => {
  const { db, me, babyId } = await fresh();
  const samples: { [K in Exclude<EntryType, 'sleep' | 'breast' | 'bottle' | 'diaper'>]: [EntryDataMap[K], string, string] } = {
    solids: [{ meal: 'lunch', foods: [{ name: 'Egg', allergic: true, symptoms: ['hives'] }] }, 'Lunch · Egg', 'Lunch · Egg'],
    pump: [{ leftAmount: 2, rightAmount: 1.5, unit: 'oz', destination: 'fridge' }, 'Pumped · 3.5 oz', 'Pumped · 104 ml'],
    growth: [{ weightKg: kgFromLbOz(12, 4) }, 'Growth · 12 lb 4 oz', 'Growth · 5.56 kg'],
    medicine: [{ name: 'Vitamin D', dose: 1, unit: 'drops' }, 'Vitamin D · 1 drops', 'Vitamin D · 1 drops'],
    temperature: [{ value: 100.4, unit: 'F' }, 'Temperature · 100.4 °F', 'Temperature · 38.0 °C'],
    symptom: [{ symptoms: ['Cough', 'Rash'], severity: '1' }, 'Cough, Rash', 'Cough, Rash'],
    doctor: [{ visitType: 'well', provider: 'Dr. Lee', followUpDate: '2026-12-20' }, 'Well visit · Dr. Lee', 'Well visit · Dr. Lee'],
    activity: [{ activity: 'custom', customName: 'Swimming' }, 'Swimming', 'Swimming'],
    note: [{ tag: 'Memory' }, 'Memory', 'Memory'],
    milestone: [{ name: 'First steps', category: 'motor' }, 'First steps', 'First steps'],
  };
  for (const [type, [data, us, metric]] of Object.entries(samples)) {
    const id = await repo.addEntry(db, { babyId, type: type as EntryType, startTime: at(9), notes: 'hello', data } as never, me);
    const e = (await repo.getEntry(db, id)) as AnyEntry;
    assert.deepEqual(e.data, data);
    assert.equal(describeEntry(e, US).title, us);
    assert.equal(describeEntry(e, METRIC).title, metric);
  }
  assert.equal((await repo.entriesBetween(db, babyId, at(0), at(23))).length, 10);
});

test('pump and activity timers become one entry with the timer id', async () => {
  const { db, me, babyId } = await fresh();
  const activity = { activity: 'tummy' } as const;
  const start = Date.now() - 10 * MIN;
  await repo.saveTimer(db, babyId, 'activity', [{ start, activity }], me);
  await repo.saveTimer(db, babyId, 'pump', [{ start: start - HOUR, end: start }], me);
  const timers = await repo.getTimers(db, babyId);
  const tummy = timers.find((t) => t.type === 'activity')!;
  assert.deepEqual(timedActivity(tummy.segments), activity);
  for (let i = 0; i < 2; i++) assert.equal(await finishTimer(db, tummy, me, { type: 'activity', data: activity }), tummy.id);
  assert.equal((await repo.entriesOfType(db, babyId, 'activity')).length, 1);
  const pump = timers.find((t) => t.type === 'pump')!;
  await finishTimer(db, pump, me, { type: 'pump', data: { leftAmount: 2, rightAmount: 2, unit: 'oz' } });
  const [p] = await repo.entriesOfType(db, babyId, 'pump');
  assert.deepEqual([p.startTime, p.endTime], [start - HOUR, start]);
  assert.equal((await repo.getTimers(db, babyId)).length, 0);
});
