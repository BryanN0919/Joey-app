// "Joey, cheer!" — fired when a new milestone is saved on this phone. Home's kangaroo listens.
type Listener = () => void;
const listeners = new Set<Listener>();

export function celebrate() {
  for (const l of listeners) l();
}

export function onCelebrate(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
