// Прості події між екранами: відкрити «Нова задача» (швидке додавання; text — одразу текстом, без голосу), відкрити Налаштування, «задачі змінились — перезавантаж».
import { useEffect, useSyncExternalStore } from 'react';

function flag() {
  // at — з Календаря: тап по порожній годині відкриває «Нова задача», і задачі без дати отримують цю дату й час.
  let v: { open: boolean; clientId?: number | null; text?: boolean; at?: { date: string; time: string | null } } = { open: false };
  const subs = new Set<() => void>();
  return {
    open: (clientId: number | null = null, text = false, at?: { date: string; time: string | null }) => { v = { open: true, clientId, text, at }; subs.forEach((f) => f()); },
    close: () => { v = { open: false }; subs.forEach((f) => f()); },
    subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
    get: () => v,
  };
}
export const addTaskSheet = flag();
export const settingsSheet = flag();
export const reviewSheet = flag(); // «Закрити день» — вечірній огляд
// Хуки ОБОВʼЯЗКОВО з назвою use… на верхньому рівні: React Compiler вважав `settingsSheet.use()` звичайною
// функцією, кешував її (викликалась лише раз) → порядок хуків ламався → «Cannot read property 'next' of undefined».
export function useSettingsSheet() { return useSyncExternalStore(settingsSheet.subscribe, settingsSheet.get); }
export function useAddTaskSheet() { return useSyncExternalStore(addTaskSheet.subscribe, addTaskSheet.get); }
export function useReviewSheet() { return useSyncExternalStore(reviewSheet.subscribe, reviewSheet.get); }

const changed = new Set<() => void>();
export const tasksChanged = () => changed.forEach((f) => f());
export function useOnTasksChanged(fn: () => void) {
  useEffect(() => { changed.add(fn); return () => { changed.delete(fn); }; }, [fn]);
}

// День, вибраний у «Календарі»: поки Календар на екрані, велика «+» додає задачу саме на цей день (як у TickTick).
let fabDay: string | null = null;
export const setFabDay = (d: string | null) => { fabDay = d; };
export const getFabDay = () => fabDay;
