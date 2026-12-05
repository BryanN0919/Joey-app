// Sends a spoken or typed sentence to the voice-log function and saves the drafts the person confirmed.
import type { SQLiteDatabase } from 'expo-sqlite';
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { localNow, type Draft, type RawVoiceEntry } from '@/lib/voice';
import { startSleep } from './actions';
import { addEntry, deleteEntry, getTimers } from './repo';
import { supabase } from './supabase';
import type { Settings } from './types';

export async function readSentence(text: string, settings: Pick<Settings, 'units' | 'temperature'>): Promise<RawVoiceEntry[]> {
  const { data, error } = await supabase.functions.invoke<{ entries?: RawVoiceEntry[] }>('voice-log', {
    body: { text: text.trim(), ...localNow(), units: settings.units, temperature: settings.temperature },
  });
  if (error) {
    if (error instanceof FunctionsFetchError) throw new Error('No connection. Voice logging needs the internet; tap a log button instead.');
    const status = error instanceof FunctionsHttpError ? (error.context as Response | undefined)?.status : undefined;
    if (status === 404 || status === 503) throw new Error("Voice logging isn't set up on the server yet.");
    if (status === 429) throw new Error('Busy right now. Please try again in a moment.');
    if (status === 400 || status === 422) throw new Error('That was too long. Try one or two events at a time.');
    throw new Error("Couldn't read that. Please try again.");
  }
  return data?.entries ?? [];
}

/** Saves confirmed drafts for one baby. Returns how to undo them all. */
export async function saveDrafts(db: SQLiteDatabase, drafts: Draft[], babyId: string, by: string): Promise<() => Promise<void>> {
  const added: string[] = [];
  for (const d of drafts) {
    if (d.kind === 'sleep-timer') {
      const running = (await getTimers(db, babyId)).some((t) => t.type === 'sleep');
      if (!running) await startSleep(db, babyId, by, d.startTime);
      continue;
    }
    added.push(await addEntry(db, { babyId, type: d.type, startTime: d.startTime, endTime: d.endTime, notes: d.notes ?? undefined, data: d.data } as Parameters<typeof addEntry>[1], by));
  }
  return async () => {
    for (const id of added) await deleteEntry(db, id);
  };
}
