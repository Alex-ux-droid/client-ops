// Картка проєкту (19.12, Саша: «в апці клієнт пустий, а у великій системі є все»).
// Шапка: лого, назва, категорія, дзвінок/Telegram. Під нею — головна метрика (темний блок).
// 4 вкладки: Реклама (Meta: витрати, ліди по днях, кампанії, оголошення) · Ліди (хто прийшов і чи звʼязались)
// · Задачі · Гроші. Дані: /api/mobile/clients/[id] (поля adsTab / leadsTab / paid — нові, старі не чіпаємо).
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { type ReactNode, useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card, Empty, ErrorBar, Group, IconBtn, Row, Screen, Segmented, Sep, Stat, Tag, TaskRow, dueLabel, type Task } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { Appear, SkeletonList } from '@/components/motion';
import { api, useData } from '@/lib/api';
import { tasksChanged, useOnTasksChanged } from '@/lib/events';
import { KINDS, kindOf } from '@/lib/kinds';
import { kyivDay } from '@/lib/taskOps';
import { R, SP, TYPE, tone, useTheme } from '@/lib/theme';

type AdsTab = {
  spend7: string; spendD: number | null; leads7: number; leadsD: number | null; cpl: string | null; cplD: number | null; clicks7: number; ctr: number | null;
  days: { d: string; leads: number; spend: number }[];
  campaigns: { id: string; name: string; on: boolean; spend: string; leads: number; cpl: string | null; budget: string | null }[];
  ads: { id: string; name: string; on: boolean; img: string | null; spend: string; leads: number; cpl: string | null; problem: string | null }[];
  synced: string | null; accountIssue: string | null;
};
type LeadsTab = {
  week: number; month: number; taken: number; bad: number;
  crm: { leads: number; sales: number; speedMin: number | null; noContactPct: number | null; conv: number | null; byStatus: { l: string; n: number }[] } | null;
  items: { id: string; name: string; phone: string; at: string; from: string; status: string; tone: 'ok' | 'bad' | '' }[];
};
type Client = {
  id: number; name: string; niche: string; kind: string; logo: string | null; status: string; statusUa: string; earn: string; city: string; phone: string; email: string;
  flags: { text: string; level: string; reason: string }[]; main: { text: string; tone: string; title: string } | null;
  nextStep: string | null; nextStepAt: string | null;
  money: { received: string; debt: string | null };
  payments: { id: number; amount: string; due: string; note: string }[];
  paid?: { id: number; amount: string; at: string; note: string }[];
  adsTab?: AdsTab | null; leadsTab?: LeadsTab | null;
  tasks: Task[]; done: Task[]; work: { id: number; at: string; what: string; result: string }[];
};
type Tab = 'ads' | 'leads' | 'tasks' | 'money';
const ua = (d: string) => d.slice(0, 10).split('-').reverse().slice(0, 2).join('.');
const clean = (n: string) => n.replace(/^Тест:\s*/, '');
/** Зміна до попередніх 7 днів: «↑12%». good = чи зростання — добре (для ціни ліда — ні). */
function Delta({ d, good = true }: { d: number | null; good?: boolean }) {
  const t = useTheme();
  if (d == null || d === 0) return null;
  const better = d > 0 === good;
  return <Text style={[TYPE.foot, { color: Math.abs(d) < 10 ? t.dim : better ? t.ok : t.bad, fontWeight: '600' }]}>{`${d > 0 ? '↑' : '↓'}${Math.abs(d)}%`}</Text>;
}

