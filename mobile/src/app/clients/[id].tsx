// Картка проєкту. Шапка (лого, назва, категорія) + дії (Джері, дзвінок, Telegram, пошта) + розділи:
// Огляд · Задачі · Гроші · Прогрес · Техніка · Нотатки · Історія · Джері. Дані: /api/mobile/clients/[id].
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card, Chip, ChipRow, Empty, ErrorBar, Group, Loading, Row, Screen, Sep, Stat, Tag, TaskRow, dueLabel, type Task } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { api, useData } from '@/lib/api';
import { tasksChanged, useOnTasksChanged } from '@/lib/events';
import { KINDS, kindOf } from '@/lib/kinds';
import { sharePrompt } from '@/lib/sharePrompt';
import { kyivDay, mins } from '@/lib/taskOps';
import { R, SP, TYPE, tone, useTheme } from '@/lib/theme';

type Ads = { today: number; leads7: number; leadsD: number | null; leadsTone: string; cpl: string | null; cplD: number | null; cplTone: string; spend7: string; clicks7: number; synced: string | null };
type Client = {
  id: number; name: string; niche: string; kind: string; logo: string | null; status: string; statusUa: string; earn: string; owner: string; city: string; phone: string; email: string;
  flags: { text: string; level: string; reason: string }[]; errors?: { id: number; text: string; app: string; who: string }[]; main: { text: string; tone: string; title: string } | null;
  nextStep: string | null; nextStepAt: string | null; needs: string; myVision: string; clientVision: string; notes: string; memory: string;
  ads: Ads | null; crm: { leads: number; sales: number } | null; money: { received: string; debt: string | null };
  payments: { id: number; amount: string; due: string; note: string }[];
  progress?: { done: number; minutes: number; open: number; total: number };
  tasks: Task[]; done: Task[]; work: { id: number; at: string; what: string; result: string }[];
  chat?: { id: number; role: string; text: string; at: string }[];
};
type Tab = 'overview' | 'tasks' | 'money' | 'progress' | 'tech' | 'notes' | 'history' | 'jerry';
const TABS: { k: Tab; l: string }[] = [
  { k: 'overview', l: 'Огляд' }, { k: 'tasks', l: 'Задачі' }, { k: 'money', l: 'Гроші' }, { k: 'progress', l: 'Прогрес' },
  { k: 'tech', l: 'Техніка' }, { k: 'notes', l: 'Нотатки' }, { k: 'history', l: 'Історія' }, { k: 'jerry', l: 'Джері' },
];
const arrow = (d: number | null) => (d == null ? '' : ` ${d > 0 ? '↑' : d < 0 ? '↓' : ''}${Math.abs(d)}%`);
const ua = (d: string) => d.slice(0, 10).split('-').reverse().slice(0, 2).join('.');

