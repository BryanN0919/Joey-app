export const TABLES = ['families', 'caregivers', 'babies', 'entries', 'active_timers'] as const;
export type Table = (typeof TABLES)[number];
export type Row = Record<string, any> & { id: string };
export type PushResult = { table: Table; id: string; status: 'ok' | 'stale' | 'rejected'; reason: string | null; row: Row | null };

/** What the engine needs from the server. Tests supply their own. */
export interface SyncApi {
  /** Every caregiver row belonging to the signed-in account, including removed ones. */
  myCaregivers(accountId: string): Promise<Row[]>;
  createFamily(familyId: string, caregiverId: string, name: string): Promise<void>;
  push(familyId: string, changes: { table: Table; row: Row }[]): Promise<PushResult[]>;
  /** Rows after `cursor`, lowest server_seq first. */
  pull(table: Table, familyId: string, cursor: number, limit: number): Promise<Row[]>;
  /** New entries this phone just uploaded, so other caregivers get a push. Best effort, optional. */
  notify?(entryIds: string[]): Promise<void>;
}
