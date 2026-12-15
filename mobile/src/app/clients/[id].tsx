// Картка клієнта: що горить, ★ метрика, реклама, продажі, гроші, задачі (з додаванням), історія, «про клієнта», Джері.
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { ActionSheetIOS, Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card, Empty, Pill, Section, TaskRow, dueLabel, type Task } from '@/components/ui';
import { api, useData } from '@/lib/api';
import { KINDS, kindOf } from '@/lib/kinds';
import { Logo } from '@/components/Logo';
import { sharePrompt } from '@/lib/sharePrompt';
import { tone, useTheme } from '@/lib/theme';

type Ads = { today: number; leads7: number; leadsD: number | null; leadsTone: string; cpl: string | null; cplD: number | null; cplTone: string; spend7: string; clicks7: number; synced: string | null };
type Client = {
  id: number; name: string; niche: string; kind: string; logo: string | null; status: string; statusUa: string; earn: string; owner: string; city: string; phone: string; email: string;
  flags: { text: string; level: string; reason: string }[]; errors?: { id: number; text: string; app: string; who: string }[]; main: { text: string; tone: string; title: string } | null;
  nextStep: string | null; nextStepAt: string | null; needs: string; myVision: string; clientVision: string; notes: string; memory: string;
  ads: Ads | null; crm: { leads: number; sales: number } | null; money: { received: string; debt: string | null };
  payments: { id: number; amount: string; due: string; note: string }[];
  tasks: Task[]; done: Task[]; work: { id: number; at: string; what: string; result: string }[];
};
const arrow = (d: number | null) => (d == null ? '' : ` ${d > 0 ? '↑' : d < 0 ? '↓' : ''}${Math.abs(d)}%`);
const ua = (d: string) => d.split('-').reverse().slice(0, 2).join('.');
const kyivDay = (plus: number) => new Date(Date.now() + 2 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10);

