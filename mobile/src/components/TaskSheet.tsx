// Картка задачі знизу (нативний аркуш iOS): назва, клієнт, коли, кроки, опис, посилання; «Зроблено», перенести, спитати Джері.
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card, Pill, dueLabel, type Task } from '@/components/ui';
import { api } from '@/lib/api';
import { closeTask, useTaskSheet } from '@/lib/taskSheet';
import { useTheme } from '@/lib/theme';

type Detail = Task & { details: string; client_id: number | null; steps: { id: number; text: string; done: boolean }[]; links: { id: number; title: string; url: string }[] };
const kyivDay = (plus: number) => new Date(Date.now() + 2 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10);
const nextMonday = () => { const d = new Date(Date.now() + 2 * 3600_000); const add = ((8 - d.getUTCDay()) % 7) || 7; return kyivDay(add); };

export default function TaskSheet() {
  const t = useTheme();
  const { id, onChange } = useTaskSheet();
  const [task, setTask] = useState<Detail | null>(null);
  const [step, setStep] = useState('');
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    setTask(null); setChanged(false); setStep('');
    if (id) api<{ task: Detail }>(`/api/mobile/tasks?id=${id}`).then((r) => setTask(r.task)).catch((e) => { Alert.alert('Не вийшло', String(e.message)); closeTask(); });
  }, [id]);

  const patch = async (body: Record<string, unknown>) => {
    if (!task) return;
    setBusy(true);
    try { const r = await api<{ task: Detail }>('/api/mobile/tasks', { method: 'PATCH', body: { id: task.id, ...body } }); setTask(r.task); setChanged(true); }
    catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
    finally { setBusy(false); }
  };
  const close = () => { if (changed) onChange?.(); closeTask(); };
  const done = task?.status === 'done';
  const due = task ? dueLabel(task.due, task.time) : null;

  return (
    <Modal visible={!!id} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={s.bar}>
          <Text style={{ color: t.dim, fontSize: 15 }}>Задача</Text>
          {busy ? <ActivityIndicator style={{ marginLeft: 8 }} /> : null}
          <Pressable onPress={close} hitSlop={12} style={{ marginLeft: 'auto' }}><Text style={{ color: t.text, fontSize: 17, fontWeight: '600' }}>Готово</Text></Pressable>
        </View>
        {!task ? <ActivityIndicator style={{ marginTop: 60 }} /> : (
          <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
            <Text style={[s.title, { color: t.text }, done && { textDecorationLine: 'line-through', color: t.dim }]}>{task.title}</Text>
            <View style={s.meta}>
              {due ? <Pill text={due.text} color={due.late && !done ? t.bad : undefined} /> : <Pill text="без дати" />}
              {task.client ? (
                <Pressable onPress={() => { close(); router.navigate(`/clients/${task.client_id}`); }}><Pill text={`${task.client} ›`} color={t.text} /></Pressable>
              ) : null}
              {task.priority === 'high' ? <Pill text="важливо" color={t.bad} /> : null}
            </View>

            <Pressable
              onPress={() => { Haptics.notificationAsync(done ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success); patch({ status: done ? 'todo' : 'done' }); }}
              style={[s.big, { backgroundColor: done ? t.chip : t.accent }]}>
              <Text style={{ color: done ? t.text : t.onAccent, fontSize: 17, fontWeight: '600' }}>{done ? 'Повернути в роботу' : '✓ Зроблено'}</Text>
            </Pressable>
            {!done ? (
              <Pressable onPress={() => { Haptics.selectionAsync(); patch({ status: task.status === 'doing' ? 'todo' : 'doing' }); }} style={[s.big, { backgroundColor: t.chip, marginTop: 10 }]}>
                <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>{task.status === 'doing' ? '⏸ Відкласти в чергу' : '▶ Почав працювати'}</Text>
              </Pressable>
            ) : null}

            {!done ? (
              <>
                <Text style={[s.label, { color: t.dim }]}>Перенести</Text>
                <View style={s.meta}>
                  {[{ l: 'Сьогодні', d: kyivDay(0) }, { l: 'Завтра', d: kyivDay(1) }, { l: 'Пн', d: nextMonday() }, { l: '+7 дн.', d: kyivDay(7) }, { l: 'Без дати', d: null }].map((x) => (
                    <Pressable key={x.l} onPress={() => { Haptics.selectionAsync(); patch({ due_date: x.d }); }}
                      style={[s.chip, { backgroundColor: task.due === x.d ? t.ink : t.chip }]}>
                      <Text style={{ color: task.due === x.d ? t.onInk : t.text, fontSize: 15, fontWeight: task.due === x.d ? '600' : '400' }}>{x.l}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}

            <Text style={[s.label, { color: t.dim }]}>Кроки {task.steps.length ? `${task.steps.filter((x) => x.done).length}/${task.steps.length}` : ''}</Text>
            <Card>
              {task.steps.map((x, i) => (
                <Pressable key={x.id} onPress={() => { Haptics.selectionAsync(); patch({ item: { id: x.id, done: !x.done } }); }}
                  style={[s.step, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                  <SymbolView name={x.done ? 'checkmark.circle.fill' : 'circle'} size={22} tintColor={x.done ? t.ok : t.dim} />
                  <Text style={[{ flex: 1, fontSize: 16, color: x.done ? t.dim : t.text }, x.done && { textDecorationLine: 'line-through' }]}>{x.text}</Text>
                </Pressable>
              ))}
              <View style={[s.step, task.steps.length > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                <SymbolView name="plus" size={18} tintColor={t.dim} />
                <TextInput value={step} onChangeText={setStep} placeholder="Додати крок" placeholderTextColor={t.dim} returnKeyType="done"
                  onSubmitEditing={() => { if (step.trim()) { patch({ item: { text: step } }); setStep(''); } }} style={{ flex: 1, fontSize: 16, color: t.text }} />
              </View>
            </Card>

            {task.details ? (
              <>
                <Text style={[s.label, { color: t.dim }]}>Опис</Text>
                <Card style={{ padding: 14 }}><Text selectable style={{ color: t.text, fontSize: 15, lineHeight: 21 }}>{task.details}</Text></Card>
              </>
            ) : null}

            {task.links.length ? (
              <>
                <Text style={[s.label, { color: t.dim }]}>Посилання</Text>
                <Card>
                  {task.links.map((l, i) => (
                    <Pressable key={l.id} onPress={() => Linking.openURL(l.url)} style={[s.step, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                      <SymbolView name="link" size={18} tintColor={t.dim} />
                      <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: t.text }}>{l.title}</Text>
                    </Pressable>
                  ))}
                </Card>
              </>
            ) : null}

            <Pressable onPress={() => { close(); router.navigate({ pathname: '/jerry', params: { task: String(task.id), title: task.title, client: task.client_id ? String(task.client_id) : '' } }); }}
              style={[s.big, { backgroundColor: t.chip, marginTop: 24 }]}>
              <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>Спитати Джері про цю задачу</Text>
            </Pressable>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 16, paddingBottom: 8 },
  page: { padding: 18, paddingBottom: 60 },
  title: { fontSize: 24, fontWeight: '700', lineHeight: 30 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  big: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 18 },
  label: { fontSize: 13, marginTop: 22, marginBottom: 6, paddingHorizontal: 4, textTransform: 'uppercase' },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  step: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 },
});
