// Центр — перший екран: що важливо, задачі, гроші, бізнеси, «Підтверди», борги. Дані: /api/mobile/dashboard.
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, Empty, Pill, Section, TaskRow, type Task } from '@/components/ui';
import { AddButton } from '@/components/AddTaskSheet';
import { api, useData } from '@/lib/api';
import { settingsSheet, useOnTasksChanged } from '@/lib/events';
import { PROMPT_HINT, sharePrompt } from '@/lib/sharePrompt';
import { tone, useTheme } from '@/lib/theme';

type Biz = {
  id: number; name: string; hasMeta: boolean; today: number | null; leads7: number | null; leadsD: number | null; leadsTone: string;
  cpl: string | null; cplD: number | null; cplTone: string; spend7: string | null; sales30: number | null; received: string | null; debt: string | null;
  inc: number; main: { text: string; tone: string } | null; flags: { text: string; level: string }[];
};
type Dash = {
  date: string; greeting: string;
  important: { text: string; bad: boolean; why: string; to: string }[];
  tasks: { overdue: number; today: number; doneToday: number; week: number };
  money: { month: string; received: string; spent: string; net: string; debt: string | null; spentKnown: boolean };
  biz: Biz[]; focus: Task[];
  confirms: { id: number; client: string; kind: string; title: string; evidence: string }[];
  debts: { id: number; client: string; amount: string; days: number }[];
};

const arrow = (d: number | null) => (d == null ? '' : ` ${d > 0 ? '↑' : d < 0 ? '↓' : ''}${Math.abs(d)}%`);

