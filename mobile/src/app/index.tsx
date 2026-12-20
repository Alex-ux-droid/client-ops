// «Головна» — центр мого дня. Стиль «А · Світлий» (20.12, вибір Саші; Things 3 / Нагадування): усе біле, темний лише блок «Зараз».
// Зверху вниз: тонкий рядок (дата + «Закрити день») · зведення (кільце задач + години + прострочені, світло-сіре) ·
// «Зараз» (темний, одна задача, Почати/Пауза + Готово) · «Сьогодні» (задачі з кружечками) · «Зроблено» (сірі рядки з часом).
// Без загальної «оцінки дня у %» — Саша плутався (8 з 8, а «60%»): задачі і години показуємо окремо.
// Дані: /api/mobile/today (mobileToday на сервері). Поле `day` нове — без нього (старий сервер) блок «Мій день» рахується з done.
import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card, ErrorBar, Group, IconBtn, Loading, Ring, Screen, Sep, TaskRow, type Task } from '@/components/ui';
import { useData } from '@/lib/api';
import { reviewSheet, useOnTasksChanged } from '@/lib/events';
import { openTask } from '@/lib/taskSheet';
import { mins, startPause, toggleDone } from '@/lib/taskOps';
import { R, SP, TYPE, useTheme } from '@/lib/theme';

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
  const list = d ? [...(d.priority && d.priority.task.id !== main?.id ? [d.priority.task] : []), ...d.overdue, ...d.today].filter((x) => x.id !== main?.id) : [];

  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)}>
      {/* Тонкий верхній рядок */}
      <View style={s.top}>
        <Text style={[TYPE.sub, { color: t.dim, fontWeight: '600', flex: 1 }]} numberOfLines={1}>{d ? cap(d.date) : ''}</Text>
        <IconBtn icon="moon" label="Закрити день" onPress={() => reviewSheet.open()} />
      </View>
      <ErrorBar error={error} hasData={!!d} onRetry={() => reload(true)} />
      {!d ? (error ? null : <Loading />) : (
        <>
          <Summary d={d} />
          {main ? <MainBlock key={`${main.id}:${main.status}:${main.spent ?? 0}`} task={main} /> : null}

          <Group title="Сьогодні" count={list.length || undefined}>
            {list.length ? list.map((x, i) => <TaskRow key={x.id} task={x} first={i === 0} index={i} />) : null}
          </Group>
          {!list.length && !main ? (
            <Text style={[TYPE.sub, { color: t.dim, paddingHorizontal: SP.xs, paddingTop: SP.l, lineHeight: 21 }]}>
              {d.stats.planned ? 'На сьогодні все. Можна закрити день або взяти щось із Плану.' : 'На сьогодні задач нема. Додай кнопкою + або візьми з Плану.'}
            </Text>
          ) : null}

          <DoneList d={d} />
        </>
      )}
    </Screen>
  );
}

function dayOf(d: Today): Day {
  return d.day ?? {
    planned: d.stats.planned, done: d.done.count, late: d.overdue.length, minutes: d.done.minutes, targetMinutes: 360, score: 0, mood: 'low',
    timeline: d.done.items.map((x) => ({ id: x.id, title: x.title, client: x.client, status: 'done', from: null, at: null, minutes: x.spent ?? 0 })),
  };
}

/** Зведення дня: кільце «зроблено з запланованого», години з таймера і прострочені — окремо, без загальних відсотків. */
function Summary({ d }: { d: Today }) {
  const t = useTheme();
  const day = dayOf(d);
  const planned = Math.max(day.planned, day.done);
  const all = planned > 0 && day.done >= planned;
  const title = !planned ? 'Задач на сьогодні нема' : all ? 'Усе зроблено' : `${day.done} з ${planned} ${plural(planned)}`;
  return (
    <Pressable onPress={() => router.navigate('/tasks')} accessibilityRole="button" accessibilityLabel={`${title}. Відкрити План`}>
      <Card style={s.sum}>
        <Ring p={planned ? day.done / planned : 0} bg={t.soft} track="rgba(14, 15, 17, 0.08)">
          {all ? <SymbolView name="checkmark" size={18} weight="bold" tintColor={t.ok} /> : null}
        </Ring>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[TYPE.headline, { color: t.text }]} numberOfLines={1}>{title}</Text>
          <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={1}>
            {day.minutes ? `${mins(day.minutes)} роботи` : 'таймер не вмикав'}
            {' · '}
            {day.late ? <Text style={{ color: t.bad, fontWeight: '600' }}>{day.late} {day.late === 1 ? 'прострочена' : 'прострочено'}</Text> : '0 прострочено'}
          </Text>
        </View>
      </Card>
    </Pressable>
  );
}
const plural = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'задачі' : 'задач');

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

