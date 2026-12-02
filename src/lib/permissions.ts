import type { Permission } from '@/data/types';

// Mirrors the server's rules so the app doesn't offer what would be refused. The server decides.
type Who = { id: string; permission: Permission };

export const canLog = (me: Who) => me.permission !== 'view';
export const canManage = (me: Who) => me.permission === 'full';
export const canEdit = (me: Who, createdById: string) => me.permission === 'full' || (me.permission === 'log' && createdById === me.id);

export const PERMISSIONS: { value: Permission; label: string; detail: string }[] = [
  { value: 'full', label: 'Full access', detail: 'Log, edit everything, and manage the baby and caregivers.' },
  { value: 'log', label: 'Can log only', detail: 'Add entries and run timers. Edit only their own entries.' },
  { value: 'view', label: 'View only', detail: 'See everything, change nothing.' },
];
export const permissionLabel = (p: Permission) => PERMISSIONS.find((x) => x.value === p)?.label ?? p;

export type Role = 'mom' | 'dad' | 'parent' | 'grandparent' | 'nanny' | 'other';
export const ROLES: { value: Role; label: string }[] = [
  { value: 'mom', label: 'Mom' },
  { value: 'dad', label: 'Dad' },
  { value: 'parent', label: 'Parent' },
  { value: 'grandparent', label: 'Grandparent' },
  { value: 'nanny', label: 'Nanny' },
  { value: 'other', label: 'Other' },
];
export const roleLabel = (r: string) => ROLES.find((x) => x.value === r)?.label ?? 'Other';
