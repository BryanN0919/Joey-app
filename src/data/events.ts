// Tiny change bus: every write in repo.ts announces which table changed, and
// live queries re-run. The step-2 sync engine will announce remote changes the same way.
export type Topic = 'entries' | 'timers' | 'babies' | 'family' | 'settings' | 'reminders';

type Listener = (topic: Topic) => void;
const listeners = new Set<Listener>();

export function notifyChange(topic: Topic) {
  for (const l of listeners) l(topic);
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
