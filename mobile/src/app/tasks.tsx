// «Задачі» — уся робота, просто: швидке додавання, пошук, фільтри (проєкт, статус, пріоритет, дата),
// групи (у роботі · сьогодні · заплановані · без терміну · очікування · виконані), ручний порядок черги.
// Рядок: кружечок — готово; тап — картка; довгий тап — усі дії; свайп вправо — готово, вліво — завтра / дата.
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useCallback, useMemo, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { NestedReorderableList, ScrollViewContainer, reorderItems, useReorderableDrag, type ReorderableListReorderEvent } from 'react-native-reorderable-list';
import { Card, Chip, ChipRow, Empty, ErrorBar, Group, Header, IconBtn, Loading, Search, Sep, TaskMeta, TaskRow, type Task } from '@/components/ui';
import { api, useData } from '@/lib/api';
import { addTaskSheet, tasksChanged, useOnTasksChanged } from '@/lib/events';
import { kindOf } from '@/lib/kinds';
import { openTask } from '@/lib/taskSheet';
import { kyivDay } from '@/lib/taskOps';
import { SP, TYPE, useTheme } from '@/lib/theme';

type G = 'doing' | 'today' | 'planned' | 'nodate' | 'waiting' | 'done';
type Work = { queue: Task[]; done: (Task & { doneAt: string | null })[]; doneToday: number; groups: Record<Exclude<G, 'done'>, Task[]> };
const GROUPS: { k: G; l: string }[] = [
  { k: 'doing', l: 'У роботі' }, { k: 'today', l: 'Сьогодні' }, { k: 'planned', l: 'Заплановані' },
  { k: 'nodate', l: 'Без терміну' }, { k: 'waiting', l: 'Очікування' }, { k: 'done', l: 'Виконані' },
];
type DateF = 'all' | 'overdue' | 'today' | 'week' | 'none';
const DATES: { k: DateF; l: string }[] = [{ k: 'all', l: 'Будь-коли' }, { k: 'overdue', l: 'Прострочені' }, { k: 'today', l: 'Сьогодні' }, { k: 'week', l: 'До 7 днів' }, { k: 'none', l: 'Без терміну' }];

