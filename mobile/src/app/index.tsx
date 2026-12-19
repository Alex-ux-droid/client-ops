// «Головна» — центр мого дня (19.12, Саша): що зробив, що лишилось, моя продуктивність. Без великих заголовків — місце економимо.
// Зверху вниз: тонкий рядок (дата + «+») · цифри дня одним рядком · «Головне сьогодні» (темний блок, одна задача, Почати/Готово) ·
// задачі на сьогодні з галочками · «Мій день» (смуга оцінки дня + що зроблено, коли і скільки часу).
// Дані: /api/mobile/today (mobileToday на сервері). Поле `day` нове — без нього (старий сервер) блок «Мій день» рахується з done.
import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card, ErrorBar, Group, IconBtn, Loading, Screen, Sep, TaskRow, type Task } from '@/components/ui';
import { useData } from '@/lib/api';
import { addTaskSheet, reviewSheet, useOnTasksChanged } from '@/lib/events';
import { openTask } from '@/lib/taskSheet';
import { mins, startPause, toggleDone } from '@/lib/taskOps';
import { ASPHALT, Ink, R, SP, TYPE, useTheme } from '@/lib/theme';

type Line = { id: number; title: string; client: string | null; status: 'doing' | 'done'; from: string | null; at: string | null; minutes: number };
type Day = { planned: number; done: number; late: number; minutes: number; targetMinutes: number; score: number; mood: 'good' | 'ok' | 'low'; timeline: Line[] };
type Today = {
  date: string;
  stats: { planned: number; done: number; attention: number };
  current: (Task & { more: number }) | null;
  priority: { task: Task } | null;
  today: Task[]; overdue: Task[];
  done: { count: number; minutes: number; items: Task[] };
  day?: Day;
};

export const goTo = (to: string) => {
  if (to.startsWith('client:')) router.navigate(`/clients/${to.slice(7)}`);
  else if (to.startsWith('more:')) router.navigate(`/menu/${to.slice(5)}`);
  else if (to === 'tasks') router.navigate('/tasks');
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function HomeScreen() {
  const t = useTheme();
  const { data: d, error, refreshing, reload } = useData<Today>('/api/mobile/today');
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));

  // Головне: якщо щось уже в роботі — воно; інакше — пріоритет дня.
  const main = d ? (d.current ?? d.priority?.task ?? null) : null;
  const list = d ? [...(d.priority && d.priority.task.id !== main?.id ? [d.priority.task] : []), ...d.overdue, ...d.today] : [];
  const late = d?.day?.late ?? d?.overdue.length ?? 0;

  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)}>
      {/* Тонкий верхній рядок */}
      <View style={s.top}>
        <Text style={[TYPE.foot, { color: t.dim, fontWeight: '600', flex: 1 }]} numberOfLines={1}>{d ? cap(d.date) : ''}</Text>
        <IconBtn icon="moon" label="Закрити день" onPress={() => reviewSheet.open()} />
        <IconBtn icon="plus" label="Нова задача" filled onPress={() => addTaskSheet.open()} />
      </View>
      <ErrorBar error={error} hasData={!!d} onRetry={() => reload(true)} />
      {!d ? (error ? null : <Loading />) : (
        <>
          {/* Цифри дня — один рядок */}
          <Pressable onPress={() => router.navigate('/tasks')} style={s.stats} accessibilityRole="button" accessibilityLabel="Відкрити задачі">
            <Num n={d.stats.planned} l="заплановано" color={t.text} />
            <Dot />
            <Num n={d.stats.done} l="виконано" color={d.stats.done ? t.ok : t.text} />
            <Dot />
            <Num n={late} l="прострочено" color={late ? t.bad : t.text} />
          </Pressable>

          {main ? <MainBlock key={`${main.id}:${main.status}:${main.spent ?? 0}`} task={main} /> : null}

          <Group title="Задачі на сьогодні" count={list.length || undefined}>
            {list.length ? list.map((x, i) => <TaskRow key={x.id} task={x} first={i === 0} />) : null}
          </Group>
          {!list.length && !main ? (
            <Card style={{ marginTop: SP.l }}><AllClear /></Card>
          ) : null}

          <MyDay d={d} />
        </>
      )}
    </Screen>
  );
}

