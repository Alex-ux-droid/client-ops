// Проєкти = стан компанії сьогодні (21.12, Саша: «зайти і побачити стан компанії, а не цю фігню»).
// Зверху «Сьогодні»: ліди сьогодні/тиждень, реклама, світлофор. Далі клієнти · партнери · свої: лого, назва,
// що зараз (простими словами), що горить (крапка + текст), задачі. Борг тут НЕ показуємо — він у Профіль → Фінанси.
// Пошук і фільтр — лише коли проєктів багато (>6). «+» — новий проєкт. Тап → картка проєкту.
// 21.12 (Саша: «блоками, як у айфоні приложення, я по іконкам зрозумію»): проєкти — сітка іконок по 4 в ряд,
// назва під іконкою, червоний значок = прострочені задачі, крапка = горить/увага. Довгий тап — що зараз і чому.
import * as Haptics from 'expo-haptics';
import { nav } from '@/lib/nav';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { askText } from '@/components/AskText';
import { Logo } from '@/components/Logo';
import { Card, Empty, ErrorBar, Group, Header, IconBtn, Loading, Screen, Search, Segmented } from '@/components/ui';
import { api, useData } from '@/lib/api';
import { useOnTasksChanged } from '@/lib/events';
import { KINDS, type Kind } from '@/lib/kinds';
import { SP, TYPE, useTheme } from '@/lib/theme';

export type ClientBrief = {
  id: number; name: string; niche: string; kind: string; logo: string | null; status: string; statusUa: string; openTasks: number; overdue: number; debt: string | null;
  bad: number; flags: { text: string; level: string }[]; main: { text: string; tone: string } | null; nextStep: string | null;
  state?: { light: Light; now: string; why: string | null };
};
type Light = 'ok' | 'warn' | 'bad';
type Pulse = { leadsToday: number; leads7: number; leadsD: number | null; spend7: string | null; cpl: string | null; ok: number; warn: number; bad: number };
const LIGHT_RANK: Record<string, number> = { bad: 0, warn: 1, ok: 2 };
const MANY = 6;
const ORDER: Record<string, number> = { active: 0, lead: 1, paused: 2 };
const PROJECT_KINDS = KINDS.filter((k) => k.k !== 'personal');
type F = 'all' | Kind;

function addProject(reload: () => void) {
  askText({ title: 'Новий проєкт', placeholder: 'Клієнт, партнер або свій проєкт', ok: 'Далі' }).then((name) => {
    if (!name?.trim()) return;
    ActionSheetIOS.showActionSheetWithOptions({ title: name.trim(), options: [...PROJECT_KINDS.map((k) => k.one), 'Скасувати'], cancelButtonIndex: PROJECT_KINDS.length }, async (i) => {
      if (i >= PROJECT_KINDS.length) return;
      try {
        const r = await api<{ id: number }>('/api/mobile/clients', { method: 'POST', body: { name: name.trim(), kind: PROJECT_KINDS[i].k } });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        reload();
        nav.push(`/clients/${r.id}`);
      } catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
    });
  });
}

export default function Projects() {
  const t = useTheme();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<F>('all');
  const { data, error, refreshing, reload } = useData<{ clients: ClientBrief[]; pulse?: Pulse }>('/api/mobile/clients');
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));
  const all = data?.clients ?? [];
  const needle = q.trim().toLowerCase();
  const list = all
    .filter((c) => !needle || `${c.name} ${c.niche}`.toLowerCase().includes(needle))
    .filter((c) => kind === 'all' || (c.kind || 'client') === kind)
    .sort((a, b) => (ORDER[a.status] ?? 3) - (ORDER[b.status] ?? 3) || (LIGHT_RANK[a.state?.light ?? 'ok'] - LIGHT_RANK[b.state?.light ?? 'ok']) || a.name.localeCompare(b.name));
  const many = all.length > MANY;
  const seg = [{ k: 'all' as F, l: 'Всі' }, ...PROJECT_KINDS.filter((k) => all.some((c) => (c.kind || 'client') === k.k)).map((k) => ({ k: k.k as F, l: k.many }))];

  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)}>
      <Header title="Проєкти" sub={today()}>
        <IconBtn icon="plus" label="Новий проєкт" filled onPress={() => addProject(() => reload())} />
      </Header>
      {data?.pulse ? <PulseCard p={data.pulse} /> : null}
      {many ? <View style={{ marginTop: SP.l }}><Search value={q} onChange={setQ} /></View> : null}
      {many && seg.length > 2 ? <View style={{ marginTop: SP.m }}><Segmented items={seg} value={kind} onChange={setKind} /></View> : null}
      <ErrorBar error={error} hasData={!!data} onRetry={() => reload(true)} />
      {!data ? (error ? null : <Loading />) : null}
      {PROJECT_KINDS.map((g) => {
        const rows = list.filter((c) => (c.kind || 'client') === g.k);
        if (!rows.length) return null;
        return (
          <Group key={g.k} title={kind === 'all' ? g.many : undefined} count={kind === 'all' ? rows.length : undefined} style={kind === 'all' ? undefined : { marginTop: SP.l }}>
            <View style={s.grid}>{rows.map((c) => <ProjectTile key={c.id} c={c} />)}</View>
          </Group>
        );
      })}
      {data && !list.length ? <Empty text={needle ? 'Нічого не знайшов.' : 'Проєктів поки нема.'} icon="folder" /> : null}
    </Screen>
  );
}

