// «План» (19.12, Саша: «стратегія на місяць, планувати місяцями вперед над різними проєктами»).
// Зверху Тиждень · Місяць · Квартал і ‹ період ›; нижче проєкти, у кожного цілі на період, у цілі — її задачі і прогрес.
// Задачі без цілі, що припадають на період, — рядок «Без цілі». Швидке додавання на сьогодні лишилось; фільтри — одна кнопка.
// Ціль: тап — розгорнути, кружечок — досягнута, довгий тап — задача / перейменувати / перенести / видалити.
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { NestedReorderableList, ScrollViewContainer, reorderItems, useReorderableDrag, type ReorderableListReorderEvent } from 'react-native-reorderable-list';
import { Card, Empty, ErrorBar, Header, IconBtn, Loading, Segmented, Sep, TaskMeta, TaskRow, type Task } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { api, useData } from '@/lib/api';
import { addTaskSheet, tasksChanged, useOnTasksChanged } from '@/lib/events';
import { openTask } from '@/lib/taskSheet';
import { kyivDay } from '@/lib/taskOps';
import { SP, TYPE, useTheme } from '@/lib/theme';

type Period = 'week' | 'month' | 'quarter';
type Goal = { id: number; title: string; done: boolean; period: Period; start: string; when: string | null; total: number; closed: number; tasks: Task[] };
type Project = { id: number | null; name: string; kind: string; logo: string | null; goals: Goal[]; loose: Task[] };
type Plan = {
  period: Period; start: string; end: string; today: string; current: boolean; label: string; prev: string; next: string;
  stats: { goals: number; goalsDone: number; open: number }; projects: Project[]; all: { id: number | null; name: string; kind: string }[];
};
const PERIODS: { k: Period; l: string }[] = [{ k: 'week', l: 'Тиждень' }, { k: 'month', l: 'Місяць' }, { k: 'quarter', l: 'Квартал' }];
const NEXT: Record<Period, string> = { week: 'наступний тиждень', month: 'наступний місяць', quarter: 'наступний квартал' };
const ON: Record<Period, string> = { week: 'тиждень', month: 'місяць', quarter: 'квартал' };

const sheet = <T,>(title: string, opts: { l: string; v: T; bad?: boolean }[], pick: (v: T) => void, message?: string) => {
  const bad = opts.findIndex((o) => o.bad);
  ActionSheetIOS.showActionSheetWithOptions({ title, message, options: [...opts.map((o) => o.l), 'Скасувати'], cancelButtonIndex: opts.length, destructiveButtonIndex: bad >= 0 ? bad : undefined },
    (i) => { if (i < opts.length) pick(opts[i].v); });
};
const ask = (title: string, message: string, value: string, done: (text: string) => void) =>
  Alert.prompt(title, message, [{ text: 'Скасувати', style: 'cancel' }, { text: 'Зберегти', onPress: (v?: string) => { if (v?.trim()) done(v.trim()); } }], 'plain-text', value);

/** Будь-яка зміна плану: сервер → перезавантажити всі екрани. */
async function planOp(body: Record<string, unknown>) {
  try { await api('/api/mobile/plan', { method: 'POST', body }); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); tasksChanged(); return true; }
  catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); return false; }
}
const addTaskTo = (g: Goal) => ask('Нова задача', `У ціль «${g.title}»`, '', (title) => planOp({ op: 'task_add', goal_id: g.id, title }));

