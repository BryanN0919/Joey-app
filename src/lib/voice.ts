// Voice and text logging: checks the drafts the voice-log function returns and turns them into
// entries Joey can save. Pure, so it can be tested. Anything doubtful is dropped with a reason,
// and the person confirms before anything is saved.
import type { BottleData, DiaperData, EntryDataMap, EntryType, MedicineData, Settings } from '../data/types';
import { MIN } from './time';

/** One entry as Claude returns it (schema in supabase/functions/voice-log). Every field may be wrong or missing. */
export type RawVoiceEntry = {
  type?: string;
  start?: string | null;
  end?: string | null;
  amount?: number | null;
  unit?: string | null;
  contents?: string | null;
  diaper?: string | null;
  side?: string | null;
  left_minutes?: number | null;
  right_minutes?: number | null;
  left_amount?: number | null;
  right_amount?: number | null;
  foods?: string[] | null;
  medicine?: string | null;
  dose_unit?: string | null;
  temperature?: number | null;
  note?: string | null;
};

export type Draft =
  | { kind: 'entry'; type: EntryType; startTime: number; endTime: number | null; data: EntryDataMap[EntryType]; notes: string | null }
  /** "Fell asleep at 8:10" with no wake time: a running sleep timer from then. */
  | { kind: 'sleep-timer'; startTime: number };

/** "2026-12-05 03:40" on the phone's clock → epoch ms. */
export function parseLocal(s: string | null | undefined): number | null {
  const m = typeof s === 'string' ? /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(s.trim()) : null;
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const t = new Date(y, mo - 1, d, h, mi).getTime();
  return Number.isFinite(t) ? t : null;
}

