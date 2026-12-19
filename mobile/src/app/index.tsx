// «Головна» (була «Сьогодні») — головний екран: за 5 секунд зрозуміло, що від мене сьогодні.
// Зверху вниз: дата і привітання · статистика дня · поточна робота · головний пріоритет (і чому) · сьогодні · прострочені ·
// проблеми, де потрібен я · гроші на сьогодні · підсумок зробленого. Кожна задача — в одному блоці, порожні блоки сховані.
// Майбутнього, журналів і оновлень тут нема. Дані: /api/mobile/dashboard (mobileToday на сервері).
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Card, ErrorBar, Group, Header, IconBtn, Loading, Row, Screen, Sep, Stat, TaskMeta, TaskRow, type Task } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { useData } from '@/lib/api';
import { addTaskSheet, reviewSheet, useOnTasksChanged } from '@/lib/events';
import { openTask } from '@/lib/taskSheet';
import { mins, startPause, toggleDone } from '@/lib/taskOps';
import { INK, R, SP, TYPE, useTheme } from '@/lib/theme';

type Item = { key: string; text: string; sub: string; level: 'critical' | 'bad' | 'warn'; to: string; logo: string | null };
type Today = {
  date: string; greeting: string;
  stats: { planned: number; done: number; attention: number };
  current: (Task & { logo: string | null; more: number }) | null;
  priority: { task: Task; why: string; logo: string | null } | null;
  today: Task[]; overdue: Task[]; problems: Item[]; money: Item[];
  done: { count: number; minutes: number; items: Task[] };
};

export const goTo = (to: string) => {
  if (to.startsWith('client:')) router.navigate(`/clients/${to.slice(7)}`);
  else if (to.startsWith('more:')) router.navigate(`/menu/${to.slice(5)}`);
  else if (to === 'tasks') router.navigate('/tasks');
};

