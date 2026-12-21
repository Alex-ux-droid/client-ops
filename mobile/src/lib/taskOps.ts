// Дії із задачею з будь-якого екрана: одна точка → сервер → «задачі змінились» (усі екрани перезавантажують лічильники).
import * as Haptics from 'expo-haptics';
import { ActionSheetIOS, Alert } from 'react-native';
import { api } from './api';
import { tasksChanged } from './events';

export type TaskLite = { id: number; title: string; status: string; priority: string; due: string | null; waiting?: boolean; client_id?: number | null; goal?: number | null };

export const kyivDay = (plus = 0) => new Date(Date.now() + 2 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10);
export const nextMonday = () => { const d = new Date(Date.now() + 2 * 3600_000); return kyivDay(((8 - d.getUTCDay()) % 7) || 7); };

export async function patchTask(id: number, body: Record<string, unknown>) {
  try { await api('/api/mobile/tasks', { method: 'PATCH', body: { id, ...body } }); tasksChanged(); return true; }
  catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); return false; }
}

export const toggleDone = (t: TaskLite) => {
  Haptics.notificationAsync(t.status === 'done' ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success);
  return patchTask(t.id, { status: t.status === 'done' ? 'todo' : 'done' });
};
export const startPause = (t: TaskLite) => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); return patchTask(t.id, { status: t.status === 'doing' ? 'todo' : 'doing' }); };
export const postpone = (t: TaskLite, due: string | null) => { Haptics.selectionAsync(); return patchTask(t.id, { due_date: due }); };

/** Вибір дати: сьогодні / завтра / понеділок / +7 / без дати. */
export function pickDate(t: TaskLite) {
  const opts = [{ l: 'Сьогодні', d: kyivDay(0) }, { l: 'Завтра', d: kyivDay(1) }, { l: 'Понеділок', d: nextMonday() }, { l: 'Через тиждень', d: kyivDay(7) }, { l: 'Без терміну', d: null }];
  ActionSheetIOS.showActionSheetWithOptions({ title: 'Перенести', message: t.title, options: [...opts.map((o) => o.l), 'Скасувати'], cancelButtonIndex: opts.length },
    (i) => { if (i < opts.length) postpone(t, opts[i].d); });
}

/** Покласти задачу в ціль «Плану» (цілі її проєкту, що ще не скінчились) або прибрати з цілі. */
export async function pickGoal(t: TaskLite) {
  try {
    const r = await api<{ goals: { id: number; title: string; when: string }[] }>(`/api/mobile/plan?goals_for=${t.client_id ?? 0}`);
    const opts = [...r.goals.map((g) => ({ l: `${g.id === t.goal ? '✓ ' : ''}${g.title} · ${g.when}`, id: g.id as number | null })), ...(t.goal ? [{ l: 'Прибрати з цілі', id: null }] : [])];
    if (!opts.length) { Alert.alert('Цілей нема', 'У цього проєкту ще нема цілей. Додай у Календар → «Цілі на місяць».'); return; }
    ActionSheetIOS.showActionSheetWithOptions({ title: 'У ціль', message: t.title, options: [...opts.map((o) => o.l), 'Скасувати'], cancelButtonIndex: opts.length },
      async (i) => {
        if (i >= opts.length) return;
        try { await api('/api/mobile/plan', { method: 'POST', body: { op: 'task_goal', task_id: t.id, goal_id: opts[i].id } }); Haptics.selectionAsync(); tasksChanged(); }
        catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
      });
  } catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
}

/** Усі дії одним меню (довгий тап по задачі). */
export function taskMenu(t: TaskLite, open: () => void) {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  const done = t.status === 'done';
  const acts: { l: string; run: () => unknown; bad?: boolean }[] = done
    ? [{ l: 'Повернути в роботу', run: () => toggleDone(t) }, { l: 'Відкрити', run: open }]
    : [
      { l: '✓ Зроблено', run: () => toggleDone(t) },
      { l: t.status === 'doing' ? '⏸ Пауза' : '▶ Почати роботу', run: () => startPause(t) },
      { l: 'Перенести…', run: () => pickDate(t) },
      { l: t.goal ? '🎯 Інша ціль…' : '🎯 У ціль…', run: () => pickGoal(t) },
      { l: t.waiting ? 'Більше не чекаю' : '⏳ Чекаю на когось', run: () => patchTask(t.id, { waiting: !t.waiting }) },
      { l: t.priority === 'high' ? 'Зняти «важливо»' : '⚑ Важливо', run: () => patchTask(t.id, { priority: t.priority === 'high' ? 'normal' : 'high' }) },
      { l: 'Відкрити', run: open },
    ];
  ActionSheetIOS.showActionSheetWithOptions({ title: t.title, options: [...acts.map((a) => a.l), 'Скасувати'], cancelButtonIndex: acts.length },
    (i) => { if (i < acts.length) acts[i].run(); });
}

/** Хвилини → «1 год 20 хв». */
export const mins = (m: number) => (m < 60 ? `${m} хв` : `${Math.floor(m / 60)} год${m % 60 ? ` ${m % 60} хв` : ''}`);