export default function PlanScreen() {
  const t = useTheme();
  const [period, setPeriod] = useState<Period>('month');
  const [at, setAt] = useState(kyivDay(0));
  const { data, error, refreshing, reload } = useData<Plan>(`/api/mobile/plan?period=${period}&at=${at}`);
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));
  const [quick, setQuick] = useState('');
  const [proj, setProj] = useState<{ id: number | null; name: string } | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [order, setOrder] = useState(false);

  const today = kyivDay(0);
  const projects = (data?.projects ?? []).filter((p) => !proj || p.id === proj.id);
  const filtered = !!proj || showDone;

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

  /** Нова ціль: проєкт (якщо не заданий) → назва. Ціль — на період, який зараз на екрані. */
  const newGoal = (p?: { id: number | null; name: string }) => {
    if (!data) return;
    const go = (x: { id: number | null; name: string }) =>
      ask('Нова ціль', `${x.name} · ${data.label}`, '', (title) => planOp({ op: 'goal_add', client_id: x.id, period: data.period, at: data.start, title }));
    if (p) return go(p);
    const pinned = proj ? [proj] : data.all;
    if (pinned.length === 1) return go(pinned[0]);
    sheet('Ціль для якого проєкту?', pinned.map((x) => ({ l: x.name, v: x })), go);
  };
  const plus = () => sheet('Додати', [{ l: `🎯 Ціль на ${data?.label ?? ON[period]}`, v: 'goal' }, { l: 'Задачу', v: 'task' }], (v) => (v === 'goal' ? newGoal() : addTaskSheet.open(proj?.id ?? null)));
  const filters = () => sheet('Фільтри', [
    { l: proj ? `Проєкт: ${proj.name}` : 'Проєкт: усі', v: 'proj' },
    { l: showDone ? 'Сховати виконані' : 'Показати виконані', v: 'done' },
    { l: 'Порядок черги (для «Головної»)…', v: 'order' },
    ...(filtered ? [{ l: 'Скинути фільтри', v: 'reset' }] : []),
  ], (v) => {
    if (v === 'proj') sheet('Проєкт', [{ l: 'Усі проєкти', v: null }, ...(data?.all ?? []).map((x) => ({ l: x.name, v: x }))], (x) => setProj(x ? { id: x.id, name: x.name } : null));
    if (v === 'done') setShowDone((x) => !x);
    if (v === 'order') setOrder(true);
    if (v === 'reset') { setProj(null); setShowDone(false); }
  });

  if (order) return <OrderMode onClose={() => setOrder(false)} />;

  const sub = data ? `${data.stats.goals ? `цілі ${data.stats.goalsDone}/${data.stats.goals}` : 'цілей ще нема'} · задач ${data.stats.open}` : '';
  return (
    <ScrollViewContainer style={{ flex: 1, backgroundColor: t.bg }} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} />}>
      <Header title="План" sub={sub}>
        <IconBtn icon={filtered ? 'line.3.horizontal.decrease.circle.fill' : 'line.3.horizontal.decrease.circle'} label="Фільтри" onPress={filters} />
        <IconBtn icon="plus" label="Додати" filled onPress={plus} />
      </Header>

      <View style={{ marginTop: SP.m }}><Segmented items={PERIODS} value={period} onChange={(k) => setPeriod(k)} /></View>
      <View style={s.nav}>
        <Pressable hitSlop={8} accessibilityLabel="Попередній період" onPress={() => { Haptics.selectionAsync(); if (data) setAt(data.prev); }} style={s.arrow}>
          <SymbolView name="chevron.left" size={17} weight="semibold" tintColor={t.text} />
        </Pressable>
        <Pressable style={{ flex: 1, alignItems: 'center' }} onPress={() => setAt(today)} disabled={!data || data.current}>
          <Text style={[TYPE.headline, { color: t.text }]}>{data?.label ?? ' '}</Text>
          {data && !data.current ? <Text style={[TYPE.cap, { color: t.dim }]}>до поточного — тап</Text> : null}
        </Pressable>
        <Pressable hitSlop={8} accessibilityLabel="Наступний період" onPress={() => { Haptics.selectionAsync(); if (data) setAt(data.next); }} style={s.arrow}>
          <SymbolView name="chevron.right" size={17} weight="semibold" tintColor={t.text} />
        </Pressable>
      </View>

      <View style={[s.quick, { backgroundColor: t.fill }]}>
        <SymbolView name="plus.circle.fill" size={22} tintColor={t.text} />
        <TextInput value={quick} onChangeText={setQuick} placeholder={proj ? `Додати в «${proj.name}» на сьогодні` : 'Швидко додати на сьогодні'} placeholderTextColor={t.dim}
          returnKeyType="done" submitBehavior="blurAndSubmit" onSubmitEditing={quickAdd} selectionColor={t.text} style={[TYPE.body, { flex: 1, color: t.text, paddingVertical: 12 }]} />
      </View>
      {proj ? <Text onPress={() => setProj(null)} suppressHighlighting style={[TYPE.foot, { color: t.dim, marginTop: SP.s, paddingHorizontal: SP.xs }]}>Лише «{proj.name}» · показати всі</Text> : null}

      <ErrorBar error={error} hasData={!!data} onRetry={() => reload(true)} />
      {!data ? (error ? null : <Loading />) : (
        <>
          {projects.map((p) => <ProjectBlock key={`${data.period}-${p.id}`} p={p} period={data.period} showDone={showDone} onNewGoal={() => newGoal(p)} />)}
          {!projects.length ? (
            <Card style={{ marginTop: SP.xl }}><Empty icon="target" text={`На ${data.label} ще нема ні цілей, ні задач.\nНатисни + → Ціль.`} /></Card>
          ) : null}
          <Pressable onPress={() => newGoal()} style={({ pressed }) => [s.addGoal, { borderColor: t.line }, pressed && { opacity: 0.6 }]}>
            <SymbolView name="target" size={17} tintColor={t.text} />
            <Text style={[TYPE.headline, { color: t.text }]}>Ціль на {data.label}</Text>
          </Pressable>
        </>
      )}
    </ScrollViewContainer>
  );
}

