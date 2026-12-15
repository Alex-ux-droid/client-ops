// Спільні шматки екранів: картка, заголовок секції, мітка-«пігулка», рядок задачі.
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { kindOf } from '@/lib/kinds';
import { openTask } from '@/lib/taskSheet';
import { useTheme, type Theme } from '@/lib/theme';

export type Task = { id: number; title: string; client_id?: number | null; client: string | null; kind?: string; status: string; priority: string; due: string | null; time: string | null; items: string | null };

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return <View style={[s.card, { backgroundColor: t.card, borderColor: t.line }, style]}>{children}</View>;
}

export function Section({ title, right }: { title: string; right?: string }) {
  const t = useTheme();
  return (
    <View style={s.sec}>
      <Text style={[s.secT, { color: t.text }]}>{title}</Text>
      {right ? <Text style={[s.secR, { color: t.dim }]}>{right}</Text> : null}
    </View>
  );
}

export function Pill({ text, color }: { text: string; color?: string }) {
  const t = useTheme();
  return <Text style={[s.pill, { backgroundColor: t.chip, color: color ?? t.dim }]}>{text}</Text>;
}

// Мітка проєкту на задачі: кольорова крапка категорії + назва (або «особисте»).
export function KindPill({ task }: { task: Task }) {
  const t = useTheme();
  const k = kindOf(task.kind ?? (task.client ? 'client' : 'personal'));
  return (
    <View style={[s.kp, { backgroundColor: t.chip }]}>
      <View style={[s.kdot, { backgroundColor: k.color }]} />
      <Text style={{ color: t.dim, fontSize: 13 }}>{task.client ?? 'особисте'}</Text>
    </View>
  );
}

const today = () => new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);
export function dueLabel(due: string | null, time: string | null): { text: string; late: boolean } | null {
  if (!due) return null;
  const d = today();
  const late = due < d;
  const [, m, day] = due.split('-');
  const text = due === d ? 'сьогодні' : late ? `прострочено ${day}.${m}` : `${day}.${m}`;
  return { text: time ? `${text} ${time}` : text, late };
}

// Рядок задачі: кружечок — «готово» (з вібрацією), повторний тап — повернути; тап по тексту — картка задачі.
export function TaskRow({ task, onToggle, last, onChange }: { task: Task; onToggle: (t: Task) => Promise<void>; last?: boolean; onChange?: () => void }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const done = task.status === 'done';
  const due = dueLabel(task.due, task.time);
  return (
    <View style={[s.task, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
      <Pressable
        hitSlop={12}
        disabled={busy}
        onPress={async () => {
          setBusy(true);
          Haptics.notificationAsync(done ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success);
          try { await onToggle(task); } finally { setBusy(false); }
        }}>
        <SymbolView name={done ? 'checkmark.circle.fill' : 'circle'} size={24} tintColor={done ? t.ok : task.priority === 'high' ? t.bad : t.dim} />
      </Pressable>
      <Pressable onPress={() => openTask(task.id, onChange)} style={{ flex: 1, gap: 4 }}>
        <Text style={[s.taskT, { color: done ? t.dim : t.text }, done && { textDecorationLine: 'line-through' }]}>{task.title}</Text>
        {(task.client || task.kind || due || task.items) ? (
          <View style={s.meta}>
            {due ? <Pill text={due.text} color={due.late && !done ? t.bad : undefined} /> : null}
            {task.client || task.kind ? <KindPill task={task} /> : null}
            {task.items ? <Pill text={`☑ ${task.items}`} /> : null}
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  const t = useTheme();
  return <Text style={{ color: t.dim, fontSize: 15, padding: 16 }}>{text}</Text>;
}

export const btn = (t: Theme) => ({ backgroundColor: t.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center' as const });

const s = StyleSheet.create({
  card: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', borderCurve: 'continuous' },
  sec: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 18, marginBottom: 8, paddingHorizontal: 4 },
  secT: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  secR: { fontSize: 13 },
  kp: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  kdot: { width: 7, height: 7, borderRadius: 4 },
  pill: { fontSize: 13, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  task: { flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 12, alignItems: 'flex-start' },
  taskT: { fontSize: 16, lineHeight: 21 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