export default function Center() {
  const t = useTheme();
  const { data: d, setData, error, refreshing, reload } = useData<Dash>('/api/mobile/dashboard');
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));

  const toggle = async (task: Task) => {
    const status = task.status === 'done' ? 'todo' : 'done';
    setData((x) => x && { ...x, focus: x.focus.map((f) => (f.id === task.id ? { ...f, status } : f)) });
    await api('/api/mobile/tasks', { method: 'PATCH', body: { id: task.id, status } }).catch((e) => Alert.alert('Не вийшло', String(e.message)));
  };
  const decide = async (id: number, op: 'ok' | 'skip') => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setData((x) => x && { ...x, confirms: x.confirms.filter((c) => c.id !== id) });
    await api('/api/mobile/confirm', { method: 'POST', body: { id, op } }).catch((e) => Alert.alert('Не вийшло', String(e.message)));
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
    <ScrollView
      style={{ backgroundColor: t.bg }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={s.page}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} />}>
      {!d ? <Text style={{ color: error ? t.bad : t.dim, marginTop: 80, textAlign: 'center' }}>{error ? `Не вийшло завантажити (${error}). Потягни вниз.` : 'Завантажую…'}</Text> : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={[s.kicker, { color: t.dim }]}>{d.date}</Text>
              <Text style={[s.h1, { color: t.text }]}>{d.greeting}, <Text style={{ color: t.accent }}>Саша</Text></Text>
            </View>
            <Pressable onPress={() => settingsSheet.open()} hitSlop={12} style={[s.gear, { backgroundColor: t.chip }]}>
              <SymbolView name="gearshape" size={19} tintColor={t.text} />
            </Pressable>
          </View>
          {error ? <Text style={{ color: t.bad, marginTop: 6 }}>Немає звʼязку, показую останнє</Text> : null}

          {/* Над чим я працюю: промпт у чат → відповідь у Джері */}
          <Pressable onPress={() => sharePrompt('work')} style={({ pressed }) => [s.chatBtn, { backgroundColor: t.card, borderColor: t.line }, pressed && { opacity: 0.7 }]}>
            <SymbolView name="text.bubble" size={20} tintColor={t.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>Над чим я працюю</Text>
              <Text style={{ color: t.dim, fontSize: 13 }}>{PROMPT_HINT}</Text>
            </View>
            <SymbolView name="square.and.arrow.up" size={17} tintColor={t.dim} />
          </Pressable>

          {/* Зараз важливо */}
          {d.important.length ? (
            <Card style={{ marginTop: 16 }}>
              {d.important.map((x, i) => (
                <Pressable key={i} onPress={() => (x.to === 'tasks' ? router.navigate('/tasks') : x.to.startsWith('client:') ? router.navigate(`/clients/${x.to.slice(7)}`) : Alert.alert(x.text, x.why))}
                  style={[s.imp, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                  <Text style={[s.impN, { backgroundColor: x.bad ? t.bad : t.accent, color: '#fff' }]}>{i + 1}</Text>
                  <Text style={[s.impT, { color: t.text }]}>{x.text}</Text>
                </Pressable>
              ))}
            </Card>
          ) : <Text style={{ color: t.ok, marginTop: 12, fontSize: 16 }}>Усе чисто ✓</Text>}

          {/* Задачі — три цифри */}
          <View style={s.kpis}>
            {[
              { n: d.tasks.overdue, l: 'прострочено', c: d.tasks.overdue ? t.bad : t.text },
              { n: d.tasks.today, l: 'на сьогодні', c: d.tasks.today ? t.accent : t.text },
              { n: d.tasks.doneToday, l: 'зроблено', c: d.tasks.doneToday ? t.ok : t.text },
            ].map((k) => (
              <Pressable key={k.l} onPress={() => router.navigate('/tasks')} style={{ flex: 1 }}>
                <Card style={s.kpi}><Text style={[s.kpiN, { color: k.c }]}>{k.n}</Text><Text style={{ color: t.dim, fontSize: 13 }}>{k.l}</Text></Card>
              </Pressable>
            ))}
          </View>

          {/* Фокус */}
          <Section title="Фокус на сьогодні" right={`${d.focus.filter((f) => f.status !== 'done').length}`} />
          <Card>{d.focus.length ? d.focus.map((f, i) => <TaskRow key={f.id} task={f} onToggle={toggle} onChange={reload} last={i === d.focus.length - 1} />) : <Empty text="На сьогодні нічого. Все чисто." />}</Card>

          {/* Підтверди */}
          {d.confirms.length ? (
            <>
              <Section title="Підтверди" right={`${d.confirms.length}`} />
              <Card>
                {d.confirms.map((c, i) => (
                  <View key={c.id} style={[s.cf, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                    <Text style={{ color: t.dim, fontSize: 13 }}>{c.client} · {c.kind}</Text>
                    <Text style={{ color: t.text, fontSize: 16 }}>{c.title}</Text>
                    {c.evidence ? <Text numberOfLines={3} style={{ color: t.dim, fontSize: 14 }}>{c.evidence}</Text> : null}
                    <View style={s.cfB}>
                      <Pressable onPress={() => decide(c.id, 'ok')} style={[s.cfBtn, { backgroundColor: t.accent }]}><Text style={{ color: t.onAccent, fontWeight: '600' }}>✓ Так</Text></Pressable>
                      <Pressable onPress={() => decide(c.id, 'skip')} style={[s.cfBtn, { backgroundColor: t.chip }]}><Text style={{ color: t.text }}>✕ Ні</Text></Pressable>
                    </View>
                  </View>
                ))}
              </Card>
            </>
          ) : null}

          {/* Гроші */}
          <Section title={`Мої гроші · ${d.money.month}`} />
          <Card style={s.money}>
            {[
              { l: 'отримано', v: d.money.received, c: t.ok },
              { l: 'витрачено', v: d.money.spent, c: t.text },
              { l: d.money.spentKnown ? 'чистими' : 'чистими · неповні', v: d.money.net, c: t.text },
              { l: 'борг', v: d.money.debt ?? '—', c: d.money.debt ? t.bad : t.text },
            ].map((m) => (
              <View key={m.l} style={s.moneyI}><Text style={{ color: t.dim, fontSize: 13 }}>{m.l}</Text><Text style={[s.moneyV, { color: m.c }]}>{m.v}</Text></View>
            ))}
          </Card>

          {/* Бізнеси */}
          <Section title="Бізнеси" right={`${d.biz.length}`} />
          <View style={{ gap: 10 }}>
            {d.biz.map((b) => (
              <Pressable key={b.id} onPress={() => router.navigate(`/clients/${b.id}`)}>
              <Card style={{ padding: 14, gap: 10 }}>
                <View style={{ gap: 2 }}>
                  <Text style={[s.bizN, { color: t.text }]}>{b.name}</Text>
                  {b.main ? <Text style={{ color: tone(t, b.main.tone), fontSize: 14 }}>★ {b.main.text}</Text> : null}
                </View>
                {b.hasMeta ? (
                  <View style={s.stats}>
                    <Stat l="ліди сьогодні" v={b.today ?? '—'} />
                    <Stat l="ліди 7 дн." v={`${b.leads7 ?? '—'}${arrow(b.leadsD)}`} c={tone(t, b.leadsTone)} />
                    <Stat l="ціна ліда" v={`${b.cpl ?? '—'}${arrow(b.cplD)}`} c={tone(t, b.cplTone)} />
                    <Stat l="реклама 7 дн." v={b.spend7 ?? '—'} />
                  </View>
                ) : null}
                <View style={s.meta}>
                  {b.sales30 != null ? <Pill text={`продажі 30 дн.: ${b.sales30}`} /> : null}
                  {b.received ? <Pill text={`оплачено ${b.received}`} color={t.ok} /> : null}
                  {b.debt ? <Pill text={`борг ${b.debt}`} color={t.bad} /> : null}
                  {b.inc ? <Pill text={`програми: ${b.inc} від тебе`} color={t.bad} /> : null}
                  {b.flags.filter((f) => f.text !== 'борг по оплаті').map((f) => <Pill key={f.text} text={f.text} color={f.level === 'bad' ? t.bad : t.warn} />)}
                  {!b.hasMeta ? <Pill text="без Meta" /> : null}
                </View>
              </Card>
              </Pressable>
            ))}
            {!d.biz.length ? <Card><Empty text="Активних клієнтів ще нема." /></Card> : null}
          </View>

          {/* Борги */}
          {d.debts.length ? (
            <>
              <Section title="Борги" />
              <Card>
                {d.debts.map((x, i) => (
                  <View key={x.id} style={[s.debt, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                    <Text style={{ color: t.text, fontSize: 16, flex: 1 }}>{x.client}</Text>
                    <Text style={{ color: t.bad, fontSize: 16, fontWeight: '600' }}>{x.amount}</Text>
                    <Text style={{ color: t.dim, fontSize: 13, width: 70, textAlign: 'right' }}>{x.days} дн.</Text>
                  </View>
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

function Stat({ l, v, c }: { l: string; v: string | number; c?: string }) {
  const t = useTheme();
  return (
    <View style={s.stat}>
      <Text style={{ color: t.dim, fontSize: 13 }}>{l}</Text>
      <Text style={{ color: c ?? t.text, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{v}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  chatBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, marginTop: 14 },
  page: { padding: 16, paddingBottom: 180 },
  kicker: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, fontWeight: '600' },
  gear: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5, marginTop: 2 },
  imp: { flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center' },
  impN: { width: 24, height: 24, borderRadius: 12, overflow: 'hidden', textAlign: 'center', lineHeight: 24, fontWeight: '700', fontSize: 13 },
  impT: { flex: 1, fontSize: 16, lineHeight: 21 },
  kpis: { flexDirection: 'row', gap: 10, marginTop: 14 },
  kpi: { padding: 12, gap: 2 },
  kpiN: { fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  cf: { padding: 14, gap: 4 },
  cfB: { flexDirection: 'row', gap: 10, marginTop: 8 },
  cfBtn: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  money: { flexDirection: 'row', flexWrap: 'wrap', padding: 6 },
  moneyI: { width: '50%', padding: 8, gap: 2 },
  moneyV: { fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  bizN: { fontSize: 17, fontWeight: '700' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  stat: { width: '50%', gap: 1 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  debt: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 },
});
