// Центр — перший екран, тільки сьогоднішній день (Саша 15.12): над чим працюю, що зробив, що далі, що покращити.
// Гроші, борги, помилки, промпти — у вкладці «Меню» і в проєктах. Дані: /api/mobile/dashboard.
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, TaskRow, type Task } from '@/components/ui';
import { AddButton } from '@/components/AddTaskSheet';
import { Logo } from '@/components/Logo';
import { api, useData } from '@/lib/api';
import { useOnTasksChanged } from '@/lib/events';
import { kindOf } from '@/lib/kinds';
import { useTheme } from '@/lib/theme';

type Proj = { id: number | null; name: string; kind: string; logo: string | null; nextStep: string };
type Imp = { key: string; text: string; why: string; bad: boolean; to: string; logo: string | null; kind: string };
type Today = {
  date: string; greeting: string;
  now: (Proj & { tasks: Task[]; doing: boolean }) | null;
  done: Task[]; next: Task[]; improve: Imp[];
  counts: { done: number; open: number };
};

export default function Center() {
  const t = useTheme();
  const { data: d, setData, error, refreshing, reload } = useData<Today>('/api/mobile/dashboard');
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));

  const toggle = async (task: Task) => {
    const status = task.status === 'done' ? 'todo' : 'done';
    const upd = (l: Task[]) => l.map((f) => (f.id === task.id ? { ...f, status } : f));
    setData((x) => x && { ...x, next: upd(x.next), done: upd(x.done), now: x.now && { ...x.now, tasks: upd(x.now.tasks) } });
    await api('/api/mobile/tasks', { method: 'PATCH', body: { id: task.id, status } }).catch((e) => Alert.alert('Не вийшло', String(e.message)));
    reload();
  };
  const go = (to: string) => (to === 'tasks' ? router.navigate('/tasks') : to === 'menu' ? router.navigate('/menu') : to.startsWith('client:') ? router.navigate(`/clients/${to.slice(7)}`) : null);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
    <ScrollView style={{ backgroundColor: t.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.page}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} />}>
      {!d ? <Text style={{ color: error ? t.bad : t.dim, marginTop: 80, textAlign: 'center' }}>{error ? `Не вийшло завантажити (${error}). Потягни вниз.` : 'Завантажую…'}</Text> : (
        <>
          <Text style={[s.kicker, { color: t.dim }]}>{d.date}</Text>
          <Text style={[s.h1, { color: t.text }]}>{d.greeting}, <Text style={{ color: t.accent }}>Саша</Text></Text>
          {error ? <Text style={{ color: t.bad, marginTop: 6 }}>Немає звʼязку, показую останнє</Text> : null}

          {/* 1. Над чим працюю */}
          <Label text={d.now?.doing ? 'Зараз працюю' : 'Почни з цього'} />
          {d.now ? (
            <Card style={{ overflow: 'hidden' }}>
              <Pressable disabled={!d.now.id} onPress={() => d.now?.id && router.navigate(`/clients/${d.now.id}`)}
                style={({ pressed }) => [s.proj, { borderBottomColor: t.line }, pressed && { opacity: 0.7 }]}>
                <Logo name={d.now.name} kind={d.now.kind} logo={d.now.logo} size={48} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[s.projN, { color: t.text }]} numberOfLines={1}>{d.now.name}</Text>
                  <Text style={{ color: kindOf(d.now.kind).color, fontSize: 13, fontWeight: '600' }}>{kindOf(d.now.kind).one}</Text>
                </View>
                {d.now.id ? <SymbolView name="chevron.right" size={14} tintColor={t.dim} /> : null}
              </Pressable>
              {d.now.tasks.map((x, i) => <TaskRow key={x.id} task={{ ...x, client: null, kind: undefined }} onToggle={toggle} onChange={reload} last={i === d.now!.tasks.length - 1} />)}
            </Card>
          ) : <Card style={s.empty}><Text style={{ color: t.dim, fontSize: 15 }}>Нічого не в роботі. Додай задачу кнопкою +</Text></Card>}

          {/* 2. Що сьогодні зробив */}
          <Label text="Сьогодні зробив" right={d.counts.done ? String(d.counts.done) : undefined} />
          {d.done.length ? (
            <Card>{d.done.map((x, i) => <TaskRow key={x.id} task={x} onToggle={toggle} onChange={reload} last={i === d.done.length - 1} />)}</Card>
          ) : <Card style={s.empty}><Text style={{ color: t.dim, fontSize: 15 }}>Поки нічого. Перша закрита задача зʼявиться тут.</Text></Card>}

          {/* 3. Далі */}
          {d.next.length ? (
            <>
              <Label text="Далі" right={d.counts.open > d.next.length ? `усі ${d.counts.open}` : undefined} onRight={() => router.navigate('/tasks')} />
              <Card>{d.next.map((x, i) => <TaskRow key={x.id} task={x} onToggle={toggle} onChange={reload} last={i === d.next.length - 1} />)}</Card>
            </>
          ) : null}

          {/* 4. Що покращити */}
          {d.improve.length ? (
            <>
              <Label text="Що покращити" />
              <Card>
                {d.improve.map((x, i) => (
                  <Pressable key={x.key} onPress={() => (x.to ? go(x.to) : Alert.alert(x.text, x.why))} onLongPress={() => x.why && Alert.alert(x.text, x.why)}
                    style={({ pressed }) => [s.imp, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }, pressed && { opacity: 0.7 }]}>
                    <View style={[s.dot, { backgroundColor: x.bad ? t.bad : t.warn }]} />
                    <Text style={{ color: t.text, fontSize: 16, flex: 1 }}>{x.text}</Text>
                    <SymbolView name="chevron.right" size={13} tintColor={t.dim} />
                  </Pressable>
                ))}
              </Card>
            </>
          ) : null}
        </>
      )}
    </ScrollView>
    <AddButton />
    </View>
  );
}

function Label({ text, right, onRight }: { text: string; right?: string; onRight?: () => void }) {
  const t = useTheme();
  return (
    <View style={s.label}>
      <Text style={[s.labelT, { color: t.dim }]}>{text}</Text>
      {right ? <Text onPress={onRight} style={{ color: onRight ? t.accent : t.dim, fontSize: 14, fontWeight: '600' }}>{right}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 200 },
  kicker: { fontSize: 13, fontWeight: '600' },
  h1: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5, marginTop: 2 },
  label: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 24, marginBottom: 8, paddingHorizontal: 4 },
  labelT: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  proj: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  projN: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  empty: { padding: 16 },
  imp: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