export default function ProjectCard() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, setData, error, refreshing, reload } = useData<{ client: Client }>(`/api/mobile/clients/${id}`);
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));
  const c = data?.client;
  const [tab, setTab] = useState<Tab>('overview');

  const pickKind = () => {
    if (!c) return;
    const opts = KINDS.filter((k) => k.k !== 'personal');
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Що це?', options: [...opts.map((k) => k.one), 'Скасувати'], cancelButtonIndex: opts.length }, async (i) => {
      if (i >= opts.length || opts[i].k === c.kind) return;
      Haptics.selectionAsync();
      setData((x) => x && { client: { ...x.client, kind: opts[i].k } });
      await api('/api/mobile/clients/' + c.id, { method: 'PATCH', body: { kind: opts[i].k } }).catch((e) => { Alert.alert('Не вийшло', String(e.message)); reload(); });
    });
  };
  const jerry = () => router.navigate({ pathname: '/jerry', params: { client: String(c?.id ?? '') } });

  return (
    <>
      <Stack.Screen options={{ title: c?.name.replace(/^Тест:\s*/, '') ?? '' }} />
      <Screen refreshing={refreshing} onRefresh={() => reload(true)} style={{ paddingTop: SP.xs }}>
        <ErrorBar error={error} hasData={!!c} onRetry={() => reload(true)} />
        {!c ? (error ? null : <Loading />) : (
          <>
            {/* Шапка */}
            <View style={s.head}>
              <Logo name={c.name} kind={c.kind} logo={c.logo} size={56} />
              <View style={{ flex: 1, gap: SP.xs }}>
                <Text style={[TYPE.title, { color: t.text }]} numberOfLines={2}>{c.name.replace(/^Тест:\s*/, '')}</Text>
                {c.niche || c.city ? <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={1}>{[c.niche, c.city].filter(Boolean).join(' · ')}</Text> : null}
                <View style={{ flexDirection: 'row', gap: SP.xs }}>
                  <Pressable onPress={pickKind} hitSlop={8} accessibilityRole="button" accessibilityLabel="Змінити категорію">
                    <Tag text={kindOf(c.kind).one} icon="chevron.down" color={kindOf(c.kind).color} />
                  </Pressable>
                  {c.status !== 'active' ? <Tag text={c.statusUa} icon="pause.circle" color={t.warn} /> : null}
                </View>
              </View>
            </View>

            {/* Дії */}
            <View style={s.acts}>
              <Act icon="sparkles" text="Джері" onPress={jerry} />
              <Act icon="text.bubble" text="Що нового" onPress={() => sharePrompt('update', c.id)} />
              {c.phone ? <Act icon="phone.fill" text="Дзвінок" onPress={() => Linking.openURL(`tel:${c.phone.replace(/[^\d+]/g, '')}`)} /> : null}
              {c.phone ? <Act icon="paperplane.fill" text="Telegram" onPress={() => Linking.openURL(`https://t.me/+${c.phone.replace(/\D/g, '')}`)} /> : null}
              {c.email ? <Act icon="envelope.fill" text="Пошта" onPress={() => Linking.openURL(`mailto:${c.email}`)} /> : null}
            </View>

            <ChipRow>
              {TABS.map((x) => <Chip key={x.k} text={x.l + badge(c, x.k)} on={tab === x.k} onPress={() => setTab(x.k)} />)}
            </ChipRow>

            {tab === 'overview' ? <Overview c={c} go={setTab} /> : null}
            {tab === 'tasks' ? <Tasks c={c} /> : null}
            {tab === 'money' ? <Money c={c} /> : null}
            {tab === 'progress' ? <Progress c={c} /> : null}
            {tab === 'tech' ? <Tech c={c} /> : null}
            {tab === 'notes' ? <Notes c={c} /> : null}
            {tab === 'history' ? <History c={c} /> : null}
            {tab === 'jerry' ? <Dialogs c={c} open={jerry} /> : null}
          </>
        )}
      </Screen>
    </>
  );
}

// Лічильник на вкладці — лише там, де є що робити.
function badge(c: Client, k: Tab) {
  if (k === 'tasks' && c.tasks.length) return ` ${c.tasks.length}`;
  if (k === 'tech' && c.errors?.length) return ` ${c.errors.length}`;
  return '';
}

