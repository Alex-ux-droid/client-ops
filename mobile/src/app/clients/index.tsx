// Проєкти: клієнти · партнери · свої. Компактні рядки: лого, назва, стан, активні задачі, критична проблема, борг.
// Фільтр категорії (сегменти), пошук, «+» — новий проєкт. Тап → картка проєкту.
import * as Haptics from 'expo-haptics';
import { nav } from '@/lib/nav';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { askText } from '@/components/AskText';
import { SymbolView } from 'expo-symbols';
import { Logo } from '@/components/Logo';
import { Empty, ErrorBar, Group, Header, IconBtn, Loading, Screen, Search, Segmented, Sep, Tag } from '@/components/ui';
import { api, useData } from '@/lib/api';
import { useOnTasksChanged } from '@/lib/events';
import { KINDS, type Kind } from '@/lib/kinds';
import { SP, TYPE, tone, useTheme } from '@/lib/theme';

export type ClientBrief = {
  id: number; name: string; niche: string; kind: string; logo: string | null; status: string; statusUa: string; openTasks: number; overdue: number; debt: string | null;
  bad: number; flags: { text: string; level: string }[]; main: { text: string; tone: string } | null; nextStep: string | null;
};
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
  const { data, error, refreshing, reload } = useData<{ clients: ClientBrief[] }>('/api/mobile/clients');
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));
  const all = data?.clients ?? [];
  const needle = q.trim().toLowerCase();
  const list = all
    .filter((c) => !needle || `${c.name} ${c.niche}`.toLowerCase().includes(needle))
    .filter((c) => kind === 'all' || (c.kind || 'client') === kind)
    .sort((a, b) => (ORDER[a.status] ?? 3) - (ORDER[b.status] ?? 3) || b.bad - a.bad || a.name.localeCompare(b.name));
  const seg = [{ k: 'all' as F, l: 'Всі' }, ...PROJECT_KINDS.filter((k) => all.some((c) => (c.kind || 'client') === k.k)).map((k) => ({ k: k.k as F, l: k.many }))];

  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)}>
      <Header title="Проєкти" sub={all.length ? `${all.length} у роботі` : undefined}>
        <IconBtn icon="plus" label="Новий проєкт" filled onPress={() => addProject(() => reload())} />
      </Header>
      <Search value={q} onChange={setQ} />
      {seg.length > 2 ? <View style={{ marginTop: SP.m }}><Segmented items={seg} value={kind} onChange={setKind} /></View> : null}
      <ErrorBar error={error} hasData={!!data} onRetry={() => reload(true)} />
      {!data ? (error ? null : <Loading />) : null}
      {PROJECT_KINDS.map((g) => {
        const rows = list.filter((c) => (c.kind || 'client') === g.k);
        if (!rows.length) return null;
        return (
          <Group key={g.k} title={kind === 'all' ? g.many : undefined} count={kind === 'all' ? rows.length : undefined} style={kind === 'all' ? undefined : { marginTop: SP.l }}>
            {rows.map((c, i) => <ProjectRow key={c.id} c={c} first={i === 0} />)}
          </Group>
        );
      })}
      {data && !list.length ? <Empty text={needle ? 'Нічого не знайшов.' : 'Проєктів поки нема.'} icon="folder" /> : null}
    </Screen>
  );
}

function ProjectRow({ c, first }: { c: ClientBrief; first: boolean }) {
  const t = useTheme();
  // Критична проблема — перша червона, крім боргу (борг окремо справа).
  const crit = c.flags.find((f) => f.level === 'bad' && !/борг/i.test(f.text));
  const state = c.status !== 'active' ? c.statusUa : c.main?.text || c.nextStep || c.niche || '';
  const stateColor = c.status !== 'active' ? t.warn : c.main ? tone(t, c.main.tone) : t.dim;
  return (
    <>
      {!first ? <Sep inset={SP.l + 40 + SP.m} /> : null}
      <Pressable onPress={() => nav.push(`/clients/${c.id}`)} style={({ pressed }) => [s.row, pressed && { backgroundColor: t.fill }]}>
        <Logo name={c.name} kind={c.kind} logo={c.logo} size={40} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text numberOfLines={1} style={[TYPE.headline, { color: t.text }]}>{c.name.replace(/^Тест:\s*/, '')}</Text>
          {state ? <Text numberOfLines={1} style={[TYPE.foot, { color: stateColor === t.text ? t.dim : stateColor }]}>{state}</Text> : null}
          {crit || c.debt ? (
            <View style={s.tags}>
              {crit ? <Tag text={crit.text} icon="exclamationmark.circle.fill" color={t.bad} bg={t.badSoft} /> : null}
              {c.debt ? <Tag text={`борг ${c.debt}`} icon="creditcard" color={t.bad} bg={t.badSoft} /> : null}
            </View>
          ) : null}
        </View>
        <View style={s.right}>
          {c.openTasks ? (
            <View style={s.count}>
              <SymbolView name="checklist" size={13} tintColor={c.overdue ? t.bad : t.dim} />
              <Text style={[TYPE.sub, { color: c.overdue ? t.bad : t.dim, fontVariant: ['tabular-nums'] }]}>{c.openTasks}</Text>
            </View>
          ) : null}
          <SymbolView name="chevron.right" size={13} weight="semibold" tintColor={t.dim} />
        </View>
      </Pressable>
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.l, paddingVertical: SP.m, minHeight: 64 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: SP.xs, marginTop: 2 },
  right: { flexDirection: 'row', alignItems: 'center', gap: SP.s },
  count: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
