// Прості події між екранами: відкрити «Нова задача», відкрити Налаштування, «задачі змінились — перезавантаж».
import { useEffect, useSyncExternalStore } from 'react';

function flag() {
  let v: { open: boolean; clientId?: number | null } = { open: false };
  const subs = new Set<() => void>();
  return {
    open: (clientId: number | null = null) => { v = { open: true, clientId }; subs.forEach((f) => f()); },
    close: () => { v = { open: false }; subs.forEach((f) => f()); },
    use: () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => v),
  };
}
export const addTaskSheet = flag();
export const settingsSheet = flag();

const changed = new Set<() => void>();
export const tasksChanged = () => changed.forEach((f) => f());
export function useOnTasksChanged(fn: () => void) {
  useEffect(() => { changed.add(fn); return () => { changed.delete(fn); }; }, [fn]);
}
