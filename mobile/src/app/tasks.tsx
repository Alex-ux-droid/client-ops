// Робота: зверху — над чим я зараз (в роботі), далі моя черга (перетягую, щоб змінити порядок), потім «Далі» і «Зроблено».
// Довгий тап по задачі в черзі — перетягнути. Тап — картка задачі. Кружечок — зроблено.
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { NestedReorderableList, ScrollViewContainer, reorderItems, useReorderableDrag, type ReorderableListReorderEvent } from 'react-native-reorderable-list';
import { Card, Empty, Pill, Section, TaskRow, dueLabel, type Task } from '@/components/ui';
import { api, useData } from '@/lib/api';
import { openTask } from '@/lib/taskSheet';
import { useTheme } from '@/lib/theme';

type Work = { doing: Task[]; queue: Task[]; later: Task[]; done: (Task & { doneAt: string | null })[]; doneToday: number };
const WHEN = [{ k: 'today', l: 'Сьогодні' }, { k: 'tomorrow', l: 'Завтра' }, { k: 'none', l: 'Без дати' }] as const;
const kyivDay = (plus: number) => new Date(Date.now() + 2 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10);
const dayUa = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T') + 'Z');
  const k = new Date(d.getTime() + 2 * 3600_000).toISOString().slice(0, 10);
  return k === kyivDay(0) ? 'Сьогодні' : k === kyivDay(-1) ? 'Вчора' : d.toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Kyiv' });
};

