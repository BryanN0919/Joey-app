// expo-sqlite's async API on top of node:sqlite.
import { DatabaseSync } from 'node:sqlite';

// node:sqlite rows have no prototype; expo-sqlite's are plain objects.
const plain = (r: any) => (r ? { ...r } : null);

export function open() {
  const raw = new DatabaseSync(':memory:');
  const db: any = {
    raw,
    execAsync: async (sql: string) => raw.exec(sql),
    runAsync: async (sql: string, ...p: any[]) => raw.prepare(sql).run(...p),
    getFirstAsync: async (sql: string, ...p: any[]) => plain(raw.prepare(sql).get(...p)),
    getAllAsync: async (sql: string, ...p: any[]) => raw.prepare(sql).all(...p).map(plain),
    withTransactionAsync: async (fn: () => Promise<void>) => {
      raw.exec('BEGIN');
      try {
        await fn();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return db;
}