/** Проєкт: лого + назва + «цілі 1/3», картка з цілями, «Без цілі», «+ Ціль». */
function ProjectBlock({ p, period, showDone, onNewGoal }: { p: Project; period: Period; showDone: boolean; onNewGoal: () => void }) {
  const t = useTheme();
  // Нема цілей — задачі видно одразу; є цілі — «Без цілі» згорнуто.
  const [looseOpen, setLooseOpen] = useState(!p.goals.length);
  const loose = p.loose.filter((x) => showDone || x.status !== 'done');
  const looseOpenCount = p.loose.filter((x) => x.status !== 'done').length;
  const done = p.goals.filter((g) => g.done).length;
  return (
    <View style={{ marginTop: SP.xl }}>
      <View style={s.projHead}>
        <Logo name={p.name} kind={p.kind} logo={p.logo} size={24} />
        <Text style={[TYPE.headline, { color: t.text, flex: 1 }]} numberOfLines={1}>{p.name}</Text>
        {p.goals.length ? <Text style={[TYPE.foot, { color: done === p.goals.length ? t.ok : t.dim, fontWeight: '600' }]}>цілі {done}/{p.goals.length}</Text> : null}
      </View>
      <Card>
        {p.goals.map((g, i) => <GoalBlock key={g.id} g={g} first={i === 0} period={period} showDone={showDone} />)}
        {loose.length ? (
          <>
            {p.goals.length ? <Sep /> : null}
            {p.goals.length ? <LineBtn icon={looseOpen ? 'chevron.down' : 'chevron.right'} text={`Без цілі · ${looseOpenCount} ${looseOpenCount === 1 ? 'задача' : looseOpenCount >= 2 && looseOpenCount <= 4 ? 'задачі' : 'задач'}`} dim onPress={() => setLooseOpen((v) => !v)} /> : null}
            {looseOpen ? loose.map((x) => <TaskRow key={x.id} task={x} hideProject />) : null}
          </>
        ) : null}
        {p.goals.length || loose.length ? <Sep /> : null}
        <LineBtn icon="plus" text="Додати ціль" dim onPress={onNewGoal} />
      </Card>
    </View>
  );
}

/** Ціль: кружечок (досягнута), назва, прогрес задач; тап — розгорнути; довгий тап — меню. */
function GoalBlock({ g, first, period, showDone }: { g: Goal; first: boolean; period: Period; showDone: boolean }) {
  const t = useTheme();
  const [open, setOpen] = useState(!g.done && g.total - g.closed > 0);
  const tasks = g.tasks.filter((x) => showDone || x.status !== 'done');
  const pct = g.total ? g.closed / g.total : g.done ? 1 : 0;
  const menu = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    sheet(g.title, [
      { l: '+ Задача в ціль', v: 'task' },
      { l: g.done ? 'Повернути в роботу' : '✓ Ціль досягнута', v: 'done' },
      { l: 'Перейменувати', v: 'rename' },
      { l: `Перенести на ${NEXT[g.period]}`, v: 'move' },
      { l: 'Видалити ціль (задачі лишаться)', v: 'del', bad: true },
    ], (v) => {
      if (v === 'task') addTaskTo(g);
      if (v === 'done') planOp({ op: 'goal_edit', id: g.id, done: !g.done });
      if (v === 'rename') ask('Перейменувати ціль', '', g.title, (title) => planOp({ op: 'goal_edit', id: g.id, title }));
      if (v === 'move') planOp({ op: 'goal_edit', id: g.id, move: 1 });
      if (v === 'del') Alert.alert('Видалити ціль?', `«${g.title}». Задачі з неї лишаться в плані без цілі.`, [{ text: 'Скасувати', style: 'cancel' }, { text: 'Видалити', style: 'destructive', onPress: () => planOp({ op: 'goal_del', id: g.id }) }]);
    });
  };
  void period;
  return (
    <View>
      {!first ? <Sep /> : null}
      <View style={s.goal}>
        <Pressable hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: g.done }} accessibilityLabel="Ціль досягнута"
          onPress={() => planOp({ op: 'goal_edit', id: g.id, done: !g.done })} style={s.check}>
          <SymbolView name={g.done ? 'checkmark.circle.fill' : 'target'} size={24} tintColor={g.done ? t.ok : t.text} />
        </Pressable>
        <Pressable style={{ flex: 1, gap: 6, paddingVertical: SP.m }} onPress={() => { Haptics.selectionAsync(); setOpen((v) => !v); }} onLongPress={menu} delayLongPress={300}>
          <Text style={[TYPE.headline, { color: g.done ? t.dim : t.text }, g.done && { textDecorationLine: 'line-through' }]} numberOfLines={3}>{g.title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: SP.s }}>
            <View style={[s.bar, { backgroundColor: t.fill }]}><View style={{ width: `${Math.round(pct * 100)}%`, height: '100%', borderRadius: 2, backgroundColor: t.ok }} /></View>
            <Text style={[TYPE.foot, { color: t.dim, fontVariant: ['tabular-nums'] }]}>{g.total ? `${g.closed}/${g.total}` : 'без задач'}{g.when ? ` · ${g.when}` : ''}</Text>
          </View>
        </Pressable>
        <Pressable hitSlop={8} onPress={() => { Haptics.selectionAsync(); setOpen((v) => !v); }} style={s.chev} accessibilityLabel={open ? 'Згорнути' : 'Розгорнути'}>
          <SymbolView name={open ? 'chevron.up' : 'chevron.down'} size={13} weight="semibold" tintColor={t.dim} />
        </Pressable>
      </View>
      {open ? (
        <View style={{ paddingLeft: SP.l }}>
          {tasks.map((x) => <TaskRow key={x.id} task={x} hideProject />)}
          <Sep inset={SP.l + 28 + SP.m} />
          <LineBtn icon="plus" text="Додати задачу" dim small onPress={() => addTaskTo(g)} />
        </View>
      ) : null}
    </View>
  );
}