/** What the function needs to read times: the phone's clock as "YYYY-MM-DD HH:MM" and the weekday. */
export function localNow(now = Date.now()): { now: string; weekday: string } {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, '0');
  return { now: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`, weekday: 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ')[d.getDay()] };
}

const pos = (n: unknown, max: number) => (typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= max ? n : null);
const oneOf = <T extends string>(v: unknown, list: readonly T[]) => (list.includes(v as T) ? (v as T) : null);
const LABEL: Partial<Record<string, string>> = { sleep: 'sleep', breast: 'breastfeed', bottle: 'bottle', diaper: 'diaper', pump: 'pumping', solids: 'meal', medicine: 'medicine', temperature: 'temperature', note: 'note' };

/**
 * Checks each raw entry. Times more than 5 minutes ahead, or over 2 days back, are refused rather
 * than guessed at; so are amounts outside sensible limits and entries missing what they need.
 */
export function toDrafts(
  raw: RawVoiceEntry[],
  ctx: { now: number; settings: Pick<Settings, 'units' | 'temperature'>; lastBottleContents?: BottleData['contents'] },
): { drafts: Draft[]; skipped: string[] } {
  const { now, settings } = ctx;
  const drafts: Draft[] = [];
  const skipped: string[] = [];
  const skip = (r: RawVoiceEntry, why: string) => skipped.push(`${LABEL[r.type ?? ''] ?? 'Something'}: ${why}`);

  for (const r of Array.isArray(raw) ? raw.slice(0, 12) : []) {
    if (!r || typeof r !== 'object') continue;
    const start = r.start == null ? now : parseLocal(r.start);
    const end = r.end == null ? null : parseLocal(r.end);
    if (start === null || (r.end != null && end === null)) {
      skip(r, "couldn't read the time");
      continue;
    }
    if (start > now + 5 * MIN || (end !== null && end > now + 5 * MIN)) {
      skip(r, 'the time is in the future');
      continue;
    }
    if (start < now - 2 * 24 * 60 * MIN) {
      skip(r, 'more than 2 days ago; add it from the Timeline');
      continue;
    }
    if (end !== null && end <= start) {
      skip(r, 'it ends before it starts');
      continue;
    }
    const entry = (type: EntryType, data: EntryDataMap[EntryType], endTime: number | null = null, notes: string | null = null) =>
      drafts.push({ kind: 'entry', type, startTime: start, endTime: endTime !== null ? Math.min(endTime, now) : null, data, notes });

    switch (r.type) {
      case 'sleep': {
        if (end === null) drafts.push({ kind: 'sleep-timer', startTime: start });
        else entry('sleep', { kind: new Date(start).getHours() >= 18 || new Date(start).getHours() < 6 ? 'night' : 'nap' }, end);
        break;
      }
      case 'breast': {
        let left = pos(r.left_minutes, 120) ?? 0;
        let right = pos(r.right_minutes, 120) ?? 0;
        const side = oneOf(r.side, ['left', 'right'] as const);
        if (!left && !right && end !== null && side) {
          if (side === 'left') left = (end - start) / MIN;
          else right = (end - start) / MIN;
        }
        if (!left && !right) {
          skip(r, 'say how long, or which side and when it ended');
          break;
        }
        const lastSide = side ?? (right && !left ? 'right' : 'left');
        const total = (left + right) * MIN;
        entry('breast', { leftSeconds: Math.round(left * 60), rightSeconds: Math.round(right * 60), lastSide }, end ?? start + total);
        break;
      }
      case 'bottle': {
        const unit = oneOf(r.unit, ['oz', 'ml'] as const) ?? settings.units;
        const amount = pos(r.amount, unit === 'oz' ? 16 : 500);
        if (!amount) {
          skip(r, 'say how much');
          break;
        }
        const contents = oneOf(r.contents, ['formula', 'breast_milk', 'mixed'] as const) ?? ctx.lastBottleContents ?? 'formula';
        entry('bottle', { amount, unit, contents }, end);
        break;
      }
      case 'diaper': {
        const kind = oneOf(r.diaper, ['wet', 'dirty', 'both', 'dry'] as const satisfies readonly DiaperData['kind'][]);
        if (!kind) skip(r, 'say wet, dirty or both');
        else entry('diaper', { kind });
        break;
      }
      case 'pump': {
        const unit = oneOf(r.unit, ['oz', 'ml'] as const) ?? settings.units;
        const max = unit === 'oz' ? 20 : 600;
        let left = pos(r.left_amount, max) ?? 0;
        let right = pos(r.right_amount, max) ?? 0;
        const total = pos(r.amount, max * 2);
        if (!left && !right && total) left = right = Math.round((total / 2) * 100) / 100;
        if (!left && !right) skip(r, 'say how much');
        else entry('pump', { leftAmount: left, rightAmount: right, unit }, end);
        break;
      }
      case 'solids': {
        const foods = (r.foods ?? []).filter((f) => typeof f === 'string' && f.trim()).map((f) => f.trim().slice(0, 60));
        if (!foods.length) skip(r, 'say what was eaten');
        else entry('solids', { foods: [...new Set(foods)].slice(0, 10).map((name) => ({ name: name.charAt(0).toUpperCase() + name.slice(1) })) });
        break;
      }
      case 'medicine': {
        const name = typeof r.medicine === 'string' ? r.medicine.trim().slice(0, 100) : '';
        const unit = oneOf(r.dose_unit, ['ml', 'mg', 'drops', 'tablet', 'IU'] as const satisfies readonly MedicineData['unit'][]);
        const dose = pos(r.amount, 1000);
        if (!name || !dose || !unit) skip(r, 'say the medicine, the dose and its unit');
        else entry('medicine', { name, dose, unit });
        break;
      }
      case 'temperature': {
        const unit = settings.temperature;
        const value = typeof r.temperature === 'number' ? r.temperature : NaN;
        const ok = unit === 'F' ? value >= 90 && value <= 110 : value >= 32 && value <= 43.5;
        if (!ok) skip(r, `say the temperature in °${unit}`);
        else entry('temperature', { value, unit });
        break;
      }
      case 'note': {
        const text = typeof r.note === 'string' ? r.note.trim().slice(0, 2000) : '';
        if (!text) skip(r, 'nothing to save');
        else entry('note', {}, null, text);
        break;
      }
      default:
        skip(r, "Joey can't log that by voice yet");
    }
  }
  return { drafts, skipped };
}
