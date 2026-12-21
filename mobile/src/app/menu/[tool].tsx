// Екрани розділів «Профілю»: /menu/system (усе технічне), confirm, errors, monitor, finance, progress, history, archive, backups, version, updates, notifications.
// Дані — /api/mobile/menu?tool=… (сповіщення — /api/mobile/push). Кожен екран: завантаження, помилка з повтором, порожній стан.
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams } from 'expo-router';
import { nav } from '@/lib/nav';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { Logo } from '@/components/Logo';
import { Markdown } from '@/components/Markdown';
import { Card, Empty, ErrorBar, Group, Loading, Row, Screen, Sep, Stat, Tag, btn } from '@/components/ui';
import { api, useData } from '@/lib/api';
import { APP_VERSION } from '@/lib/config';
import { tasksChanged } from '@/lib/events';
import { openTask } from '@/lib/taskSheet';
import { mins } from '@/lib/taskOps';
import { PAGE, R, SP, TYPE, useTheme } from '@/lib/theme';

const TITLES: Record<string, string> = {
  confirm: 'Підтверди', errors: 'Помилки', monitor: 'Програми', finance: 'Фінанси', progress: 'Прогрес', history: 'Історія подій',
  archive: 'Архів', backups: 'Резервні копії', version: 'Версія', updates: 'Що нового', notifications: 'Сповіщення', system: 'Система',
};
const dm = (s?: string | null) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}` : '—');
const dmt = (s?: string | null) => (s ? `${dm(s)} ${s.slice(11, 16)}` : '—');

export default function Tool() {
  const { tool } = useLocalSearchParams<{ tool: string }>();
  const title = TITLES[tool] ?? 'Профіль';
  return (
    <>
      <Stack.Screen options={{ title }} />
      {tool === 'notifications' ? <Notifications /> : TITLES[tool] ? <Generic tool={tool} /> : <Screen><Empty text="Такого розділу нема." /></Screen>}
    </>
  );
}

function Generic({ tool }: { tool: string }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, setData, error, refreshing, reload } = useData<any>(`/api/mobile/menu?tool=${tool}`);
  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)} style={{ paddingTop: SP.xs }}>
      <ErrorBar error={error} hasData={!!data} onRetry={() => reload(true)} />
      {!data ? (error ? null : <Loading />) : (
        <>
          {tool === 'system' ? <System d={data} /> : null}
          {tool === 'confirm' ? <Confirm d={data} set={setData} /> : null}
          {tool === 'errors' ? <Errors d={data} /> : null}
          {tool === 'monitor' ? <Monitor d={data} /> : null}
          {tool === 'finance' ? <Finance d={data} /> : null}
          {tool === 'progress' ? <Progress d={data} /> : null}
          {tool === 'history' ? <History d={data} /> : null}
          {tool === 'archive' ? <Archive d={data} /> : null}
          {tool === 'backups' ? <Backups d={data} /> : null}
          {tool === 'version' ? <Version d={data} /> : null}
          {tool === 'updates' ? <Updates d={data} /> : null}
        </>
      )}
    </Screen>
  );
}

// ---------- Система (21.12, Саша: «хаос»): зверху одне речення — працює чи ні; далі ЛИШЕ що зламано, людськими словами; решта — «Деталі» ----------
type Sys = {
  errors: { critical: number; action: number; watch: number }; server: { uptimeMin: number; aiKey: boolean; commit: string; updated: string };
  backup: { last: string | null; error: string | null }; update: { title: string; at: string } | null;
  problems?: { key: string; system: string; cause: string; critical: boolean }[]; apps?: { total: number; broken: number };
};
function System({ d }: { d: Sys }) {
  const t = PAGE; // картка — світла (стиль А)
  const errN = d.errors.critical + d.errors.action;
  const issues = [
    ...(d.problems ?? []).map((p) => ({ key: p.key, title: p.cause, sub: p.system, go: '/menu/errors' })),
    ...(!d.problems && errN ? [{ key: 'err', title: `Помилки, що чекають тебе: ${errN}`, sub: 'відкрий, там видно що робити', go: '/menu/errors' }] : []),
    ...(d.backup.error ? [{ key: 'bk', title: 'Резервна копія не зробилась', sub: d.backup.error, go: '/menu/backups' }] : []),
    ...(!d.server.aiKey ? [{ key: 'ai', title: 'Джері не працює: нема ключа ШІ', sub: 'Налаштування → Доступи на компʼютері', go: '' }] : []),
  ];
  const bad = issues.length > 0;
  const head = bad ? (issues.length === 1 ? 'Одна річ потребує тебе' : `${issues.length} речі потребують тебе`) : 'Все працює';
  const sub = bad ? 'решту Claude лагодить сам' : 'нічого робити не треба, Claude лагодить сам';
  const bk = d.backup.error ? 'копія: збій' : d.backup.last ? `копія ${dm(d.backup.last)}` : 'копій ще нема';
  return (
    <>
      <Card style={{ padding: SP.l, marginTop: SP.l, flexDirection: 'row', alignItems: 'center', gap: SP.m }}>
        <SymbolView name={bad ? 'exclamationmark.triangle.fill' : 'checkmark.circle.fill'} size={30} tintColor={bad ? t.bad : t.ok} />
        <View style={{ flex: 1 }}>
          <Text style={[TYPE.headline, { color: bad ? t.bad : t.text }]}>{head}</Text>
          <Text style={[TYPE.foot, { color: t.dim }]}>{sub}</Text>
        </View>
      </Card>
      <Group title="Що зламано" tint={t.bad}>
        {issues.length ? issues.map((x, i) => (
          <Row key={x.key} first={i === 0} icon="exclamationmark.triangle.fill" iconColor={PAGE.bad} title={x.title} sub={x.sub} numberOfLines={2}
            onPress={x.go ? () => nav.push(x.go) : undefined} />
        )) : null}
      </Group>
      <Text style={[TYPE.foot, { color: t.dim, marginTop: SP.l, paddingHorizontal: SP.xs }]}>
        {bk} · оновлено {dmt(d.server.updated)}{d.update ? ` — ${d.update.title}` : ''}
      </Text>
      <Group title="Деталі">
        <Row first icon="exclamationmark.bubble" title="Помилки" value={errN ? String(errN) : 'нема'} valueColor={errN ? PAGE.bad : PAGE.dim}
          sub={!errN && d.errors.watch ? `ще ${d.errors.watch} дрібн. — Claude стежить сам` : undefined} onPress={() => nav.push('/menu/errors')} />
        <Row icon="waveform.path.ecg" title="Програми" value={d.apps ? (d.apps.broken ? `з помилками ${d.apps.broken}` : `всі ${d.apps.total} ок`) : undefined}
          valueColor={d.apps?.broken ? PAGE.bad : PAGE.dim} onPress={() => nav.push('/menu/monitor')} />
        <Row icon="externaldrive.fill" title="Резервні копії" value={d.backup.error ? 'збій' : dm(d.backup.last)} valueColor={d.backup.error ? PAGE.bad : undefined} onPress={() => nav.push('/menu/backups')} />
        <Row icon="sparkles" title="Що нового в системі" onPress={() => nav.push('/menu/updates')} />
        <Row icon="info.circle.fill" title="Версія" value={`${APP_VERSION} · ${d.server.commit}`} onPress={() => nav.push('/menu/version')} />
      </Group>
    </>
  );
}

// ---------- Підтверди ----------
type CItem = { id: number; client: string; kind: string; title: string; evidence: string };
function Confirm({ d, set }: { d: { items: CItem[] }; set: (f: (x: { items: CItem[] } | null) => { items: CItem[] } | null) => void }) {
  const t = useTheme();
  const decide = async (id: number, op: 'ok' | 'skip') => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    set((x) => x && { items: x.items.filter((c) => c.id !== id) });
    try { await api('/api/mobile/confirm', { method: 'POST', body: { id, op } }); tasksChanged(); }
    catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
  };
  if (!d.items.length) return <Empty text="Нічого підтверджувати." icon="checkmark.seal" />;
  return (
    <>
      {d.items.map((c) => (
        <Card key={c.id} style={{ padding: SP.l, marginTop: SP.m, gap: SP.xs }}>
          <Text style={[TYPE.foot, { color: PAGE.dim }]}>{[c.client, c.kind].filter(Boolean).join(' · ')}</Text>
          <Text style={[TYPE.body, { color: PAGE.text }]}>{c.title}</Text>
          {c.evidence ? <Text numberOfLines={4} style={[TYPE.foot, { color: PAGE.dim }]}>{c.evidence}</Text> : null}
          <View style={s.two}>
            <Pressable onPress={() => decide(c.id, 'ok')} style={[btn(PAGE), { flex: 1 }]}><Text style={[TYPE.headline, { color: PAGE.onAccent }]}>Так</Text></Pressable>
            <Pressable onPress={() => decide(c.id, 'skip')} style={[btn(PAGE), { flex: 1, backgroundColor: PAGE.fill }]}><Text style={[TYPE.headline, { color: PAGE.text }]}>Ні</Text></Pressable>
          </View>
        </Card>
      ))}
    </>
  );
}

// ---------- Помилки: 4 групи ----------
type EG = { key: string; level: 'critical' | 'action' | 'watch' | 'resolved'; system: string; cause: string; hits: number; count: number; last: string; first: string; what: string; todo: string; note: string };
const LEVELS: { k: EG['level']; l: string; icon: 'exclamationmark.octagon.fill' | 'hand.raised.fill' | 'eye.fill' | 'checkmark.circle.fill' }[] = [
  { k: 'critical', l: 'Критичні', icon: 'exclamationmark.octagon.fill' },
  { k: 'action', l: 'Потребують дії', icon: 'hand.raised.fill' },
  { k: 'watch', l: 'Під наглядом', icon: 'eye.fill' },
  { k: 'resolved', l: 'Вирішені', icon: 'checkmark.circle.fill' },
];
function Errors({ d }: { d: { groups: EG[] } }) {
  const t = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const color = (l: EG['level']) => (l === 'critical' ? t.bad : l === 'action' ? t.warn : l === 'watch' ? t.dim : t.ok);
  if (!d.groups.length) return <Empty text="Помилок нема. Все працює." icon="checkmark.shield" />;
  return (
    <>
      {LEVELS.map((L) => {
        const rows = d.groups.filter((g) => g.level === L.k);
        if (!rows.length) return null;
        const hidden = L.k === 'resolved' && !showResolved;
        return (
          <Group key={L.k} title={L.l} count={rows.length} tint={L.k === 'critical' ? t.bad : undefined}
            action={L.k === 'resolved' ? (showResolved ? 'Сховати' : 'Показати') : undefined} onAction={() => setShowResolved((v) => !v)}>
            {hidden ? <Row first icon={L.icon} iconColor={PAGE.ok} title={`Виправлено за 30 днів: ${rows.length}`} chevron={false} /> : rows.map((g, i) => (
              <View key={g.key}>
                <Row first={i === 0} icon={L.icon} iconColor={color(g.level)} title={g.cause} numberOfLines={2}
                  sub={[g.system, g.hits > 1 ? `${g.hits} разів` : '', g.count > 1 ? `${g.count} випадки` : '', `востаннє ${dmt(g.last)}`].filter(Boolean).join(' · ')}
                  onPress={() => setOpen(open === g.key ? null : g.key)} />
                {open === g.key ? (
                  <View style={[s.detail, { backgroundColor: PAGE.fill }]}>
                    {g.what ? <Text style={[TYPE.foot, { color: PAGE.text }]}>{g.what}</Text> : null}
                    {g.todo && g.level !== 'resolved' ? <Text style={[TYPE.foot, { color: PAGE.text }]}><Text style={{ fontWeight: '600' }}>Що зробити: </Text>{g.todo}</Text> : null}
                    {g.note ? <Text style={[TYPE.foot, { color: PAGE.dim }]}>{g.note}</Text> : null}
                    <Text style={[TYPE.cap, { color: PAGE.dim }]}>Вперше: {dmt(g.first)}</Text>
                  </View>
                ) : null}
              </View>
            ))}
          </Group>
        );
      })}
    </>
  );
}

// ---------- Моніторинг ----------
type Mon = { server: { commit: string; message: string; updated: string; uptimeMin: number; dbKb: number; aiKey: boolean; model: string }; systems: { id: number; name: string; status: string; errors: number; lastEvent: string | null; url: string }[] };
function Monitor({ d }: { d: Mon }) {
  const t = useTheme();
  const up = d.server.uptimeMin < 60 ? `${d.server.uptimeMin} хв` : d.server.uptimeMin < 1440 ? `${Math.round(d.server.uptimeMin / 60)} год` : `${Math.round(d.server.uptimeMin / 1440)} дн.`;
  return (
    <>
      <Group title="Сервер" style={{ marginTop: SP.l }}>
        <Row first icon="server.rack" iconColor={PAGE.ok} title="Client Ops" sub={`працює ${up}`} chevron={false} />
        <Row icon="sparkles" iconColor={d.server.aiKey ? PAGE.ok : PAGE.bad} title="ШІ (Джері)" value={d.server.aiKey ? d.server.model : 'нема ключа'} valueColor={d.server.aiKey ? undefined : PAGE.bad} chevron={false} />
        <Row icon="cylinder.split.1x2" title="База" value={`${Math.round(d.server.dbKb / 1024)} МБ`} chevron={false} />
        <Row icon="arrow.down.circle" title="Оновлено" sub={d.server.message} value={dmt(d.server.updated)} chevron={false} />
      </Group>
      <Group title="Програми" count={d.systems.length || undefined}>
        {d.systems.length ? d.systems.map((p, i) => (
          <Row key={p.id} first={i === 0} icon={p.errors ? 'exclamationmark.triangle.fill' : 'checkmark.circle.fill'} iconColor={p.errors ? PAGE.bad : PAGE.ok}
            title={p.name} sub={p.errors ? 'є помилка — Claude лагодить' : p.lastEvent ? `працює · востаннє ${dmt(p.lastEvent)}` : 'працює'} value={p.errors ? `помилок ${p.errors}` : undefined} valueColor={PAGE.bad}
            onPress={p.errors ? () => nav.push('/menu/errors') : undefined} />
        )) : null}
      </Group>
    </>
  );
}

// ---------- Фінанси ----------
type Fin = { month: string; received: string; spent: string; net: string; debt: string | null; debts: { id: number; clientId: number; client: string; amount: string; days: number; logo: string | null }[]; upcoming: { id: number; clientId: number; client: string; amount: string; due: string }[]; clients: { id: number; name: string; received: string }[] };
function Finance({ d }: { d: Fin }) {
  const t = useTheme();
  return (
    <>
      <Text style={[TYPE.foot, { color: t.dim, marginTop: SP.s, textTransform: 'capitalize' }]}>{d.month}</Text>
      <View style={s.stats}>
        <Stat n={d.received} l="отримано" color={t.ok} />
        <Stat n={d.spent} l="витрачено" />
        <Stat n={d.net} l="чистими" />
      </View>
      <Group title="Борги" tint={t.bad} count={d.debts.length || undefined}>
        {d.debts.length ? d.debts.map((p, i) => (
          <Row key={p.id} first={i === 0} left={<Logo name={p.client} logo={p.logo} size={28} />} title={p.client} sub={`прострочено ${p.days} дн.`} value={p.amount} valueColor={PAGE.bad} onPress={() => nav.push(`/clients/${p.clientId}`)} />
        )) : null}
      </Group>
      <Group title="Очікуються" count={d.upcoming.length || undefined}>
        {d.upcoming.length ? d.upcoming.map((p, i) => <Row key={p.id} first={i === 0} icon="calendar" title={p.client} sub={dm(p.due)} value={p.amount} onPress={() => nav.push(`/clients/${p.clientId}`)} />) : null}
      </Group>
      <Group title="Хто заплатив цього місяця">
        {d.clients.length ? d.clients.map((c, i) => <Row key={c.id} first={i === 0} icon="checkmark.circle.fill" iconColor={PAGE.ok} title={c.name} value={c.received} onPress={() => nav.push(`/clients/${c.id}`)} />) : null}
      </Group>
      {!d.debts.length && !d.upcoming.length && !d.clients.length ? <Empty text="Оплат цього місяця ще нема." icon="banknote" /> : null}
    </>
  );
}

// ---------- Прогрес ----------
type Prog = { days: { d: string; n: number; m: number }[]; week: number; prev: number; minutes: number; projects: { id: number; name: string; n: number; logo: string | null }[] };
function Progress({ d }: { d: Prog }) {
  const t = useTheme();
  const max = Math.max(1, ...d.days.map((x) => x.n));
  const diff = d.week - d.prev;
  return (
    <>
      <View style={s.stats}>
        <Stat n={d.week} l="задач за 7 днів" color={t.ok} />
        <Stat n={`${diff > 0 ? '+' : ''}${diff}`} l="проти минулого тижня" color={diff < 0 ? t.warn : undefined} />
        <Stat n={d.minutes ? mins(d.minutes) : '—'} l="у роботі" />
      </View>
      <Group title="14 днів">
        <View style={s.chart} accessibilityLabel={`Закрито задач по днях: ${d.days.map((x) => x.n).join(', ')}`}>
          {d.days.map((x, i) => (
            <View key={x.d} style={s.barCol}>
              <Text style={[TYPE.cap, { color: PAGE.dim, fontVariant: ['tabular-nums'] }]}>{x.n || ''}</Text>
              <View style={[s.bar, { height: 4 + (x.n / max) * 84, backgroundColor: i >= 7 ? PAGE.accent : PAGE.fill }]} />
              <Text style={[TYPE.cap, { color: PAGE.dim, fontSize: 10 }]}>{x.d.slice(8, 10)}</Text>
            </View>
          ))}
        </View>
      </Group>
      <Group title="Проєкти за тиждень">
        {d.projects.length ? d.projects.map((p, i) => <Row key={p.id} first={i === 0} left={<Logo name={p.name} logo={p.logo} size={28} />} title={p.name} value={`${p.n}`} onPress={() => nav.push(`/clients/${p.id}`)} />) : null}
      </Group>
      {!d.week && !d.prev ? <Empty text="За два тижні закритих задач нема." icon="chart.bar" /> : null}
    </>
  );
}

// ---------- Історія подій ----------
function History({ d }: { d: { items: { id: number; clientId: number | null; client: string | null; at: string; what: string; result: string }[] } }) {
  const t = useTheme();
  if (!d.items.length) return <Empty text="Історії ще нема." icon="clock" />;
  const days = [...new Set(d.items.map((x) => x.at))];
  return (
    <>
      {days.map((day) => {
        const rows = d.items.filter((x) => x.at === day);
        return (
          <Group key={day} title={dm(day)}>
            {rows.map((w, i) => (
              <View key={w.id}>
                {i > 0 ? <Sep /> : null}
                <Pressable disabled={!w.clientId} onPress={() => nav.push(`/clients/${w.clientId}`)} style={({ pressed }) => [s.ev, pressed && { backgroundColor: PAGE.fill }]}>
                  {w.client ? <Text style={[TYPE.cap, { color: PAGE.accent, fontWeight: '600' }]}>{w.client}</Text> : null}
                  <Text style={[TYPE.sub, { color: PAGE.text }]}>{w.what}</Text>
                  {w.result ? <Text style={[TYPE.foot, { color: PAGE.dim }]}>→ {w.result}</Text> : null}
                </Pressable>
              </View>
            ))}
          </Group>
        );
      })}
    </>
  );
}

// ---------- Архів ----------
function Archive({ d }: { d: { clients: { id: number; name: string; kind: string; logo: string | null }[]; tasks: { id: number; title: string; done_at: string; client: string | null }[] } }) {
  const t = useTheme();
  return (
    <>
      <Group title="Проєкти в архіві" count={d.clients.length || undefined}>
        {d.clients.length ? d.clients.map((c, i) => <Row key={c.id} first={i === 0} left={<Logo name={c.name} kind={c.kind} logo={c.logo} size={28} />} title={c.name} onPress={() => nav.push(`/clients/${c.id}`)} />) : null}
      </Group>
      <Group title="Виконані задачі (старші тижня)" count={d.tasks.length || undefined}>
        {d.tasks.length ? d.tasks.map((x, i) => <Row key={x.id} first={i === 0} icon="checkmark.circle.fill" iconColor={PAGE.ok} title={x.title} sub={[x.client, dm(x.done_at)].filter(Boolean).join(' · ')} onPress={() => openTask(x.id)} />) : null}
      </Group>
      {!d.clients.length && !d.tasks.length ? <Empty text="Архів порожній." icon="archivebox" /> : null}
    </>
  );
}

// ---------- Бекапи ----------
function Backups({ d }: { d: { local: { name: string; kb: number }[]; drive: { last: string | null; error: string | null; size: number | null } } }) {
  const t = useTheme();
  return (
    <>
      <Group title="Google Диск" style={{ marginTop: SP.l }}>
        <Row first icon={d.drive.error ? 'xmark.octagon.fill' : 'checkmark.icloud.fill'} iconColor={d.drive.error ? PAGE.bad : PAGE.ok}
          title={d.drive.error ? 'Остання копія не пройшла' : 'Остання копія'} sub={d.drive.error ?? (d.drive.size ? `${Math.round(d.drive.size / 1024)} МБ` : undefined)} value={dmt(d.drive.last)} numberOfLines={2} chevron={false} />
      </Group>
      <Group title="На сервері" count={d.local.length || undefined}>
        {d.local.length ? d.local.map((b, i) => <Row key={b.name} first={i === 0} icon="externaldrive" title={b.name} value={`${Math.round(b.kb / 1024)} МБ`} chevron={false} />) : null}
      </Group>
      <Text style={[TYPE.foot, { color: t.dim, marginTop: SP.m, paddingHorizontal: SP.l }]}>Сервер робить копію щодня о 03:30, на Диск — о 04:00.</Text>
    </>
  );
}

// ---------- Версія ----------
function Version({ d }: { d: { commit: string; message: string; updated: string; migrations: number; node: string } }) {
  const t = useTheme();
  return (
    <Group title="Версія" style={{ marginTop: SP.l }}>
      <Row first icon="iphone" title="Додаток" value={APP_VERSION} chevron={false} />
      <Row icon="server.rack" title="Сервер" sub={d.message} value={d.commit} chevron={false} numberOfLines={1} />
      <Row icon="calendar" title="Оновлено" value={dmt(d.updated)} chevron={false} />
      <Row icon="cylinder.split.1x2" title="Міграцій бази" value={String(d.migrations)} chevron={false} />
    </Group>
  );
}

// ---------- Оновлення ----------
function Updates({ d }: { d: { items: { id: number; title: string; body: string; at: string }[] } }) {
  const t = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  if (!d.items.length) return <Empty text="Оновлень ще нема." icon="sparkles" />;
  return (
    <Group style={{ marginTop: SP.l }}>
      {d.items.map((u, i) => (
        <View key={u.id}>
          <Row first={i === 0} title={u.title} numberOfLines={2} value={dm(u.at)} onPress={() => setOpen(open === u.id ? null : u.id)} />
          {open === u.id ? <View style={[s.detail, { backgroundColor: PAGE.fill }]}><Markdown text={u.body} /></View> : null}
        </View>
      ))}
    </Group>
  );
}

// ---------- Сповіщення ----------
function Notifications() {
  const t = useTheme();
  const { data, setData, error, refreshing, reload } = useData<{ prefs: { key: string; label: string; on: boolean }[] }>('/api/mobile/push');
  const toggle = (key: string, on: boolean) => {
    Haptics.selectionAsync();
    setData((x) => x && { prefs: x.prefs.map((p) => (p.key === key ? { ...p, on } : p)) });
    api('/api/mobile/push', { method: 'PATCH', body: { key, on } }).catch((e) => { Alert.alert('Не збережено', String(e.message)); reload(); });
  };
  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)} style={{ paddingTop: SP.xs }}>
      <ErrorBar error={error} hasData={!!data} onRetry={() => reload(true)} />
      {!data ? (error ? null : <Loading />) : (
        <>
          <Group title="Надсилати" style={{ marginTop: SP.l }}>
            {data.prefs.length ? data.prefs.map((p, i) => (
              <View key={p.key}>
                {i > 0 ? <Sep /> : null}
                <View style={s.sw}>
                  <Text style={[TYPE.body, { color: PAGE.text, flex: 1 }]}>{p.label}</Text>
                  <Switch value={p.on} onValueChange={(v) => toggle(p.key, v)} trackColor={{ true: PAGE.ok }} accessibilityLabel={p.label} />
                </View>
              </View>
            )) : null}
          </Group>
          {!data.prefs.length ? <Empty text="Сповіщень ще нема." icon="bell.slash" /> : null}
          <Text style={[TYPE.foot, { color: t.dim, marginTop: SP.m, paddingHorizontal: SP.l }]}>Тільки потрібне: план дня, нагадування перед задачею, незакрите ввечері і те, що горить.</Text>
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  two: { flexDirection: 'row', gap: SP.s, marginTop: SP.s },
  detail: { marginHorizontal: SP.l, marginBottom: SP.m, padding: SP.m, borderRadius: R.item, gap: SP.xs },
  stats: { flexDirection: 'row', gap: SP.s, marginTop: SP.m },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', padding: SP.l, height: 140 },
  barCol: { alignItems: 'center', gap: 4, flex: 1 },
  bar: { width: 12, borderRadius: 4 },
  ev: { paddingHorizontal: SP.l, paddingVertical: SP.m, gap: 2 },
  sw: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.l, minHeight: 52 },
});