function Overview({ c, go }: { c: Client; go: (t: Tab) => void }) {
  const t = useTheme();
  const top = c.tasks.slice(0, 3);
  const flags = c.flags.filter((f) => f.level === 'bad' || f.level === 'warn');
  return (
    <>
      {c.main ? (
        <Card style={{ padding: SP.l, marginTop: SP.l, gap: 2 }}>
          <Text style={[TYPE.foot, { color: t.dim }]}>{c.main.title}</Text>
          <Text style={[TYPE.title, { color: tone(t, c.main.tone) }]}>{c.main.text}</Text>
        </Card>
      ) : null}
      <Group title="Потребує уваги" tint={t.bad}>
        {flags.length ? flags.map((f, i) => (
          <Row key={f.text} first={i === 0} icon={f.level === 'bad' ? 'exclamationmark.circle.fill' : 'exclamationmark.triangle.fill'} iconColor={f.level === 'bad' ? t.bad : t.warn}
            title={f.text} sub={f.reason || undefined} numberOfLines={2} chevron={false} />
        )) : null}
      </Group>
      {c.nextStep ? (
        <Group title="Наступний крок">
          <Row first icon="arrow.right.circle.fill" iconColor={t.accent} title={c.nextStep} numberOfLines={3} sub={c.nextStepAt ? `до ${ua(c.nextStepAt)}` : undefined} chevron={false} />
        </Group>
      ) : null}
      {top.length ? (
        <Group title="Задачі" count={c.tasks.length} action={c.tasks.length > 3 ? 'Усі' : undefined} onAction={() => go('tasks')}>
          {top.map((x, i) => <TaskRow key={x.id} task={x} first={i === 0} hideProject />)}
        </Group>
      ) : null}
      {c.ads || c.crm ? <Numbers c={c} /> : null}
    </>
  );
}

function Numbers({ c }: { c: Client }) {
  const t = useTheme();
  return (
    <Group title="Цифри" count={c.ads?.synced ? `Meta ${c.ads.synced.slice(11, 16)}` : undefined}>
      {c.ads ? (
        <>
          <Row first icon="person.badge.plus" iconColor={t.ok} title="Ліди сьогодні" value={String(c.ads.today)} chevron={false} />
          <Row icon="chart.line.uptrend.xyaxis" iconColor={t.accent} title="Ліди за 7 днів" value={`${c.ads.leads7}${arrow(c.ads.leadsD)}`} valueColor={c.ads.leadsTone ? tone(t, c.ads.leadsTone) : undefined} chevron={false} />
          <Row icon="tag" iconColor={t.accent} title="Ціна ліда" value={`${c.ads.cpl ?? '—'}${arrow(c.ads.cplD)}`} valueColor={c.ads.cplTone ? tone(t, c.ads.cplTone) : undefined} chevron={false} />
          <Row icon="megaphone" iconColor={t.dim} title="Реклама за 7 днів" value={c.ads.spend7} chevron={false} />
        </>
      ) : null}
      {c.crm ? (
        <>
          <Row first={!c.ads} icon="tray.full" iconColor={t.dim} title="Ліди в CRM, 30 днів" value={String(c.crm.leads)} chevron={false} />
          <Row icon="cart" iconColor={t.ok} title="Продажі, 30 днів" value={String(c.crm.sales)} chevron={false} />
        </>
      ) : null}
    </Group>
  );
}