function AllClear() {
  const t = useTheme();
  return (
    <View style={{ padding: SP.l, flexDirection: 'row', alignItems: 'center', gap: SP.s }}>
      <SymbolView name="checkmark.circle" size={22} tintColor={t.ok} />
      <Text style={[TYPE.sub, { color: t.text2, flex: 1 }]}>На сьогодні все. Додай задачу кнопкою +.</Text>
    </View>
  );
}

function Num({ n, l, color }: { n: number; l: string; color: string }) {
  const t = useTheme();
  return (
    <Text style={[TYPE.foot, { color: t.dim }]}>
      <Text style={{ color, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{n}</Text> {l}
    </Text>
  );
}
const Dot = () => { const t = useTheme(); return <Text style={[TYPE.foot, { color: t.dim }]}>·</Text>; };

/** Хвилини з урахуванням запущеного таймера: сервер дав spent на момент запиту, далі докидаємо хвилини самі (раз на 30 с). */
function useLiveMinutes(task: Task) {
  const [t0] = useState(() => Date.now());
  const [now, setNow] = useState(t0);
  const running = task.status === 'doing';
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [running]);
  return (task.spent ?? 0) + (running ? Math.floor((now - t0) / 60000) : 0);
}

/** «Головне сьогодні»: один темний блок, одна задача, Почати (або Пауза з таймером) / Готово. */
function MainBlock({ task }: { task: Task }) {
  return <View style={[s.main, { backgroundColor: ASPHALT }]}><Ink><MainInner task={task} /></Ink></View>;
}
function MainInner({ task }: { task: Task }) {
  const t = useTheme();
  const doing = task.status === 'doing';
  const m = useLiveMinutes(task);
  return (
    <>
      <Pressable onPress={() => openTask(task.id)} style={{ padding: SP.l, gap: 4 }}>
        <Text style={[TYPE.foot, { color: t.dim, fontWeight: '600' }]} numberOfLines={1}>
          {doing ? `У роботі${m ? ` · ${mins(m)}` : ''}` : 'Головне сьогодні'}{task.client ? ` · ${task.client.replace(/^Тест:\s*/, '')}` : ''}
        </Text>
        <Text style={[TYPE.headline, { color: t.text, fontSize: 19, lineHeight: 24 }]} numberOfLines={3}>{task.title}</Text>
      </Pressable>
      <View style={[s.mainActs, { borderTopColor: t.line }]}>
        <MainBtn icon={doing ? 'pause.fill' : 'play.fill'} text={doing ? 'Пауза' : 'Почати'} onPress={() => startPause(task)} />
        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: t.line }} />
        <MainBtn icon="checkmark" text="Готово" color={t.ok} onPress={() => toggleDone(task)} />
      </View>
    </>
  );
}
function MainBtn({ icon, text, onPress, color }: { icon: SFSymbol; text: string; onPress: () => void; color?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.mainBtn, pressed && { backgroundColor: t.fill }]}>
      <SymbolView name={icon} size={14} weight="bold" tintColor={color ?? t.text} />
      <Text style={[TYPE.sub, { color: color ?? t.text, fontWeight: '600' }]}>{text}</Text>
    </Pressable>
  );
}

