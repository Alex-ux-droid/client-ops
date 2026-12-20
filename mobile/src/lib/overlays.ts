// Лічильник відкритих шторок (UI-RULES 1.1): поки відкрита хоч одна — плаваюча «+» ховається.
import { useEffect, useSyncExternalStore } from 'react';

let n = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** Викликає SheetOverlay, поки змонтований. */
export function useCountOverlay(on = true) {
  useEffect(() => {
    if (!on) return;
    n += 1; emit();
    return () => { n -= 1; emit(); };
  }, [on]);
}
export function useAnyOverlay() { return useSyncExternalStore(subscribe, () => n > 0); }