function LineBtn({ icon, text, onPress, dim, small }: { icon: 'plus' | 'chevron.down' | 'chevron.right'; text: string; onPress: () => void; dim?: boolean; small?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => { Haptics.selectionAsync(); onPress(); }} style={({ pressed }) => [s.line, small && { minHeight: 44 }, pressed && { backgroundColor: t.fill }]}>
      <View style={s.check}><SymbolView name={icon} size={15} weight="semibold" tintColor={dim ? t.dim : t.text} /></View>
      <Text style={[TYPE.sub, { color: dim ? t.dim : t.text, fontWeight: '600' }]}>{text}</Text>
    </Pressable>
  );
}

/** Порядок черги (той самий, що бачить «Головна»): тягни за ⠿. */
function OrderMode({ onClose }: { onClose: () => void }) {
  const t = useTheme();
  const { data, setData } = useData<{ queue: Task[] }>('/api/mobile/work');
  const onReorder = ({ from, to }: ReorderableListReorderEvent) => {
    if (!data || from === to) return;
    const queue = reorderItems(data.queue, from, to);
    setData({ ...data, queue });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    api('/api/mobile/work', { method: 'POST', body: { order: queue.map((x) => x.id) } }).then(() => tasksChanged()).catch((e) => Alert.alert('Порядок не збережено', String(e.message)));
  };
  return (
    <ScrollViewContainer style={{ flex: 1, backgroundColor: t.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.page}>
      <Header title="Порядок черги" />
      <Text style={[TYPE.foot, { color: t.dim, marginTop: SP.m, paddingHorizontal: SP.xs }]}>Утримуй ⠿ і тягни. Зверху — те, що робиш першим. Цей порядок бачить «Головна».</Text>
      <Card style={{ marginTop: SP.m }}>
        {!data ? <Loading /> : data.queue.length ? (
          <NestedReorderableList data={data.queue} keyExtractor={(x) => String(x.id)} onReorder={onReorder}
            renderItem={({ item, index }) => <DragRow task={item} first={index === 0} />} />
        ) : <Empty text="Черга порожня." />}
      </Card>
      <Pressable onPress={onClose} style={[s.doneBtn, { backgroundColor: t.fill }]}><Text style={[TYPE.headline, { color: t.text }]}>Готово</Text></Pressable>
    </ScrollViewContainer>
  );
}

function DragRow({ task, first }: { task: Task; first: boolean }) {
  const t = useTheme();
  const drag = useReorderableDrag();
  return (
    <View>
      {!first ? <Sep /> : null}
      <Pressable onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); drag(); }} delayLongPress={150} onPress={() => openTask(task.id)} style={s.drag}>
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
  nav: { flexDirection: 'row', alignItems: 'center', marginTop: SP.m, minHeight: 44 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  quick: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.l, borderRadius: 12, marginTop: SP.m },
  projHead: { flexDirection: 'row', alignItems: 'center', gap: SP.s, paddingHorizontal: SP.xs, marginBottom: SP.s },
  goal: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingLeft: SP.l, paddingRight: SP.xs },
  check: { width: 28, alignItems: 'center', justifyContent: 'center' },
  chev: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  bar: { flex: 1, maxWidth: 120, height: 4, borderRadius: 2, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingLeft: SP.l, minHeight: 48 },
  addGoal: { marginTop: SP.xl, minHeight: 48, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SP.s },
  drag: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingLeft: SP.l, paddingRight: SP.s, paddingVertical: SP.m, minHeight: 56 },
  handle: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  doneBtn: { marginTop: SP.l, borderRadius: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