function Tasks({ c }: { c: Client }) {
  const t = useTheme();
  const [title, setTitle] = useState('');
  const [showDone, setShowDone] = useState(false);
  const add = async () => {
    if (!title.trim()) return;
    try {
      await api('/api/mobile/tasks', { method: 'POST', body: { title: title.trim(), client_id: c.id, due_date: kyivDay(0) } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTitle(''); tasksChanged();
    } catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
  };
  return (
    <>
      <Card style={{ marginTop: SP.l }}>
        <View style={s.addRow}>
          <SymbolView name="plus.circle.fill" size={22} tintColor={t.accent} />
          <TextInput value={title} onChangeText={setTitle} onSubmitEditing={add} returnKeyType="done" placeholder="Нова задача на сьогодні" placeholderTextColor={t.dim} style={[TYPE.body, { flex: 1, color: t.text }]} />
        </View>
      </Card>
      <Group title="Відкриті" count={c.tasks.length}>
        {c.tasks.length ? c.tasks.map((x, i) => <TaskRow key={x.id} task={x} first={i === 0} hideProject />) : null}
      </Group>
      {!c.tasks.length ? <Empty text="Відкритих задач нема." icon="checkmark.circle" /> : null}
      {c.done.length ? (
        <Group title="Виконані" count={c.done.length} action={showDone ? 'Сховати' : 'Показати'} onAction={() => setShowDone((v) => !v)}>
          {showDone ? c.done.map((x, i) => <TaskRow key={x.id} task={x} first={i === 0} hideProject swipe={false} />) : <Row first title={`Закрито останніх: ${c.done.length}`} chevron={false} />}
        </Group>
      ) : null}
    </>
  );
}

function Money({ c }: { c: Client }) {
  const t = useTheme();
  return (
    <>
      <View style={s.stats}>
        <Stat n={c.money.received} l="оплачено за місяць" color={t.ok} />
        <Stat n={c.money.debt ?? '0'} l="борг" color={c.money.debt ? t.bad : undefined} />
      </View>
      {c.earn ? <Group title="Умови"><Row first icon="banknote" iconColor={t.dim} title={c.earn} numberOfLines={3} chevron={false} /></Group> : null}
      <Group title="Очікувані оплати" count={c.payments.length || undefined}>
        {c.payments.length ? c.payments.map((p, i) => {
          const late = dueLabel(p.due, null)?.late;
          return <Row key={p.id} first={i === 0} icon={late ? 'exclamationmark.circle.fill' : 'calendar'} iconColor={late ? t.bad : t.dim} title={p.note || 'Рахунок'}
            sub={late ? `прострочено · ${ua(p.due)}` : ua(p.due)} value={p.amount} valueColor={late ? t.bad : t.text} chevron={false} />;
        }) : null}
      </Group>
      {!c.payments.length ? <Empty text="Відкритих рахунків нема." icon="checkmark.circle" /> : null}
    </>
  );
}

function Progress({ c }: { c: Client }) {
  const t = useTheme();
  const p = c.progress ?? { done: 0, minutes: 0, open: c.tasks.length, total: 0 };
  return (
    <>
      <View style={s.stats}>
        <Stat n={p.done} l="закрито за 30 дн." color={p.done ? t.ok : undefined} />
        <Stat n={p.minutes ? mins(p.minutes) : '—'} l="часу витрачено" />
        <Stat n={p.open} l="відкрито" />
      </View>
      <Group title="Останні закриті">
        {c.done.length ? c.done.map((x, i) => <TaskRow key={x.id} task={x} first={i === 0} hideProject swipe={false} />) : null}
      </Group>
      {!c.done.length ? <Empty text="Ще нічого не закрито." icon="flag" /> : null}
    </>
  );
}

function Tech({ c }: { c: Client }) {
  const t = useTheme();
  const errs = c.errors ?? [];
  const mine = errs.filter((e) => e.who === 'you'), auto = errs.filter((e) => e.who !== 'you');
  return (
    <>
      <Group title="Потрібна дія" tint={t.bad} count={mine.length || undefined}>
        {mine.length ? mine.map((e, i) => <Row key={e.id} first={i === 0} icon="wrench.adjustable.fill" iconColor={t.bad} title={e.text} sub={`${e.app} · для тебе створено задачу`} numberOfLines={2} chevron={false} />) : null}
      </Group>
      <Group title="Під наглядом" count={auto.length || undefined}>
        {auto.length ? auto.map((e, i) => <Row key={e.id} first={i === 0} icon="eye" iconColor={t.dim} title={e.text} sub={`${e.app} · Claude розбирається`} numberOfLines={2} chevron={false} />) : null}
      </Group>
      {c.ads?.synced ? <Group title="Синхронізація"><Row first icon="arrow.triangle.2.circlepath" iconColor={t.dim} title="Meta" value={`${ua(c.ads.synced)} ${c.ads.synced.slice(11, 16)}`} chevron={false} /></Group> : null}
      {!errs.length ? <Empty text="Технічних проблем нема." icon="checkmark.shield" /> : null}
      <Group title="Усі помилки"><Row first icon="list.bullet.rectangle" iconColor={t.dim} title="Журнал помилок" onPress={() => router.navigate('/menu/errors')} /></Group>
    </>
  );
}

function Notes({ c }: { c: Client }) {
  const items = [
    { l: 'Контакт', v: [c.owner, c.phone, c.email].filter(Boolean).join(' · ') },
    { l: 'Памʼять Джері', v: c.memory }, { l: 'Потреби', v: c.needs }, { l: 'Моє бачення', v: c.myVision },
    { l: 'Бачення клієнта', v: c.clientVision }, { l: 'Нотатки', v: c.notes },
  ].filter((x) => x.v);
  if (!items.length) return <Empty text="Нотаток нема. Розкажи Джері — він запише." icon="note.text" />;
  return <>{items.map((x) => <Block key={x.l} l={x.l} v={x.v} />)}</>;
}
function Block({ l, v }: { l: string; v: string }) {
  const t = useTheme();
  return (
    <Group title={l}>
      <Text selectable style={[TYPE.sub, { color: t.text, lineHeight: 21, padding: SP.l }]}>{v}</Text>
    </Group>
  );
}

function History({ c }: { c: Client }) {
  const t = useTheme();
  if (!c.work.length) return <Empty text="Історії робіт ще нема." icon="clock" />;
  return (
    <Group title="Що зроблено" count={c.work.length}>
      {c.work.map((w, i) => (
        <View key={w.id}>
          {i > 0 ? <Sep inset={SP.l + 48} /> : null}
          <View style={s.work}>
            <Text style={[TYPE.foot, { color: t.dim, width: 40, fontVariant: ['tabular-nums'] }]}>{ua(w.at)}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPE.sub, { color: t.text }]}>{w.what}</Text>
              {w.result ? <Text style={[TYPE.foot, { color: t.dim }]}>→ {w.result}</Text> : null}
            </View>
          </View>
        </View>
      ))}
    </Group>
  );
}