export default function TasksScreen() {
  const t = useTheme();
  const { data, setData, error, refreshing, reload } = useData<Work>('/api/mobile/work');
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));
  const [q, setQ] = useState('');
  const [quick, setQuick] = useState('');
  const [proj, setProj] = useState<{ id: number | null; name: string } | null>(null);
  const [only, setOnly] = useState<G | null>(null);
  const [high, setHigh] = useState(false);
  const [date, setDate] = useState<DateF>('all');
  const [order, setOrder] = useState(false);
  const [showDone, setShowDone] = useState(false);

  const all = useMemo(() => (data ? [...Object.values(data.groups).flat(), ...data.done] : []), [data]);
  const projects = useMemo(() => {
    const m = new Map<string, { id: number | null; name: string; kind?: string }>();
    all.forEach((x) => m.set(String(x.client_id ?? 0), { id: x.client_id ?? null, name: x.client ?? 'Особисте', kind: x.kind }));
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [all]);

  const today = kyivDay(0), week = kyivDay(7);
  const match = (x: Task) => {
    if (q.trim() && !`${x.title} ${x.client ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
    if (proj && (x.client_id ?? null) !== proj.id) return false;
    if (high && x.priority !== 'high') return false;
    if (date === 'overdue' && !(x.due && x.due < today)) return false;
    if (date === 'today' && x.due !== today) return false;
    if (date === 'week' && !(x.due && x.due <= week)) return false;
    if (date === 'none' && x.due) return false;
    return true;
  };
  const list = (g: G) => (!data ? [] : (g === 'done' ? data.done : data.groups[g]).filter(match));
  const filtered = !!(q.trim() || proj || only || high || date !== 'all');
  const openCount = data ? Object.values(data.groups).flat().length : 0;

  const quickAdd = async () => {
    const title = quick.trim();
    if (!title) return;
    setQuick('');
    try {
      await api('/api/mobile/tasks', { method: 'POST', body: { title, due_date: today, client_id: proj?.id ?? null } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      tasksChanged();
    } catch (e) { setQuick(title); Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
  };
  const sheet = <T,>(title: string, opts: { l: string; v: T }[], pick: (v: T) => void) =>
    ActionSheetIOS.showActionSheetWithOptions({ title, options: [...opts.map((o) => o.l), 'Скасувати'], cancelButtonIndex: opts.length }, (i) => { if (i < opts.length) pick(opts[i].v); });

  // Ручний порядок: черга (усе відкрите з датою до кінця тижня або вже впорядковане) — тягни за ⠿.
  const onReorder = ({ from, to }: ReorderableListReorderEvent) => {
    if (!data || from === to) return;
    const queue = reorderItems(data.queue, from, to);
    setData({ ...data, queue });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    api('/api/mobile/work', { method: 'POST', body: { order: queue.map((x) => x.id) } }).then(() => tasksChanged()).catch((e) => Alert.alert('Порядок не збережено', String(e.message)));
  };

  return (
    <ScrollViewContainer style={{ flex: 1, backgroundColor: t.bg }} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} />}>
      <Header title="Задачі" sub={data ? `відкрито ${openCount} · сьогодні закрив ${data.doneToday}` : ''}>
        <IconBtn icon="arrow.up.arrow.down" label="Порядок черги" tint={order ? t.accent : undefined} onPress={() => setOrder((v) => !v)} />
        <IconBtn icon="plus" label="Нова задача" filled onPress={() => addTaskSheet.open(proj?.id ?? null)} />
      </Header>
      <ErrorBar error={error} hasData={!!data} onRetry={() => reload(true)} />

      {order ? (
        <>
          <Text style={[TYPE.foot, { color: t.dim, marginTop: SP.m, paddingHorizontal: SP.xs }]}>Утримуй ⠿ і тягни. Зверху — те, що робиш першим. Цей порядок бачить «Сьогодні».</Text>
          <Card style={{ marginTop: SP.m }}>
            {data?.queue.length ? (
              <NestedReorderableList data={data.queue} keyExtractor={(x) => String(x.id)} onReorder={onReorder}
                renderItem={({ item, index }) => <DragRow task={item} first={index === 0} />} />
            ) : <Empty text="Черга порожня." />}
          </Card>
          <Pressable onPress={() => setOrder(false)} style={[s.doneBtn, { backgroundColor: t.fill }]}><Text style={[TYPE.headline, { color: t.text }]}>Готово</Text></Pressable>
        </>
      ) : (
        <>
          <View style={[s.quick, { backgroundColor: t.field }]}>
            <SymbolView name="plus.circle.fill" size={22} tintColor={t.text} />
            <TextInput value={quick} onChangeText={setQuick} placeholder={proj ? `Додати в «${proj.name}» на сьогодні` : 'Швидко додати на сьогодні'} placeholderTextColor={t.dim}
              returnKeyType="done" submitBehavior="blurAndSubmit" onSubmitEditing={quickAdd} selectionColor={t.accent} style={[TYPE.body, { flex: 1, color: t.text, paddingVertical: 12 }]} />
          </View>
          <Search value={q} onChange={setQ} placeholder="Пошук задач" />
          <ChipRow>
            <Chip text={proj ? proj.name : 'Проєкт'} on={!!proj} chevron dot={proj ? kindOf(projects.find((p) => p.id === proj.id)?.kind).color : undefined}
              onPress={() => sheet('Проєкт', [{ l: 'Усі проєкти', v: null }, ...projects.map((p) => ({ l: p.name, v: p }))], (v) => setProj(v ? { id: v.id, name: v.name } : null))} />
            <Chip text={only ? GROUPS.find((g) => g.k === only)!.l : 'Статус'} on={!!only} chevron
              onPress={() => sheet('Статус', [{ l: 'Усі', v: null as G | null }, ...GROUPS.map((g) => ({ l: g.l, v: g.k as G | null }))], setOnly)} />
            <Chip text={date === 'all' ? 'Дата' : DATES.find((x) => x.k === date)!.l} on={date !== 'all'} chevron onPress={() => sheet('Дата', DATES.map((x) => ({ l: x.l, v: x.k })), setDate)} />
            <Chip text="Важливі" on={high} onPress={() => setHigh((v) => !v)} />
            {filtered ? <Chip text="Скинути" onPress={() => { setQ(''); setProj(null); setOnly(null); setHigh(false); setDate('all'); }} /> : null}
          </ChipRow>

          {!data ? (error ? null : <Loading />) : (
            <>
              {GROUPS.filter((g) => !only || g.k === only).map((g) => {
                const rows = list(g.k);
                if (!rows.length) return null;
                const isDone = g.k === 'done';
                const open = !isDone || showDone || only === 'done';
                return (
                  <Group key={g.k} title={g.l} count={rows.length} tint={g.k === 'doing' ? t.ok : undefined}
                    action={isDone && only !== 'done' ? (showDone ? 'Сховати' : 'Показати') : undefined} onAction={() => setShowDone((v) => !v)}>
                    {open ? rows.slice(0, isDone ? 40 : 200).map((x, i) => <TaskRow key={x.id} task={x} index={i} first={i === 0} hideProject={!!proj} />)
                      : <Empty text={`За 7 днів: ${rows.length}`} />}
                  </Group>
                );
              })}
              {GROUPS.every((g) => !list(g.k).length) ? (
                <Card style={{ marginTop: SP.xl }}><Empty icon="tray" text={filtered ? 'Нічого не знайдено. Зміни фільтри.' : 'Задач нема. Додай першу полем вище.'} /></Card>
              ) : null}
            </>
          )}
        </>
      )}
    </ScrollViewContainer>
  );
}

function DragRow({ task, first }: { task: Task; first: boolean }) {
  const t = useTheme();
  const drag = useReorderableDrag();
  return (
    <View style={{ backgroundColor: t.card }}>
      {!first ? <Sep /> : null}
      <Pressable onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); drag(); }} onPressIn={undefined} delayLongPress={150} onPress={() => openTask(task.id)} style={s.drag}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[TYPE.body, { color: t.text }]} numberOfLines={2}>{task.title}</Text>
          <TaskMeta task={task} />
        </View>
        <Pressable onPressIn={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); drag(); }} hitSlop={10} style={s.handle} accessibilityLabel="Перетягнути">
          <SymbolView name="line.3.horizontal" size={18} tintColor={t.dim} />
        </Pressable>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: SP.screen, paddingTop: SP.s, paddingBottom: SP.xxl * 2 },
  quick: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.l, borderRadius: 12, marginTop: SP.l },
  drag: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingLeft: SP.l, paddingRight: SP.s, paddingVertical: SP.m, minHeight: 56 },
  handle: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  doneBtn: { marginTop: SP.l, borderRadius: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
