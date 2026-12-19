// «Закрити день» — вечірній огляд за хвилину (19.12, Саша). Відкривається з пушу о 19:00 і кнопкою на Головній.
// Зверху вниз: смуга дня (зроблено / лишилось, години) · що лишилось (свайп вправо — готово, вліво — завтра, або «Все на завтра»)
// · план на завтра (що вже стоїть + швидко додати) · кнопка «Закрити день». Дані: /api/mobile/review.
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Card, ErrorBar, Group, Loading, Row, TaskRow, type Task } from '@/components/ui';
import { api, useData } from '@/lib/api';
import { reviewSheet, tasksChanged, useOnTasksChanged, useReviewSheet } from '@/lib/events';
import { mins } from '@/lib/taskOps';
import { openTask } from '@/lib/taskSheet';
import { INK, R, SP, TYPE, useTheme } from '@/lib/theme';

// Картка задачі — окремий аркуш з кореня: два аркуші один на одному iOS не покаже, тому спершу закриваємо огляд.
const openFromReview = (id: number) => { reviewSheet.close(); setTimeout(() => openTask(id), 450); };

type Review = { today: string; tomorrow: string; closed: boolean; done: Task[]; minutes: number; left: Task[]; tomorrowTasks: Task[] };

export default function DayReview() {
  const { open } = useReviewSheet();
  const t = useTheme();
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={reviewSheet.close}>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.bg }}>{open ? <Body /> : null}</GestureHandlerRootView>
    </Modal>
  );
}

const plural = (n: number, one: string, few: string, many: string) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);

function Body() {
  const t = useTheme();
  const { data: d, setData, error, reload } = useData<Review>('/api/mobile/review');
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));
  const [busy, setBusy] = useState<'move' | 'close' | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [add, setAdd] = useState('');

  const post = async (body: Record<string, unknown>, kind: 'move' | 'close') => {
    setBusy(kind);
    try { const r = await api<Review & { moved: number }>('/api/mobile/review', { method: 'POST', body }); setData(r); tasksChanged(); return r; }
    catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); return null; }
    finally { setBusy(null); }
  };
  const moveAll = async () => { const r = await post({ move: true }, 'move'); if (r) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); };
  const close = async () => {
    const r = await post({ close: true }, 'close');
    if (r) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); reviewSheet.close(); }
  };
  const addTomorrow = async () => {
    const title = add.trim();
    if (!title || !d) return;
    setAdd('');
    try { await api('/api/mobile/tasks', { method: 'POST', body: { title, due_date: d.tomorrow } }); Haptics.selectionAsync(); tasksChanged(); }
    catch (e) { setAdd(title); Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
  };

  const doneN = d?.done.length ?? 0, leftN = d?.left.length ?? 0;
  const share = doneN + leftN ? doneN / (doneN + leftN) : 0;
  const movable = d ? d.left.filter((x) => x.status !== 'doing').length : 0;

  return (
    <>
      <View style={s.bar}>
        <Pressable onPress={reviewSheet.close} hitSlop={12}><Text style={[TYPE.body, { color: t.dim }]}>Пізніше</Text></Pressable>
        <Text style={[TYPE.headline, { color: t.text }]}>Закрити день</Text>
        <View style={{ width: 60 }} />
      </View>
      <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <ErrorBar error={error} hasData={!!d} onRetry={() => reload(true)} />
        {!d ? (error ? null : <Loading />) : (
          <>
            {/* Смуга дня */}
            <Card style={{ padding: SP.l, gap: SP.m }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <Text style={[TYPE.title, { color: INK.text }]}>{doneN} {plural(doneN, 'задача', 'задачі', 'задач')} зроблено</Text>
                {d.minutes ? <Text style={[TYPE.sub, { color: INK.text2 }]}>{mins(d.minutes)}</Text> : null}
              </View>
              <View style={[s.track, { backgroundColor: INK.fill }]}><View style={[s.fill, { width: `${Math.round(share * 100)}%`, backgroundColor: INK.ok }]} /></View>
              <Text style={[TYPE.foot, { color: INK.text2 }]}>
                {leftN ? `Лишилось ${leftN}. Закрий, перенеси на завтра — і день чистий.` : doneN ? 'Усе на сьогодні закрито. Сильний день.' : 'На сьогодні нічого не було заплановано.'}
              </Text>
              {d.done.length ? (
                <Text onPress={() => setShowDone((v) => !v)} suppressHighlighting style={[TYPE.sub, { color: INK.text, fontWeight: '600' }]}>{showDone ? 'Сховати зроблене' : 'Показати зроблене'}</Text>
              ) : null}
            </Card>
            {showDone ? (
              <Group>
                {d.done.map((x, i) => <Row key={x.id} first={i === 0} icon="checkmark" iconColor={INK.ok} title={x.title} sub={x.client ?? undefined} chevron={false} />)}
              </Group>
            ) : null}

            {/* Лишилось */}
            <Group title="Лишилось" count={leftN || undefined} action={movable ? (busy === 'move' ? '…' : `Все на завтра`) : undefined} onAction={busy ? undefined : moveAll}>
              {leftN ? d.left.map((x, i) => <TaskRow key={x.id} task={x} first={i === 0} onOpen={() => openFromReview(x.id)} />) : null}
            </Group>
            {leftN ? <Text style={[TYPE.foot, s.hint, { color: t.dim }]}>Свайп вправо — готово, вліво — на завтра.</Text> : null}

            {/* Завтра */}
            <Group title="Завтра" count={d.tomorrowTasks.length || undefined}>
              {d.tomorrowTasks.map((x, i) => <TaskRow key={x.id} task={x} first={i === 0} onOpen={() => openFromReview(x.id)} />)}
              <View style={[s.add, d.tomorrowTasks.length ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: INK.line } : null]}>
                <SymbolView name="plus.circle.fill" size={22} tintColor={INK.text} />
                <TextInput value={add} onChangeText={setAdd} placeholder="Додати на завтра" placeholderTextColor={INK.dim} returnKeyType="done"
                  submitBehavior="submit" onSubmitEditing={addTomorrow} selectionColor={INK.text} style={[TYPE.body, { flex: 1, color: INK.text, paddingVertical: 14 }]} />
              </View>
            </Group>

            <Pressable onPress={close} disabled={!!busy} style={({ pressed }) => [s.closeBtn, { backgroundColor: t.accent }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
              {busy === 'close' ? <ActivityIndicator color={t.onAccent} /> : (
                <>
                  <SymbolView name="moon.fill" size={16} tintColor={t.onAccent} />
                  <Text style={[TYPE.headline, { color: t.onAccent }]}>{d.closed ? 'День уже закрито' : 'Закрити день'}</Text>
                </>
              )}
            </Pressable>
            {leftN && movable ? <Text style={[TYPE.foot, s.hint, { color: t.dim, textAlign: 'center' }]}>Незакрите лишиться на сьогодні, якщо не перенесеш.</Text> : null}
          </>
        )}
      </ScrollView>
    </>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 18, paddingBottom: 6 },
  page: { paddingHorizontal: SP.screen, paddingTop: SP.m, paddingBottom: SP.xxl * 2 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  hint: { marginTop: SP.s, paddingHorizontal: SP.xs },
  add: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.l },
  closeBtn: { marginTop: SP.xl, minHeight: 52, borderRadius: R.card, flexDirection: 'row', gap: SP.s, alignItems: 'center', justifyContent: 'center' },
});