export default function WorkScreen() {
  const t = useTheme();
  const [view, setView] = useState<'now' | 'later' | 'done'>('now');
  const [when, setWhen] = useState<(typeof WHEN)[number]['k']>('today');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const { data, setData, error, refreshing, reload } = useData<Work>('/api/mobile/work');

  const setStatus = async (task: Task, status: string) => {
    setData((x) => x && {
      ...x,
      doing: status === 'doing' ? [...x.doing.filter((f) => f.id !== task.id), { ...task, status }] : x.doing.filter((f) => f.id !== task.id),
      queue: x.queue.map((f) => (f.id === task.id ? { ...f, status } : f)).filter((f) => status !== 'doing' || f.id !== task.id),
      later: x.later.map((f) => (f.id === task.id ? { ...f, status } : f)),
    });
    try { setData(await api<Work>('/api/mobile/tasks', { method: 'PATCH', body: { id: task.id, status } }).then(() => api<Work>('/api/mobile/work'))); }
    catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
  };
  const toggle = async (task: Task) => setStatus(task, task.status === 'done' ? 'todo' : 'done');

  const onReorder = ({ from, to }: ReorderableListReorderEvent) => {
    if (!data || from === to) return;
    const queue = reorderItems(data.queue, from, to);
    setData({ ...data, queue });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    api('/api/mobile/work', { method: 'POST', body: { order: queue.map((q) => q.id) } }).catch((e) => Alert.alert('Порядок не збережено', String(e.message)));
  };

  const add = async () => {
    const text = title.trim();
    if (!text || saving) return;
    setSaving(true);
    try {
      const due = when === 'today' ? kyivDay(0) : when === 'tomorrow' ? kyivDay(1) : null;
      await api('/api/mobile/tasks', { method: 'POST', body: { title: text, due_date: due } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTitle('');
      reload();
    } catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
    finally { setSaving(false); }
  };

  const doneGroups = (data?.done ?? []).reduce<{ day: string; items: Task[] }[]>((acc, x) => {
    const day = dayUa(x.doneAt);
    const g = acc.find((a) => a.day === day);
    if (g) g.items.push(x); else acc.push({ day, items: [x] });
    return acc;
  }, []);
  const open = data ? data.doing.length + data.queue.length : 0;

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollViewContainer contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} />}>
        <Text style={[s.h1, { color: t.text }]}>Робота</Text>
        {data ? <Text style={{ color: t.dim, fontSize: 15, marginTop: 2 }}>{`у черзі ${open} · сьогодні закрив ${data.doneToday}`}</Text> : null}

        <Card style={{ padding: 12, gap: 10, marginTop: 12 }}>
          <TextInput value={title} onChangeText={setTitle} onSubmitEditing={add} placeholder="Нова задача…" placeholderTextColor={t.dim} returnKeyType="done" style={[s.input, { color: t.text }]} />
          <View style={s.row}>
            {WHEN.map((w) => (
              <Pressable key={w.k} onPress={() => { Haptics.selectionAsync(); setWhen(w.k); }} style={[s.chip, { backgroundColor: when === w.k ? t.ink : t.chip }]}>
                <Text style={{ color: when === w.k ? t.onInk : t.text, fontSize: 14, fontWeight: when === w.k ? '600' : '400' }}>{w.l}</Text>
              </Pressable>
            ))}
            <Pressable onPress={add} disabled={!title.trim() || saving} style={[s.add, { backgroundColor: t.accent, opacity: title.trim() && !saving ? 1 : 0.4 }]}>
              <Text style={{ color: t.onAccent, fontWeight: '600', fontSize: 14 }}>Додати</Text>
            </Pressable>
          </View>
        </Card>

        <View style={[s.seg, { backgroundColor: t.chip }]}>
          {([{ k: 'now', l: 'Зараз' }, { k: 'later', l: `Далі${data ? ` · ${data.later.length}` : ''}` }, { k: 'done', l: 'Зроблено' }] as const).map((v) => (
            <Pressable key={v.k} onPress={() => { Haptics.selectionAsync(); setView(v.k); }} style={[s.segI, view === v.k && { backgroundColor: t.raised }]}>
              <Text style={{ color: t.text, fontSize: 14, fontWeight: view === v.k ? '600' : '400' }}>{v.l}</Text>
            </Pressable>
          ))}
        </View>

        {!data ? <Card style={{ marginTop: 12 }}><Empty text={error ? `Не вийшло завантажити (${error}). Потягни екран вниз.` : 'Завантажую…'} /></Card> : view === 'now' ? (
          <>
            <Section title="В роботі" right={data.doing.length ? `${data.doing.length}` : undefined} />
            <Card style={data.doing.length ? { borderColor: t.accent, borderWidth: 1.5, backgroundColor: t.accentSoft } : undefined}>
              {data.doing.length ? data.doing.map((x, i) => (
                <View key={x.id}>
                  <TaskRow task={x} onToggle={toggle} onChange={reload} last />
                  <View style={[s.doingBar, i < data.doing.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
                    <Pressable onPress={() => setStatus(x, 'todo')} style={[s.mini, { backgroundColor: t.chip }]}><Text style={{ color: t.text, fontSize: 13 }}>⏸ Відкласти в чергу</Text></Pressable>
                  </View>
                </View>
              )) : <Empty text="Ні над чим не працюєш. Натисни ▶ на задачі в черзі, щоб почати." />}
            </Card>

            <Section title="Черга" right="утримуй і тягни" />
            <Card>
              {data.queue.length ? (
                <NestedReorderableList data={data.queue} keyExtractor={(x) => String(x.id)} onReorder={onReorder}
                  renderItem={({ item, index }) => <QueueRow task={item} last={index === data.queue.length - 1} onToggle={toggle} onStart={() => setStatus(item, 'doing')} onChange={reload} />} />
              ) : <Empty text="Черга порожня. Додай задачу вище." />}
            </Card>
          </>
        ) : view === 'later' ? (
          <Card style={{ marginTop: 12 }}>
            {data.later.length ? data.later.map((x, i) => <TaskRow key={x.id} task={x} onToggle={toggle} onChange={reload} last={i === data.later.length - 1} />) : <Empty text="На потім нічого." />}
          </Card>
        ) : (
          doneGroups.length ? doneGroups.map((g) => (
            <View key={g.day}>
              <Section title={g.day} right={`${g.items.length}`} />
              <Card>{g.items.map((x, i) => <TaskRow key={x.id} task={x} onToggle={toggle} onChange={reload} last={i === g.items.length - 1} />)}</Card>
            </View>
          )) : <Card style={{ marginTop: 12 }}><Empty text="За тиждень ще нічого не закрито." /></Card>
        )}
      </ScrollViewContainer>
    </KeyboardAvoidingView>
  );
}

// Рядок черги: ⠿ (утримуй — перетягнути), кружечок — зроблено, текст — картка, ▶ — почати.
function QueueRow({ task, last, onToggle, onStart, onChange }: { task: Task; last: boolean; onToggle: (t: Task) => Promise<void>; onStart: () => void; onChange: () => void }) {
  const t = useTheme();
  const drag = useReorderableDrag();
  const due = dueLabel(task.due, task.time);
  const done = task.status === 'done';
  return (
    <Pressable onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); drag(); }} delayLongPress={250} onPress={() => openTask(task.id, onChange)}
      style={[s.q, { backgroundColor: t.card }, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
      <Pressable hitSlop={12} onPress={() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); onToggle(task); }}>
        <SymbolView name={done ? 'checkmark.circle.fill' : 'circle'} size={24} tintColor={done ? t.ok : task.priority === 'high' ? t.bad : t.dim} />
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[{ fontSize: 16, lineHeight: 21, color: done ? t.dim : t.text }, done && { textDecorationLine: 'line-through' }]}>{task.title}</Text>
        <View style={s.meta}>
          {due ? <Pill text={due.text} color={due.late && !done ? t.bad : undefined} /> : <Pill text="без дати" />}
          {task.client ? <Pill text={task.client} /> : null}
          {task.items ? <Pill text={`☑ ${task.items}`} /> : null}
        </View>
      </View>
      {!done ? (
        <Pressable hitSlop={10} onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onStart(); }} style={[s.play, { backgroundColor: t.accentSoft }]}>
          <SymbolView name="play.fill" size={13} tintColor={t.accent} />
        </Pressable>
      ) : null}
      <SymbolView name="line.3.horizontal" size={16} tintColor={t.dim} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 110 },
  h1: { fontSize: 34, fontWeight: '800', letterSpacing: -0.8 },
  input: { fontSize: 17, paddingVertical: 6 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  add: { marginLeft: 'auto', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  seg: { flexDirection: 'row', borderRadius: 10, padding: 3, marginTop: 16 },
  segI: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 8 },
  doingBar: { flexDirection: 'row', paddingHorizontal: 50, paddingBottom: 12, marginTop: -4 },
  mini: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  q: { flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 12, alignItems: 'center' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  play: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
