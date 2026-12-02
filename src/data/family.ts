// Server calls for caregivers and invites. These need a connection; the results reach the
// local tables through the next sync, so nothing here writes to this phone's database.
import type { Role } from '@/lib/permissions';
import { supabase } from './supabase';
import type { Permission } from './types';

export type Invite = { id: string; permission: Permission; role: Role; expires_at: number };
export type InvitePreview = { inviter: string | null; baby: string | null; permission: Permission; role: Role };

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const createInvite = async (familyId: string, permission: Permission, role: Role) =>
  (await rpc<{ id: string; code: string; expires_at: number }[]>('create_invite', { p_family: familyId, p_permission: permission, p_role: role }))[0];

export const revokeInvite = (id: string) => rpc<null>('revoke_invite', { p_invite: id });

export async function pendingInvites(familyId: string): Promise<Invite[]> {
  const { data, error } = await supabase
    .from('invites')
    .select('id, permission, role, expires_at')
    .eq('family_id', familyId)
    .is('accepted_by', null)
    .is('revoked_at', null)
    .gt('expires_at', Date.now())
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data as Invite[];
}

export const previewInvite = async (code: string) => (await rpc<InvitePreview[]>('preview_invite', { p_code: code }))[0];

/** Reuse `caregiverId` when retrying, so a dropped connection can't use the invite up. Returns the family id. */
export const acceptInvite = (code: string, caregiverId: string, name: string, role: Role) =>
  rpc<string>('accept_invite', { p_code: code, p_caregiver: caregiverId, p_display_name: name, p_role: role });

export const setCaregiverPermission = (id: string, permission: Permission) =>
  rpc<null>('set_caregiver_permission', { p_caregiver: id, p_permission: permission });

/** Erases the baby's data for every caregiver in the family. */
export const deleteFamily = (familyId: string) => rpc<null>('delete_family', { p_family: familyId });

/** `wipe`: families the person agreed to erase because nobody else has full access. */
export const deleteAccount = (wipe: string[]) => rpc<null>('delete_account', { p_wipe: wipe });

export const removeCaregiver = (id: string) => rpc<null>('remove_caregiver', { p_caregiver: id });