function Dialogs({ c, open }: { c: Client; open: () => void }) {
  const t = useTheme();
  const chat = c.chat ?? [];
  return (
    <>
      <Pressable onPress={open} style={({ pressed }) => [s.jerryBtn, { backgroundColor: t.accent }, pressed && { opacity: 0.8 }]}>
        <SymbolView name="sparkles" size={18} tintColor={t.onAccent} />
        <Text style={[TYPE.headline, { color: t.onAccent }]}>Відкрити діалог з Джері</Text>
      </Pressable>
      <Group title="Останні повідомлення">
        {chat.length ? chat.slice().reverse().map((m, i) => (
          <Row key={m.id} first={i === 0} icon={m.role === 'user' ? 'person.fill' : 'sparkles'} iconColor={m.role === 'user' ? t.dim : t.accent}
            title={m.text} sub={`${ua(m.at)} ${m.at.slice(11, 16)}`} numberOfLines={3} onPress={open} />
        )) : null}
      </Group>
      {!chat.length ? <Empty text="З Джері про цей проєкт ще не говорили." icon="bubble.left.and.bubble.right" /> : null}
    </>
  );
}

function Act({ icon, text, onPress }: { icon: SFSymbol; text: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={text} onPress={() => { Haptics.selectionAsync(); onPress(); }}
      style={({ pressed }) => [s.act, { backgroundColor: t.card }, pressed && { opacity: 0.7 }]}>
      <SymbolView name={icon} size={19} tintColor={t.accent} />
      <Text style={[TYPE.cap, { color: t.text }]} numberOfLines={1}>{text}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: SP.l, paddingVertical: SP.s },
  acts: { flexDirection: 'row', gap: SP.s, marginTop: SP.m },
  act: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SP.xs, minHeight: 56, borderRadius: R.card },
  stats: { flexDirection: 'row', gap: SP.s, marginTop: SP.l },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.l, minHeight: 52 },
  work: { flexDirection: 'row', gap: SP.s, padding: SP.l },
  jerryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SP.s, minHeight: 48, borderRadius: R.card, marginTop: SP.l },
});
