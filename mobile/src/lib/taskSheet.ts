// Відкрити картку задачі з будь-якого екрана: openTask(id). Після змін — onChange, щоб екран перезавантажив список.
import { useSyncExternalStore } from 'react';

let state: { id: number | null; onChange?: () => void } = { id: null };
const subs = new Set<() => void>();
export function openTask(id: number, onChange?: () => void) { state = { id, onChange }; subs.forEach((f) => f()); }
export function closeTask() { state = { id: null }; subs.forEach((f) => f()); }
export const useTaskSheet = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);
