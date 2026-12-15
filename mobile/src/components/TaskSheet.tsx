// Картка задачі (нативний аркуш iOS). Зверху — головне і дії одним тапом: Готово, Почати/Пауза, перенести, важливо, чекаю.
// Нижче — кроки, опис, посилання (довгі подробиці живуть тут, а не в списках). Будь-яка зміна → усі екрани оновлюють лічильники.
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card, Chip, Row, Sep, TaskMeta, type Task } from '@/components/ui';
import { api } from '@/lib/api';
import { tasksChanged } from '@/lib/events';
import { closeTask, useTaskSheet } from '@/lib/taskSheet';
import { kyivDay, mins, nextMonday } from '@/lib/taskOps';
import { R, SP, TYPE, useTheme } from '@/lib/theme';

type Detail = Task & { details: string; client_id: number | null; steps: { id: number; text: string; done: boolean }[]; links: { id: number; title: string; url: string }[] };

export default function TaskSheet() {
  const t = useTheme();
  const { id, onChange } = useTaskSheet();
  const [task, setTask] = useState<Detail | null>(null);
  const [step, setStep] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTask(null); setStep('');
    if (id) api<{ task: Detail }>(`/api/mobile/tasks?id=${id}`).then((r) => { setTask(r.task); setTitle(r.task.title); }).catch((e) => { Alert.alert('Не вийшло', String(e.message)); closeTask(); });
  }, [id]);

  const patch = async (body: Record<string, unknown>) => {
    if (!task) return;
    setBusy(true);
    try { const r = await api<{ task: Detail }>('/api/mobile/tasks', { method: 'PATCH', body: { id: task.id, ...body } }); setTask(r.task); tasksChanged(); onChange?.(); }
    catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
    finally { setBusy(false); }
  };
  const done = task?.status === 'done', doing = task?.status === 'doing';
  const dates = [{ l: 'Сьогодні', d: kyivDay(0) }, { l: 'Завтра', d: kyivDay(1) }, { l: 'Понеділок', d: nextMonday() }, { l: '+7 днів', d: kyivDay(7) }, { l: 'Без терміну', d: null }];

  return (
    <Modal visible={!!id} animationType="slide" presentationStyle="pageSheet" onRequestClose={closeTask}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={s.bar}>
          <Text style={[TYPE.sub, { color: t.dim }]}>Задача</Text>
          {busy ? <ActivityIndicator style={{ marginLeft: SP.s }} /> : null}
          <Pressable onPress={closeTask} hitSlop={12} style={{ marginLeft: 'auto', minHeight: 44, justifyContent: 'center' }}><Text style={[TYPE.headline, { color: t.accent }]}>Готово</Text></Pressable>
        </View>
        {!task ? <ActivityIndicator style={{ marginTop: 60 }} /> : (
          <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
            <TextInput value={title} onChangeText={setTitle} multiline onEndEditing={() => { if (title.trim() && title.trim() !== task.title) patch({ title: title.trim() }); }}
              style={[TYPE.title, { color: done ? t.dim : t.text, padding: 0 }, done && { textDecorationLine: 'line-through' }]} selectionColor={t.accent} />
            <View style={{ marginTop: SP.s }}><TaskMeta task={task} /></View>

            {/* Дії одним тапом */}
            <View style={s.acts}>
              <Act icon={done ? 'arrow.uturn.backward' : 'checkmark'} text={done ? 'Повернути' : 'Готово'} color={done ? undefined : t.ok}
                onPress={() => { Haptics.notificationAsync(done ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success); patch({ status: done ? 'todo' : 'done' }); }} />
              {!done ? <Act icon={doing ? 'pause.fill' : 'play.fill'} text={doing ? 'Пауза' : 'Почати'} color={t.accent} onPress={() => patch({ status: doing ? 'todo' : 'doing' })} /> : null}
              {!done ? <Act icon="flag.fill" text={task.priority === 'high' ? 'Важливо ✓' : 'Важливо'} color={task.priority === 'high' ? t.bad : undefined} onPress={() => patch({ priority: task.priority === 'high' ? 'normal' : 'high' })} /> : null}
              {!done ? <Act icon="hourglass" text={task.waiting ? 'Чекаю ✓' : 'Чекаю'} color={task.waiting ? t.warn : undefined} onPress={() => patch({ waiting: !task.waiting })} /> : null}
            </View>
            {task.spent ? <Text style={[TYPE.foot, { color: t.dim, marginTop: SP.s }]}>Витрачено: {mins(task.spent)}{doing ? ' (таймер іде)' : ''}</Text> : null}

            {!done ? (
              <>
                <Text style={[s.label, { color: t.dim }]}>ТЕРМІН</Text>
                <View style={s.wrap}>{dates.map((x) => <Chip key={x.l} text={x.l} on={task.due === x.d} onPress={() => patch({ due_date: x.d })} />)}</View>
              </>
            ) : null}

            <Text style={[s.label, { color: t.dim }]}>ПРОЄКТ</Text>
            <Card>
              <Row first icon="square.stack.fill" iconColor="#8E8E93" title={task.client ?? 'Особисте'} onPress={task.client_id ? () => { closeTask(); router.navigate(`/clients/${task.client_id}`); } : undefined} />
            </Card>

            <Text style={[s.label, { color: t.dim }]}>КРОКИ {task.steps.length ? `${task.steps.filter((x) => x.done).length}/${task.steps.length}` : ''}</Text>
            <Card>
              {task.steps.map((x, i) => (
                <View key={x.id}>
                  {i > 0 ? <Sep inset={SP.l + 22 + SP.m} /> : null}
                  <Pressable onPress={() => { Haptics.selectionAsync(); patch({ item: { id: x.id, done: !x.done } }); }} style={s.step}>
                    <SymbolView name={x.done ? 'checkmark.circle.fill' : 'circle'} size={22} tintColor={x.done ? t.ok : t.dim} />
                    <Text style={[TYPE.callout, { flex: 1, color: x.done ? t.dim : t.text }, x.done && { textDecorationLine: 'line-through' }]}>{x.text}</Text>
                  </Pressable>
                </View>
              ))}
              {task.steps.length ? <Sep inset={SP.l + 22 + SP.m} /> : null}
              <View style={s.step}>
                <SymbolView name="plus" size={18} tintColor={t.dim} />
                <TextInput value={step} onChangeText={setStep} placeholder="Додати крок" placeholderTextColor={t.dim} returnKeyType="done" submitBehavior="submit"
                  onSubmitEditing={() => { if (step.trim()) { patch({ item: { text: step } }); setStep(''); } }} style={[TYPE.callout, { flex: 1, color: t.text }]} />
              </View>
            </Card>

            {task.details ? (
              <>
                <Text style={[s.label, { color: t.dim }]}>ОПИС</Text>
                <Card style={{ padding: SP.l }}><Text selectable style={[TYPE.sub, { color: t.text, lineHeight: 21 }]}>{task.details}</Text></Card>
              </>
            ) : null}

            {task.links.length ? (
              <>
                <Text style={[s.label, { color: t.dim }]}>ПОСИЛАННЯ</Text>
                <Card>{task.links.map((l, i) => <Row key={l.id} first={i === 0} icon="link" iconColor="#0A84FF" title={l.title} onPress={() => Linking.openURL(l.url)} />)}</Card>
              </>
            ) : null}

            <Card style={{ marginTop: SP.xl }}>
              <Row first icon="sparkles" title="Спитати Джері про цю задачу" onPress={() => { closeTask(); router.navigate({ pathname: '/jerry', params: { task: String(task.id), title: task.title, client: task.client_id ? String(task.client_id) : '' } }); }} />
            </Card>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

function Act({ icon, text, onPress, color }: { icon: SFSymbol; text: string; onPress: () => void; color?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.act, { backgroundColor: t.card }, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <SymbolView name={icon} size={18} weight="semibold" tintColor={color ?? t.text} />
      <Text style={[TYPE.cap, { color: color ?? t.text, fontWeight: '600' }]} numberOfLines={1}>{text}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SP.screen + 2, paddingTop: SP.s },
  page: { padding: SP.screen + 2, paddingBottom: 60 },
  acts: { flexDirection: 'row', gap: SP.s, marginTop: SP.l },
  act: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 60, borderRadius: R.card, borderCurve: 'continuous' },
  label: { ...TYPE.section, marginTop: SP.xl, marginBottom: SP.s, paddingHorizontal: SP.l },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SP.s },
  step: { flexDirection: 'row', gap: SP.m, alignItems: 'center', paddingHorizontal: SP.l, minHeight: 48 },
});
