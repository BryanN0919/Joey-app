import { useCallback, useEffect, useRef, useState } from 'react';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { subscribe, type Topic } from './events';

/**
 * Runs `query` now and again whenever one of `topics` changes.
 * `deps` should list everything the query reads from the component.
 */
export function useLiveQuery<T>(query: (db: SQLiteDatabase) => Promise<T>, topics: Topic[], deps: unknown[]): T | undefined {
  const db = useSQLiteContext();
  const [value, setValue] = useState<T>();
  const queryRef = useRef(query);
  queryRef.current = query;
  const topicKey = topics.join(',');

  const run = useCallback(() => {
    let cancelled = false;
    queryRef
      .current(db)
      .then((v) => {
        if (!cancelled) setValue(v);
      })
      .catch((err) => console.warn('[joey] query failed', err));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, ...deps]);

  useEffect(() => {
    let cancelRun = run();
    const unsub = subscribe((topic) => {
      if (topicKey.split(',').includes(topic)) {
        cancelRun();
        cancelRun = run();
      }
    });
    return () => {
      cancelRun();
      unsub();
    };
  }, [run, topicKey]);

  return value;
}

/** Re-renders every `intervalMs` so live counters ("Awake for 1h 42m") stay current. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