const today = () => new Date().toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Kyiv' });
const lightColor = (t: ReturnType<typeof useTheme>, l: Light) => (l === 'bad' ? t.bad : l === 'warn' ? t.warn : t.ok);

/** «Сьогодні в компанії»: одна світла картка. Велика цифра — ліди сьогодні, під нею тиждень/реклама/ціна ліда, внизу світлофор словами. */
function PulseCard({ p }: { p: Pulse }) {
  const t = useTheme();
  const d = p.leadsD;
  const lights = ([['bad', p.bad, 'горить'], ['warn', p.warn, 'увага'], ['ok', p.ok, 'в порядку']] as const).filter(([, n]) => n > 0);
  return (
    <Card style={{ padding: SP.l, marginTop: SP.l, gap: SP.m }}>
      {p.spend7 || p.leads7 ? (<>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: SP.s }}>
        <Text style={[TYPE.large, { color: t.text, fontVariant: ['tabular-nums'] }]}>{p.leadsToday}</Text>
        <Text style={[TYPE.sub, { color: t.text2 }]}>{leadsWord(p.leadsToday)} сьогодні</Text>
      </View>
      <View style={s.pulseRow}>
        <Fact n={String(p.leads7)} l="за тиждень" extra={d ? `${d > 0 ? '↑' : '↓'}${Math.abs(d)}%` : undefined} extraColor={d && Math.abs(d) >= 10 ? (d > 0 ? t.ok : t.bad) : t.dim} />
        {p.spend7 ? <Fact n={p.spend7} l="реклама, тиждень" /> : null}
        {p.cpl ? <Fact n={p.cpl} l="ціна ліда" /> : null}
      </View>
      </>) : null}
      {lights.length ? (
        <View style={[s.pulseRow, { gap: SP.l }]}>
          {lights.map(([k, n, w]) => (
            <View key={k} style={s.light}>
              <View style={[s.dot, { backgroundColor: lightColor(t, k) }]} />
              <Text style={[TYPE.foot, { color: t.text2 }]}>{`${n} ${w}`}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}
function Fact({ n, l, extra, extraColor }: { n: string; l: string; extra?: string; extraColor?: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, gap: 1 }}>
      <Text style={[TYPE.headline, { color: t.text, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
        {n}{extra ? <Text style={[TYPE.foot, { color: extraColor, fontWeight: '600' }]}>{`  ${extra}`}</Text> : null}
      </Text>
      <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={1}>{l}</Text>
    </View>
  );
}
const leadsWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'лід' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'ліди' : 'лідів');

/** Плитка-«програма»: лого 60, назва під ним (1 рядок). Значок справа зверху: число прострочених (червоний, як у iPhone)
 *  або крапка світлофора, якщо горить/увага. Довгий тап — що зараз і чому (текст, який раніше був у рядку). */
function ProjectTile({ c }: { c: ClientBrief }) {
  const t = useTheme();
  // Стара відповідь сервера (без state) — як раніше, але без боргу.
  const light: Light = c.state?.light ?? (c.bad ? 'bad' : 'ok');
  const now = c.state?.now ?? (c.status !== 'active' ? c.statusUa : c.nextStep || c.niche || '');
  const why = c.state ? c.state.why : c.flags.find((f) => !/борг/i.test(f.text))?.text ?? null;
  const name = c.name.replace(/^Тест:\s*/, '');
  const peek = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const msg = [now, why, c.openTasks ? `Задач: ${c.openTasks}${c.overdue ? `, прострочено ${c.overdue}` : ''}` : ''].filter(Boolean).join('\n');
    ActionSheetIOS.showActionSheetWithOptions({ title: name, message: msg || undefined, options: ['Відкрити', 'Скасувати'], cancelButtonIndex: 1 }, (i) => { if (i === 0) nav.push(`/clients/${c.id}`); });
  };
  return (
    <Pressable onPress={() => nav.push(`/clients/${c.id}`)} onLongPress={peek} delayLongPress={350} accessibilityLabel={name}
      style={({ pressed }) => [s.tile, pressed && { opacity: 0.55 }]}>
      <View>
        <Logo name={c.name} kind={c.kind} logo={c.logo} size={60} />
        {c.overdue ? (
          <View style={[s.num, { backgroundColor: t.bad, borderColor: t.bg }]}>
            <Text style={s.numText}>{c.overdue > 99 ? '99+' : c.overdue}</Text>
          </View>
        ) : light !== 'ok' ? <View style={[s.badge, { backgroundColor: lightColor(t, light), borderColor: t.bg }]} /> : null}
      </View>
      <Text numberOfLines={1} style={[TYPE.cap, s.tileName, { color: t.text }]}>{name}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: SP.s, paddingTop: SP.l, paddingBottom: SP.s },
  tile: { width: '25%', alignItems: 'center', gap: 6, paddingBottom: SP.l, minHeight: 92 },
  tileName: { fontWeight: '500', textAlign: 'center', paddingHorizontal: 2, alignSelf: 'stretch' },
  badge: { position: 'absolute', right: -4, top: -4, width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  num: { position: 'absolute', right: -7, top: -7, minWidth: 22, height: 22, borderRadius: 11, borderWidth: 2, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  numText: { color: '#fff', fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  pulseRow: { flexDirection: 'row', alignItems: 'center', gap: SP.m },
  light: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