/** «Мій день»: смуга оцінки (задачі + години) і що зроблено — коли і скільки. */
function MyDay({ d }: { d: Today }) {
  return <Group title="Мій день"><MyDayInner d={d} /></Group>;
}
function MyDayInner({ d }: { d: Today }) {
  const t = useTheme(); // уже палітра темного блоку (Card → Ink)
  const [all, setAll] = useState(false);
  const day: Day = d.day ?? {
    planned: d.stats.planned, done: d.done.count, late: d.overdue.length, minutes: d.done.minutes, targetMinutes: 360, score: 0, mood: 'low',
    timeline: d.done.items.map((x) => ({ id: x.id, title: x.title, client: x.client, status: 'done', from: null, at: null, minutes: x.spent ?? 0 })),
  };
  const color = day.mood === 'good' ? t.ok : day.mood === 'ok' ? t.text : t.dim;
  const label = day.mood === 'good' ? 'Гарний день' : day.mood === 'ok' ? 'Нормальний день' : day.done || day.minutes ? 'День розганяється' : 'День ще не почався';
  const lines = all ? day.timeline : day.timeline.slice(0, 5);
  return (
    <>
      <View style={{ padding: SP.l, gap: SP.s }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <Text style={[TYPE.headline, { color }]}>{label}</Text>
          <Text style={[TYPE.foot, { color: t.dim, fontVariant: ['tabular-nums'] }]}>{day.score}%</Text>
        </View>
        <View style={[s.bar, { backgroundColor: t.fill }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: day.score }}>
          <View style={[s.barFill, { width: `${Math.max(day.score, day.score ? 4 : 0)}%`, backgroundColor: day.mood === 'good' ? t.ok : t.text }]} />
        </View>
        <View style={{ flexDirection: 'row', gap: SP.l }}>
          <Mini icon="checkmark.circle" text={`${day.done} з ${day.planned} задач`} />
          <Mini icon="clock" text={day.minutes ? `${mins(day.minutes)} з ${mins(day.targetMinutes)}` : 'таймер не вмикав'} />
        </View>
      </View>
      {lines.map((x) => (
        <View key={`${x.status}${x.id}`}>
          <Sep />
          <Pressable onPress={() => openTask(x.id)} style={({ pressed }) => [s.line, pressed && { backgroundColor: t.fill }]}>
            <Text style={[TYPE.foot, s.time, { color: x.status === 'doing' ? t.text : t.dim, fontWeight: x.status === 'doing' ? '700' : '400' }]}>
              {x.status === 'doing' ? 'зараз' : x.at ?? '—'}
            </Text>
            <SymbolView name={x.status === 'doing' ? 'play.circle.fill' : 'checkmark.circle.fill'} size={16} tintColor={x.status === 'doing' ? t.text : t.ok} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={[TYPE.sub, { color: t.text }]} numberOfLines={1}>{x.title}</Text>
              {x.from || x.minutes || x.client ? (
                <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={1}>
                  {[x.from && x.at ? `${x.from}–${x.at}` : x.from ? `з ${x.from}` : '', x.minutes ? mins(x.minutes) : '', x.client?.replace(/^Тест:\s*/, '') ?? ''].filter(Boolean).join(' · ')}
                </Text>
              ) : null}
            </View>
          </Pressable>
        </View>
      ))}
      {day.timeline.length > 5 ? (
        <>
          <Sep />
          <Pressable onPress={() => setAll((v) => !v)} style={s.more}><Text style={[TYPE.sub, { color: t.text, fontWeight: '600' }]}>{all ? 'Згорнути' : `Ще ${day.timeline.length - 5}`}</Text></Pressable>
        </>
      ) : null}
    </>
  );
}
function Mini({ icon, text }: { icon: SFSymbol; text: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <SymbolView name={icon} size={12} tintColor={t.dim} />
      <Text style={[TYPE.foot, { color: t.text2 }]}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: SP.xs, minHeight: 36 },
  stats: { flexDirection: 'row', alignItems: 'center', gap: SP.s, paddingVertical: SP.xs, paddingHorizontal: SP.xs },
  main: { borderRadius: R.card, marginTop: SP.m, overflow: 'hidden', borderCurve: 'continuous' },
  mainActs: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  mainBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 46 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: SP.s, paddingHorizontal: SP.l, paddingVertical: SP.s + 2, minHeight: 48 },
  time: { width: 42, fontVariant: ['tabular-nums'] },
  more: { alignItems: 'center', justifyContent: 'center', minHeight: 44 },
});