/** «Зараз»: єдиний темний блок на екрані — одна задача, Почати (або Пауза з таймером) / Готово. */
function MainBlock({ task }: { task: Task }) {
  return <Card dark style={{ marginTop: SP.m }}><MainInner task={task} /></Card>;
}
function MainInner({ task }: { task: Task }) {
  const t = useTheme(); // палітра темного блоку
  const doing = task.status === 'doing';
  const m = useLiveMinutes(task);
  return (
    <View style={{ padding: SP.l, gap: SP.m }}>
      <Pressable onPress={() => openTask(task.id)} style={{ gap: 4 }}>
        <Text style={[TYPE.foot, { color: t.dim, fontWeight: '600' }]} numberOfLines={1}>
          {doing ? `Зараз${m ? ` · ${mins(m)}` : ''}` : 'Головне сьогодні'}{task.client ? ` · ${task.client.replace(/^Тест:\s*/, '')}` : ''}
        </Text>
        <Text style={[TYPE.headline, { color: t.text, fontSize: 19, lineHeight: 24 }]} numberOfLines={3}>{task.title}</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: SP.s }}>
        <MainBtn primary icon={doing ? 'pause.fill' : 'play.fill'} text={doing ? 'Пауза' : 'Почати'} onPress={() => startPause(task)} />
        <MainBtn icon="checkmark" text="Готово" color={t.ok} onPress={() => toggleDone(task)} />
      </View>
    </View>
  );
}
function MainBtn({ icon, text, onPress, color, primary }: { icon: SFSymbol; text: string; onPress: () => void; color?: string; primary?: boolean }) {
  const t = useTheme();
  const fg = primary ? t.onAccent : color ?? t.text;
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [s.mainBtn, { backgroundColor: primary ? t.accent : t.fill }, pressed && { opacity: 0.7 }]}>
      <SymbolView name={icon} size={14} weight="bold" tintColor={fg} />
      <Text style={[TYPE.sub, { color: fg, fontWeight: '600' }]}>{text}</Text>
    </Pressable>
  );
}

/** «Зроблено»: сірі рядки — зелена галочка, назва, проєкт і час роботи, справа — коли закрив. */
function DoneList({ d }: { d: Today }) {
  const t = useTheme();
  const [all, setAll] = useState(false);
  const lines = dayOf(d).timeline.filter((x) => x.status === 'done');
  if (!lines.length) return null;
  const shown = all ? lines : lines.slice(0, 5);
  return (
    <Group title="Зроблено" count={lines.length}>
      {shown.map((x, i) => (
        <View key={x.id}>
          {i ? <Sep inset={SP.l + 22 + SP.m} /> : null}
          <Pressable onPress={() => openTask(x.id)} style={({ pressed }) => [s.line, pressed && { backgroundColor: t.fill }]}>
            <SymbolView name="checkmark.circle.fill" size={22} tintColor={t.ok} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPE.body, { color: t.dim }]} numberOfLines={1}>{x.title}</Text>
              {x.client || x.minutes ? (
                <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={1}>
                  {[x.client?.replace(/^Тест:\s*/, '') ?? '', x.minutes ? mins(x.minutes) : ''].filter(Boolean).join(' · ')}
                </Text>
              ) : null}
            </View>
            {x.at ? <Text style={[TYPE.foot, { color: t.dim, fontVariant: ['tabular-nums'] }]}>{x.at}</Text> : null}
          </Pressable>
        </View>
      ))}
      {lines.length > 5 ? (
        <Pressable onPress={() => setAll((v) => !v)} style={s.more} accessibilityRole="button">
          <Text style={[TYPE.sub, { color: t.text, fontWeight: '600' }]}>{all ? 'Згорнути' : `Ще ${lines.length - 5}`}</Text>
        </Pressable>
      ) : null}
    </Group>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: SP.xs, minHeight: 40, paddingLeft: SP.xs },
  sum: { flexDirection: 'row', alignItems: 'center', gap: SP.m + 2, paddingVertical: SP.m + 2, paddingHorizontal: SP.l, marginTop: SP.xs },
  mainBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 42, borderRadius: R.item },
  line: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.l, paddingVertical: SP.s + 2, minHeight: 52 },
  more: { justifyContent: 'center', minHeight: 44, paddingHorizontal: SP.l },
});