export default function ProjectCard() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, setData, error, refreshing, reload } = useData<{ client: Client }>(`/api/mobile/clients/${id}`);
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));
  const c = data?.client;
  const [picked, setTab] = useState<Tab | null>(null);
  // Перша вкладка — де є дані: реклама → ліди → задачі.
  const tab: Tab = picked ?? (c?.adsTab ? 'ads' : c?.leadsTab ? 'leads' : 'tasks');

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
  // Борг тут не показуємо (21.12, Саша): уся дебіторка — Профіль → Фінанси; у картці лише вкладка «Гроші».
  const hot = c?.flags.filter((f) => f.level === 'bad' && !/борг/i.test(f.text)) ?? [];

  return (
    <>
      <Stack.Screen options={{ title: c ? clean(c.name) : '' }} />
      <Screen refreshing={refreshing} onRefresh={() => reload(true)} style={{ paddingTop: SP.xs }}>
        <ErrorBar error={error} hasData={!!c} onRetry={() => reload(true)} />
        {!c ? (error ? null : <SkeletonList />) : (
          <>
            {/* Шапка: лого, назва, категорія; звʼязок — маленькими кнопками справа */}
            <View style={s.head}>
              <Logo name={c.name} kind={c.kind} logo={c.logo} size={52} />
              <View style={{ flex: 1, gap: SP.xs }}>
                <Text style={[TYPE.title, { color: t.text }]} numberOfLines={2}>{clean(c.name)}</Text>
                <View style={{ flexDirection: 'row', gap: SP.xs, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Pressable onPress={pickKind} hitSlop={8} accessibilityRole="button" accessibilityLabel="Змінити категорію">
                    <Tag text={kindOf(c.kind).one} icon="chevron.down" />
                  </Pressable>
                  {c.status !== 'active' ? <Tag text={c.statusUa} icon="pause.circle" /> : null}
                  {c.niche || c.city ? <Text style={[TYPE.foot, { color: t.dim, flexShrink: 1 }]} numberOfLines={1}>{[c.niche, c.city].filter(Boolean).join(' · ')}</Text> : null}
                </View>
              </View>
              {c.phone ? <IconBtn icon="phone.fill" label="Дзвінок" onPress={() => Linking.openURL(`tel:${c.phone.replace(/[^\d+]/g, '')}`)} /> : null}
              {c.phone ? <IconBtn icon="paperplane.fill" label="Telegram" onPress={() => Linking.openURL(`https://t.me/+${c.phone.replace(/\D/g, '')}`)} /> : null}
            </View>

            {/* Головна метрика */}
            {c.main ? (
              <Card style={{ padding: SP.l, marginTop: SP.m, gap: 2 }}>
                <Main m={c.main} />
              </Card>
            ) : null}

            {/* Горить — лише червоне, без «нема задач» і подібного */}
            {hot.length ? (
              <View style={[s.hot, { backgroundColor: t.badSoft }]}>
                {hot.slice(0, 3).map((f) => (
                  <View key={f.text} style={s.hotRow}>
                    <SymbolView name="exclamationmark.circle.fill" size={15} tintColor={t.bad} />
                    <Text style={[TYPE.foot, { color: t.text, flex: 1 }]} numberOfLines={2}><Text style={{ fontWeight: '600' }}>{f.text}</Text>{f.reason ? ` — ${f.reason}` : ''}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={{ marginTop: SP.l }}>
              <Segmented<Tab> value={tab} onChange={setTab} items={[
                { k: 'ads', l: 'Реклама' }, { k: 'leads', l: 'Ліди' },
                { k: 'tasks', l: c.tasks.length ? `Задачі ${c.tasks.length}` : 'Задачі' }, { k: 'money', l: 'Гроші' },
              ]} />
            </View>

            <Appear key={tab}>
              {tab === 'ads' ? <Ads a={c.adsTab ?? null} /> : null}
              {tab === 'leads' ? <Leads l={c.leadsTab ?? null} /> : null}
              {tab === 'tasks' ? <Tasks c={c} /> : null}
              {tab === 'money' ? <Money c={c} /> : null}
            </Appear>
          </>
        )}
      </Screen>
    </>
  );
}

function Main({ m }: { m: NonNullable<Client['main']> }) {
  const t = useTheme();
  return (
    <>
      <Text style={[TYPE.foot, { color: t.dim }]}>{m.title}</Text>
      <Text style={[TYPE.title, { color: tone(t, m.tone) }]}>{m.text}</Text>
    </>
  );
}

// ---------- Реклама ----------
function Ads({ a }: { a: AdsTab | null }) {
  const t = useTheme();
  if (!a) return <Empty text="Рекламний кабінет Meta не підключений до цього проєкту. Підключити можна у веб-версії: Meta → кабінети." icon="megaphone" />;
  return (
    <>
      <Text style={[TYPE.foot, { color: t.dim, marginTop: SP.l }]}>{`Останні 7 днів проти попередніх 7${a.synced ? ` · оновлено ${ua(a.synced)} ${a.synced.slice(11, 16)}` : ''}`}</Text>
      <View style={s.stats}>
        <Big n={a.spend7} l="витрачено" d={<Delta d={a.spendD} good={false} />} />
        <Big n={String(a.leads7)} l="лідів" d={<Delta d={a.leadsD} />} />
        <Big n={a.cpl ?? '—'} l="ціна ліда" d={<Delta d={a.cplD} good={false} />} />
      </View>
      {a.accountIssue ? <Group title="Кабінет"><Row first icon="exclamationmark.triangle.fill" iconColor={t.bad} title={a.accountIssue} numberOfLines={3} chevron={false} /></Group> : null}

      <Group title="Ліди по днях" count="14 днів">
        <Bars days={a.days} />
      </Group>

      <Group title="Кампанії" count={a.campaigns.length ? '7 днів' : undefined}>
        {a.campaigns.length ? a.campaigns.map((c, i) => (
          <Row key={c.id} first={i === 0} icon={c.on ? 'play.fill' : 'pause.fill'} iconColor={c.on ? t.ok : undefined} title={c.name}
            sub={[c.on ? 'працює' : 'на паузі', c.budget, `${c.leads} лідів`, c.cpl ? `ліда по ${c.cpl}` : null].filter(Boolean).join(' · ')} value={c.spend} chevron={false} />
        )) : null}
      </Group>

      <Group title="Оголошення" count={a.ads.length ? '30 днів' : undefined}>
        {a.ads.length ? a.ads.map((x, i) => <AdRow key={x.id} ad={x} first={i === 0} />) : null}
      </Group>
      {!a.campaigns.length && !a.ads.length ? <Empty text="За останні 30 днів реклама не крутилась." icon="moon.zzz" /> : null}
    </>
  );
}

/** Плитка з великим числом і зміною до минулого тижня. */
function Big({ n, l, d }: { n: string; l: string; d: ReactNode }) {
  return (
    <Card style={{ flex: 1, padding: SP.m, gap: 2 }}>
      <BigText n={n} l={l} d={d} />
    </Card>
  );
}
function BigText({ n, l, d }: { n: string; l: string; d: ReactNode }) {
  const t = useTheme();
  return (
    <>
      <View style={{ flexDirection: 'row', gap: SP.xs, alignItems: 'baseline' }}>
        <Text style={[TYPE.headline, { color: t.text, fontVariant: ['tabular-nums'], fontSize: 20, flexShrink: 1 }]} numberOfLines={1}>{n}</Text>
        {d}
      </View>
      <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={1}>{l}</Text>
    </>
  );
}

/** Стовпчики лідів за 14 днів (без бібліотек). Сьогодні — останній, підписані крайні дні. */
function Bars({ days }: { days: AdsTab['days'] }) {
  const t = useTheme();
  const max = Math.max(1, ...days.map((d) => d.leads));
  return (
    <View style={{ padding: SP.l, gap: SP.s }}>
      <View style={s.bars}>
        {days.map((d, i) => (
          <View key={d.d} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3 }}>
            {d.leads ? <Text style={[TYPE.cap, { color: t.dim, fontSize: 10 }]}>{d.leads}</Text> : null}
            <View style={{ width: '70%', height: Math.max(2, (d.leads / max) * 64), borderRadius: 3, backgroundColor: d.leads ? (i === days.length - 1 ? t.text : t.text2) : t.line }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[TYPE.cap, { color: t.dim }]}>{ua(days[0]?.d ?? '')}</Text>
        <Text style={[TYPE.cap, { color: t.dim }]}>сьогодні</Text>
      </View>
    </View>
  );
}

function AdRow({ ad, first }: { ad: AdsTab['ads'][number]; first: boolean }) {
  const t = useTheme();
  const [bad, setBad] = useState(false);
  return (
    <>
      {!first ? <Sep inset={SP.l + 48 + SP.m} /> : null}
      <View style={s.ad}>
        {ad.img && !bad ? <Image source={{ uri: ad.img }} onError={() => setBad(true)} style={[s.adImg, { backgroundColor: t.fill }]} />
          : <View style={[s.adImg, { backgroundColor: t.fill, alignItems: 'center', justifyContent: 'center' }]}><SymbolView name="photo" size={18} tintColor={t.dim} /></View>}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[TYPE.sub, { color: t.text, fontWeight: '600' }]} numberOfLines={1}>{ad.name}</Text>
          <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={1}>{[ad.on ? 'працює' : 'зупинене', `${ad.leads} лідів`, ad.cpl ? `по ${ad.cpl}` : null].filter(Boolean).join(' · ')}</Text>
          {ad.problem ? <Text style={[TYPE.foot, { color: t.bad }]} numberOfLines={2}>{ad.problem}</Text> : null}
        </View>
        <Text style={[TYPE.sub, { color: t.text2, fontVariant: ['tabular-nums'] }]}>{ad.spend}</Text>
      </View>
    </>
  );
}

// ---------- Ліди ----------
function Leads({ l }: { l: LeadsTab | null }) {
  const t = useTheme();
  if (!l) return <Empty text="Заявок ще нема: ні з форм Meta, ні з CRM." icon="person.2" />;
  const call = (p: string) => Linking.openURL(`tel:${p.replace(/[^\d+]/g, '')}`);
  return (
    <>
      <View style={s.stats}>
        <Stat n={l.crm ? l.crm.leads : l.month} l="за 30 днів" />
        {l.crm ? <Stat n={l.crm.sales} l="продажів" color={l.crm.sales ? t.ok : undefined} /> : <Stat n={l.week} l="за 7 днів" />}
        {l.crm ? <Stat n={l.crm.noContactPct != null ? `${l.crm.noContactPct}%` : '—'} l="без звʼязку" color={l.crm.noContactPct ? t.bad : undefined} />
          : <Stat n={l.taken} l="взяли в роботу" color={l.taken ? t.ok : undefined} />}
      </View>
      {l.crm ? (
        <Group title="CRM, 30 днів">
          {l.crm.speedMin != null ? <Row first icon="timer" title="Звʼязались за" value={l.crm.speedMin < 60 ? `${l.crm.speedMin} хв` : `${Math.round(l.crm.speedMin / 6) / 10} год`} chevron={false} /> : null}
          {l.crm.conv != null ? <Row first={l.crm.speedMin == null} icon="arrow.triangle.turn.up.right.diamond" title="Конверсія в продаж" value={`${l.crm.conv}%`} chevron={false} /> : null}
          {l.crm.byStatus.map((x, i) => <Row key={x.l} first={i === 0 && l.crm!.speedMin == null && l.crm!.conv == null} title={x.l} value={String(x.n)} chevron={false} />)}
        </Group>
      ) : null}
      <Group title="Хто прийшов" count={l.items.length || undefined}>
        {l.items.length ? l.items.map((x, i) => (
          <Row key={x.id} first={i === 0} title={x.name} sub={`${ua(x.at)} ${x.at.slice(11, 16)} · ${x.from}`}
            left={<View style={[s.dotWrap]}><View style={[s.leadDot, { backgroundColor: x.tone === 'ok' ? t.ok : x.tone === 'bad' ? t.bad : t.dim }]} /></View>}
            value={x.status} valueColor={x.tone === 'bad' ? t.bad : x.tone === 'ok' ? t.ok : undefined}
            onPress={x.phone ? () => call(x.phone) : undefined} chevron={false} />
        )) : null}
      </Group>
      {l.items.length ? <Text style={[TYPE.foot, { color: t.dim, marginTop: SP.s, paddingHorizontal: SP.xs }]}>Тап по ліду — подзвонити.</Text> : null}
    </>
  );
}

// ---------- Задачі ----------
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
      <View style={[s.addRow, { backgroundColor: t.field, marginTop: SP.l }]}>
        <SymbolView name="plus.circle.fill" size={22} tintColor={t.text} />
        <TextInput value={title} onChangeText={setTitle} onSubmitEditing={add} returnKeyType="done" placeholder="Нова задача на сьогодні" placeholderTextColor={t.dim} selectionColor={t.text} style={[TYPE.body, { flex: 1, color: t.text }]} />
      </View>
      {c.nextStep ? (
        <Group title="Наступний крок">
          <Row first icon="arrow.right" title={c.nextStep} numberOfLines={3} sub={c.nextStepAt ? `до ${ua(c.nextStepAt)}` : undefined} chevron={false} />
        </Group>
      ) : null}
      <Group title="Відкриті" count={c.tasks.length}>
        {c.tasks.length ? c.tasks.map((x, i) => <TaskRow key={x.id} task={x} index={i} first={i === 0} hideProject />) : null}
      </Group>
      {!c.tasks.length ? <Empty text="Відкритих задач нема." icon="checkmark.circle" /> : null}
      {c.done.length ? (
        <Group title="Зроблено" count={c.done.length} action={showDone ? 'Сховати' : 'Показати'} onAction={() => setShowDone((v) => !v)}>
          {showDone ? c.done.map((x, i) => <TaskRow key={x.id} task={x} index={i} first={i === 0} hideProject swipe={false} />) : <Row first title={`Закрито останніх: ${c.done.length}`} chevron={false} onPress={() => setShowDone(true)} />}
        </Group>
      ) : null}
      {c.work.length ? (
        <Group title="Історія робіт" count={c.work.length}>
          {c.work.slice(0, 8).map((w, i) => <Row key={w.id} first={i === 0} title={w.what} sub={w.result ? `${ua(w.at)} · ${w.result}` : ua(w.at)} numberOfLines={2} chevron={false} />)}
        </Group>
      ) : null}
    </>
  );
}

// ---------- Гроші ----------
function Money({ c }: { c: Client }) {
  const t = useTheme();
  const paid = c.paid ?? [];
  return (
    <>
      <View style={s.stats}>
        <Stat n={c.money.received} l="оплачено за місяць" color={t.ok} />
        <Stat n={c.money.debt ?? '0'} l="борг" color={c.money.debt ? t.bad : undefined} />
      </View>
      {c.earn ? <Group title="Умови"><Row first icon="banknote" title={c.earn} numberOfLines={3} chevron={false} /></Group> : null}
      <Group title="Чекаю оплату" count={c.payments.length || undefined}>
        {c.payments.length ? c.payments.map((p, i) => {
          const late = dueLabel(p.due, null)?.late;
          return <Row key={p.id} first={i === 0} icon={late ? 'exclamationmark.circle.fill' : 'calendar'} iconColor={late ? t.bad : undefined} title={p.note || 'Рахунок'}
            sub={late ? `прострочено · ${ua(p.due)}` : `до ${ua(p.due)}`} value={p.amount} valueColor={late ? t.bad : undefined} chevron={false} />;
        }) : null}
      </Group>
      {!c.payments.length ? <Empty text="Відкритих рахунків нема." icon="checkmark.circle" /> : null}
      <Group title="Оплачено" count={paid.length || undefined}>
        {paid.length ? paid.map((p, i) => <Row key={p.id} first={i === 0} icon="checkmark" iconColor={t.ok} title={p.note || 'Оплата'} sub={ua(p.at)} value={p.amount} chevron={false} />) : null}
      </Group>
    </>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingVertical: SP.s },
  hot: { borderRadius: R.card, padding: SP.m, gap: SP.s, marginTop: SP.m },
  hotRow: { flexDirection: 'row', gap: SP.s, alignItems: 'flex-start' },
  stats: { flexDirection: 'row', gap: SP.s, marginTop: SP.m },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.l, minHeight: 50, borderRadius: R.card },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: 84, gap: 2 },
  ad: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.l, paddingVertical: SP.m },
  adImg: { width: 48, height: 48, borderRadius: R.item },
  dotWrap: { width: 28, alignItems: 'center' },
  leadDot: { width: 10, height: 10, borderRadius: 5 },
});