export default function ClientCard() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, setData, error, refreshing, reload } = useData<{ client: Client }>(`/api/mobile/clients/${id}`);
  const c = data?.client;
  const [title, setTitle] = useState('');
  const [more, setMore] = useState(false);

  const toggle = async (task: Task) => {
    const status = task.status === 'done' ? 'todo' : 'done';
    setData((x) => x && { client: { ...x.client, tasks: x.client.tasks.map((f) => (f.id === task.id ? { ...f, status } : f)) } });
    await api('/api/mobile/tasks', { method: 'PATCH', body: { id: task.id, status } }).catch((e) => Alert.alert('Не вийшло', String(e.message)));
  };
  // Категорія: клієнт / партнер / свій проєкт — тапом, одразу зберігається.
  const setKind = async (kind: string) => {
    if (!c || c.kind === kind) return;
    Haptics.selectionAsync();
    setData((x) => x && { client: { ...x.client, kind } });
    await api('/api/mobile/clients/' + c.id, { method: 'PATCH', body: { kind } }).catch((e) => { Alert.alert('Не вийшло', String(e.message)); reload(); });
  };
  const pickKind = () => {
    if (!c) return;
    const opts = KINDS.filter((k) => k.k !== 'personal');
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Що це?', options: [...opts.map((k) => k.one), 'Скасувати'], cancelButtonIndex: opts.length },
      (i) => { if (i < opts.length) setKind(opts[i].k); },
    );
  };
  const add = async () => {
    if (!title.trim()) return;
    try {
      await api('/api/mobile/tasks', { method: 'POST', body: { title: title.trim(), client_id: Number(id), due_date: kyivDay(0) } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTitle(''); reload();
    } catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
  };

  return (
    <>
      <Stack.Screen options={{ title: c?.name ?? '' }} />
      <ScrollView style={{ backgroundColor: t.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.page} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} />}>
        {!c ? <Text style={{ color: error ? t.bad : t.dim, marginTop: 60, textAlign: 'center' }}>{error ?? 'Завантажую…'}</Text> : (
          <>
            <Card style={s.head}>
              <Logo name={c.name} kind={c.kind} logo={c.logo} size={64} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[s.h1, { color: t.text }]} numberOfLines={2}>{c.name}</Text>
                {c.niche || c.city ? (
                  <Text style={{ color: t.dim, fontSize: 14 }} numberOfLines={2}>{[c.niche, c.city].filter(Boolean).join(' · ')}</Text>
                ) : null}
                <View style={s.kinds}>
                  <Pressable onPress={pickKind} hitSlop={8} style={[s.kind, { backgroundColor: kindOf(c.kind).color }]}>
                    <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>{kindOf(c.kind).one}</Text>
                    <SymbolView name="chevron.down" size={10} tintColor="#fff" />
                  </Pressable>
                  {c.statusUa && c.status !== 'active' ? (
                    <View style={[s.kind, { backgroundColor: t.chip }]}><Text style={{ color: t.dim, fontSize: 13 }}>{c.statusUa}</Text></View>
                  ) : null}
                </View>
              </View>
            </Card>

            <View style={s.btns}>
              <Btn icon="sparkles" text="Джері" onPress={() => router.navigate({ pathname: '/jerry', params: { client: String(c.id) } })} />
              <Btn icon="text.bubble" text="Що нового" onPress={() => sharePrompt('update', c.id)} />
              {c.phone ? <Btn icon="phone.fill" text="Дзвінок" onPress={() => Linking.openURL(`tel:${c.phone.replace(/[^\d+]/g, '')}`)} /> : null}
              {c.phone ? <Btn icon="paperplane.fill" text="Telegram" onPress={() => Linking.openURL(`https://t.me/+${c.phone.replace(/\D/g, '')}`)} /> : null}
              {c.email ? <Btn icon="envelope.fill" text="Пошта" onPress={() => Linking.openURL(`mailto:${c.email}`)} /> : null}
            </View>

            {c.main ? (
              <Card style={{ padding: 14, marginTop: 14, gap: 2 }}>
                <Text style={{ color: t.dim, fontSize: 13 }}>★ {c.main.title}</Text>
                <Text style={{ color: tone(t, c.main.tone), fontSize: 18, fontWeight: '700' }}>{c.main.text}</Text>
              </Card>
            ) : null}

            {c.flags.length ? (
              <Card style={{ marginTop: 12 }}>
                {c.flags.map((f, i) => (
                  <Pressable key={f.text} onPress={() => f.reason && Alert.alert(f.text, f.reason)} style={[s.flag, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                    <SymbolView name={f.level === 'bad' ? 'exclamationmark.circle.fill' : 'exclamationmark.triangle.fill'} size={18} tintColor={f.level === 'bad' ? t.bad : t.warn} />
                    <Text style={{ color: t.text, fontSize: 15, flex: 1 }}>{f.text}</Text>
                    {f.reason ? <SymbolView name="info.circle" size={16} tintColor={t.dim} /> : null}
                  </Pressable>
                ))}
              </Card>
            ) : null}

            {c.errors?.length ? (
              <Card style={{ marginTop: 12 }}>
                {c.errors.map((e, i) => (
                  <View key={e.id} style={[s.flag, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                    <SymbolView name={e.who === 'you' ? 'wrench.adjustable.fill' : 'gearshape.2'} size={17} tintColor={e.who === 'you' ? t.bad : t.dim} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: t.text, fontSize: 15 }}>{e.text}</Text>
                      <Text style={{ color: t.dim, fontSize: 13 }}>{e.app} · {e.who === 'you' ? 'треба тобі, є задача' : 'лагодиться само'}</Text>
                    </View>
                  </View>
                ))}
              </Card>
            ) : null}

            {c.nextStep ? (
              <Card style={{ padding: 14, marginTop: 12, gap: 2 }}>
                <Text style={{ color: t.dim, fontSize: 13 }}>Наступний крок{c.nextStepAt ? ` · до ${ua(c.nextStepAt)}` : ''}</Text>
                <Text style={{ color: t.text, fontSize: 16 }}>{c.nextStep}</Text>
              </Card>
            ) : null}

            {c.ads || c.crm ? (
              <>
                <Section title="Цифри" right={c.ads?.synced ? `Meta ${c.ads.synced.slice(11, 16)}` : undefined} />
                <Card style={s.grid}>
                  {c.ads ? (
                    <>
                      <Stat l="ліди сьогодні" v={c.ads.today} />
                      <Stat l="ліди 7 дн." v={`${c.ads.leads7}${arrow(c.ads.leadsD)}`} c={tone(t, c.ads.leadsTone)} />
                      <Stat l="ціна ліда" v={`${c.ads.cpl ?? '—'}${arrow(c.ads.cplD)}`} c={tone(t, c.ads.cplTone)} />
                      <Stat l="реклама 7 дн." v={c.ads.spend7} />
                    </>
                  ) : null}
                  {c.crm ? (
                    <>
                      <Stat l="ліди CRM 30 дн." v={c.crm.leads} />
                      <Stat l="продажі 30 дн." v={c.crm.sales} />
                    </>
                  ) : null}
                </Card>
              </>
            ) : null}

            <Section title="Гроші" />
            <Card style={s.grid}>
              <Stat l="оплачено цього місяця" v={c.money.received} c={t.ok} />
              <Stat l="борг" v={c.money.debt ?? '—'} c={c.money.debt ? t.bad : undefined} />
              {c.payments.map((p) => (
                <View key={p.id} style={[s.pay, { borderTopColor: t.line }]}>
                  <Text style={{ color: t.text, fontSize: 15, flex: 1 }}>{p.note || 'Рахунок'}</Text>
                  <Text style={{ color: dueLabel(p.due, null)?.late ? t.bad : t.text, fontSize: 15, fontWeight: '600' }}>{p.amount}</Text>
                  <Text style={{ color: t.dim, fontSize: 13, width: 54, textAlign: 'right' }}>{ua(p.due)}</Text>
                </View>
              ))}
            </Card>

            <Section title="Задачі" right={`${c.tasks.length}`} />
            <Card>
              <View style={[s.addRow, c.tasks.length > 0 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
                <SymbolView name="plus.circle.fill" size={22} tintColor={t.dim} />
                <TextInput value={title} onChangeText={setTitle} onSubmitEditing={add} returnKeyType="done" placeholder="Нова задача на сьогодні" placeholderTextColor={t.dim} style={{ flex: 1, fontSize: 16, color: t.text }} />
              </View>
              {c.tasks.length ? c.tasks.map((x, i) => <TaskRow key={x.id} task={x} onToggle={toggle} onChange={reload} last={i === c.tasks.length - 1} />) : <Empty text="Відкритих задач нема." />}
            </Card>

            {c.work.length || c.done.length ? (
              <>
                <Section title="Історія" />
                <Card>
                  {c.work.map((w, i) => (
                    <View key={w.id} style={[s.work, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                      <Text style={{ color: t.dim, fontSize: 13, width: 44 }}>{ua(w.at)}</Text>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ color: t.text, fontSize: 15 }}>{w.what}</Text>
                        {w.result ? <Text style={{ color: t.dim, fontSize: 14 }}>→ {w.result}</Text> : null}
                      </View>
                    </View>
                  ))}
                  {!c.work.length ? <Empty text="Історії робіт ще нема." /> : null}
                </Card>
              </>
            ) : null}

            {[c.memory, c.needs, c.myVision, c.clientVision, c.notes, c.owner].some(Boolean) ? (
              <>
                <Pressable onPress={() => setMore((m) => !m)}><Section title="Про клієнта" right={more ? 'сховати' : 'показати'} /></Pressable>
                {more ? (
                  <Card style={{ padding: 14, gap: 14 }}>
                    <Block l="Контакт" v={[c.owner, c.phone, c.email].filter(Boolean).join(' · ')} />
                    <Block l="Памʼять Джері" v={c.memory} />
                    <Block l="Потреби" v={c.needs} />
                    <Block l="Моє бачення" v={c.myVision} />
                    <Block l="Бачення клієнта" v={c.clientVision} />
                    <Block l="Нотатки" v={c.notes} />
                  </Card>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </>
  );
}

function Btn({ icon, text, onPress }: { icon: string; text: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => { Haptics.selectionAsync(); onPress(); }} style={[s.btn, { backgroundColor: t.card, borderColor: t.line }]}>
      <SymbolView name={icon as never} size={20} tintColor={t.accent} />
      <Text style={{ color: t.text, fontSize: 13 }}>{text}</Text>
    </Pressable>
  );
}
function Stat({ l, v, c }: { l: string; v: string | number; c?: string }) {
  const t = useTheme();
  return <View style={s.stat}><Text style={{ color: t.dim, fontSize: 13 }}>{l}</Text><Text style={{ color: c ?? t.text, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{v}</Text></View>;
}
function Block({ l, v }: { l: string; v: string }): ReactNode {
  const t = useTheme();
  if (!v) return null;
  return <View style={{ gap: 3 }}><Text style={{ color: t.dim, fontSize: 13 }}>{l}</Text><Text selectable style={{ color: t.text, fontSize: 15, lineHeight: 21 }}>{v}</Text></View>;
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  kinds: { flexDirection: 'row', gap: 6, marginTop: 2 },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  page: { padding: 16, paddingTop: 4, paddingBottom: 110 },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  btns: { flexDirection: 'row', gap: 8, marginTop: 14 },
  btn: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 6 },
  stat: { width: '50%', padding: 8, gap: 1 },
  pay: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  work: { flexDirection: 'row', gap: 10, padding: 14 },
});
