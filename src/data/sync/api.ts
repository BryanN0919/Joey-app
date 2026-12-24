import { supabase } from '../supabase';
import type { PushResult, Row, SyncApi } from './types';

function ok<T>(r: { data: T | null; error: unknown }): T {
  if (r.error) throw r.error;
  return r.data as T;
}

export const supabaseApi: SyncApi = {
  myCaregivers: async (accountId) => ok(await supabase.from('caregivers').select('*').eq('account_id', accountId)) as Row[],
  createFamily: async (familyId, caregiverId, name) => {
    ok(await supabase.rpc('create_family', { p_family: familyId, p_caregiver: caregiverId, p_display_name: name }));
  },
  push: async (familyId, changes) => ok(await supabase.rpc('sync_push', { p_family: familyId, p_changes: changes })) as PushResult[],
  pull: async (table, familyId, cursor, limit) =>
    ok(
      await supabase
        .from(table)
        .select('*')
        .eq(table === 'families' ? 'id' : 'family_id', familyId)
        .gt('server_seq', cursor)
        .order('server_seq')
        .limit(limit),
    ) as Row[],
  notify: async (entryIds) => {
    const { error } = await supabase.functions.invoke('notify-entries', { body: { entryIds } });
    if (error) throw error;
  },
};