export default function TodayScreen() {
  const t = useTheme();
  const k = INK; // текст усередині темних блоків
  const { data: d, error, refreshing, reload } = useData<Today>('/api/mobile/today');
  const [showDone, setShowDone] = useState(false);
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));

  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)}>
      <Header title={d?.greeting ?? 'Головна'} sub={d?.date ?? ''}>
        <IconBtn icon="moon" label="Закрити день" onPress={() => reviewSheet.open()} />
        <IconBtn icon="plus" label="Нова задача" filled onPress={() => addTaskSheet.open()} />
      </Header>
      <ErrorBar error={error} hasData={!!d} onRetry={() => reload(true)} />
      {!d ? (error ? null : <Loading />) : (
        <>
          {/* Статистика дня */}
          <View style={s.stats}>
            <Stat n={d.stats.planned} l="заплановано" onPress={() => router.navigate('/tasks')} />
            <Stat n={d.stats.done} l="виконано" color={d.stats.done ? t.ok : undefined} />
            <Stat n={d.stats.attention} l="увага" color={d.stats.attention ? t.bad : undefined} />
          </View>

          {/* Поточна робота */}
          {d.current ? (
            <Group title="Зараз у роботі" count={d.current.more ? `+${d.current.more}` : undefined}>
              <Pressable onPress={() => openTask(d.current!.id)} style={s.focus}>
                <Logo name={d.current.client ?? 'Особисте'} kind={d.current.kind} logo={d.current.logo} size={40} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[TYPE.headline, { color: k.text }]} numberOfLines={2}>{d.current.title}</Text>
                  <TaskMeta task={d.current} />
                </View>
              </Pressable>
              <Sep />
              <View style={s.actions}>
                <Action icon="pause.fill" text="Пауза" onPress={() => startPause(d.current!)} />
                <View style={[s.vsep, { backgroundColor: k.line }]} />
                <Action icon="checkmark" text="Готово" color={k.ok} onPress={() => toggleDone(d.current!)} />
              </View>
            </Group>
          ) : null}

          {/* Головний пріоритет дня */}
          {d.priority ? (
            <Group title="Головне сьогодні">
              <Pressable onPress={() => openTask(d.priority!.task.id)} style={s.focus}>
                <Logo name={d.priority.task.client ?? 'Особисте'} kind={d.priority.task.kind} logo={d.priority.logo} size={40} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[TYPE.headline, { color: k.text }]} numberOfLines={2}>{d.priority.task.title}</Text>
                  <Text style={[TYPE.foot, { color: k.text2 }]}>Чому: {d.priority.why}</Text>
                </View>
              </Pressable>
              <Sep />
              <View style={s.actions}>
                <Action icon="play.fill" text="Почати" onPress={() => startPause(d.priority!.task)} />
                <View style={[s.vsep, { backgroundColor: k.line }]} />
                <Action icon="checkmark" text="Готово" color={k.ok} onPress={() => toggleDone(d.priority!.task)} />
              </View>
            </Group>
          ) : null}

          <Group title="Сьогодні" count={d.today.length || undefined}>
            {d.today.length ? d.today.map((x, i) => <TaskRow key={x.id} task={x} first={i === 0} />) : null}
          </Group>

          <Group title="Прострочені" count={d.overdue.length || undefined} tint={t.bad}>
            {d.overdue.length ? d.overdue.map((x, i) => <TaskRow key={x.id} task={x} first={i === 0} />) : null}
          </Group>

          <Group title="Потрібен ти" count={d.problems.length || undefined}>
            {d.problems.length ? d.problems.map((x, i) => <ItemRow key={x.key} x={x} first={i === 0} />) : null}
          </Group>

          <Group title="Гроші сьогодні">
            {d.money.length ? d.money.map((x, i) => <ItemRow key={x.key} x={x} first={i === 0} />) : null}
          </Group>

          {/* Підсумок */}
          {d.done.count ? (
            <Group title="Зроблено сьогодні" count={d.done.count} action={d.done.items.length > 0 ? (showDone ? 'Сховати' : 'Показати') : undefined} onAction={() => setShowDone((v) => !v)}>
              <Row icon="checkmark.seal.fill" iconColor={k.ok} first title={`${d.done.count} ${d.done.count === 1 ? 'задача' : d.done.count < 5 ? 'задачі' : 'задач'}`} sub={d.done.minutes ? `у роботі ${mins(d.done.minutes)}` : undefined} chevron={false} />
              {showDone ? d.done.items.map((x) => <TaskRow key={x.id} task={x} swipe={false} />) : null}
            </Group>
          ) : null}

          {!d.current && !d.priority && !d.today.length && !d.overdue.length && !d.problems.length && !d.money.length ? (
            <Card style={{ marginTop: SP.xl, padding: SP.l, alignItems: 'center', gap: SP.s }}>
              <SymbolView name="checkmark.circle" size={28} tintColor={k.ok} />
              <Text style={[TYPE.callout, { color: k.text2, textAlign: 'center' }]}>На сьогодні все чисто. Додай задачу кнопкою + або візьми щось із «Задач».</Text>
            </Card>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function Action({ icon, text, onPress, color }: { icon: 'pause.fill' | 'checkmark' | 'play.fill'; text: string; onPress: () => void; color?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.action, pressed && { backgroundColor: t.fill }]} accessibilityRole="button">
      <SymbolView name={icon} size={14} weight="bold" tintColor={color ?? t.text} />
      <Text style={[TYPE.sub, { color: color ?? t.text, fontWeight: '600' }]}>{text}</Text>
    </Pressable>
  );
}

function ItemRow({ x, first }: { x: Item; first: boolean }) {
  const t = useTheme();
  const icon = x.level === 'critical' ? 'exclamationmark.octagon.fill' : x.level === 'bad' ? 'exclamationmark.triangle.fill' : 'bell.fill';
  const color = x.level === 'warn' ? t.warn : t.bad;
  return (
    <Row first={first} icon={icon} iconColor={color} title={x.text} sub={x.sub || undefined} numberOfLines={2}
      left={x.logo ? <Logo name={x.text} logo={x.logo} size={28} /> : undefined}
      onPress={() => (x.to ? goTo(x.to) : Alert.alert(x.text, x.sub))} />
  );
}

const s = StyleSheet.create({
  stats: { flexDirection: 'row', gap: SP.s, marginTop: SP.l },
  focus: { flexDirection: 'row', alignItems: 'center', gap: SP.m, padding: SP.l },
  actions: { flexDirection: 'row', alignItems: 'stretch' },
  action: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  vsep: { width: StyleSheet.hairlineWidth },
  r: { borderRadius: R.card },
});
