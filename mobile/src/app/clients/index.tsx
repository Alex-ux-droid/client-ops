// Проєкти: клієнти, партнери, свої проєкти — окремими групами; фільтр за категорією, пошук, «+» — новий проєкт.
// На кожному — що горить, ★ метрика, задачі, борг; ліди й пауза — міткою.
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import * as Haptics from 'expo-haptics';
import { ActionSheetIOS, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KindChips } from '@/components/KindChips';
import { KINDS, type Kind } from '@/lib/kinds';
import { Card, Empty, Pill, Section } from '@/components/ui';
import { api, useData } from '@/lib/api';
import { tone, useTheme } from '@/lib/theme';

export type ClientBrief = {
  id: number; name: string; niche: string; kind: string; status: string; statusUa: string; openTasks: number; overdue: number; debt: string | null;
  bad: number; flags: { text: string; level: string }[]; main: { text: string; tone: string } | null; nextStep: string | null;
};
const ORDER: Record<string, number> = { active: 0, lead: 1, paused: 2 };
const PROJECT_KINDS = KINDS.filter((k) => k.k !== 'personal');

// «+»: назва → категорія → відкриваю картку нового проєкту.
function addProject(reload: () => void) {
  Alert.prompt('Новий проєкт', 'Назва: клієнт, партнер або свій проєкт', (name) => {
    if (!name?.trim()) return;
    ActionSheetIOS.showActionSheetWithOptions({ title: name.trim(), options: [...PROJECT_KINDS.map((k) => k.one), 'Скасувати'], cancelButtonIndex: PROJECT_KINDS.length }, async (i) => {
      if (i >= PROJECT_KINDS.length) return;
      try {
        const r = await api<{ id: number }>('/api/mobile/clients', { method: 'POST', body: { name: name.trim(), kind: PROJECT_KINDS[i].k } });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        reload();
        router.push(`/clients/${r.id}`);
      } catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
    });
  });
}

export default function Clients() {
  const t = useTheme();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const { data, error, refreshing, reload } = useData<{ clients: ClientBrief[] }>('/api/mobile/clients');
  const all = data?.clients ?? [];
  const counts = all.reduce<Partial<Record<Kind, number>>>((a, c) => { const k = (c.kind || 'client') as Kind; a[k] = (a[k] ?? 0) + 1; return a; }, {});
  const list = all
    .filter((c) => !q.trim() || `${c.name} ${c.niche}`.toLowerCase().includes(q.trim().toLowerCase()))
    .filter((c) => kind === 'all' || (c.kind || 'client') === kind)
    .sort((a, b) => (ORDER[a.status] ?? 3) - (ORDER[b.status] ?? 3) || b.bad - a.bad || a.name.localeCompare(b.name));

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.page} keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={[s.h1, { color: t.text, flex: 1 }]}>Проєкти</Text>
        <Pressable hitSlop={10} onPress={() => addProject(() => reload())} style={[s.plus, { backgroundColor: t.accent }]}>
          <SymbolView name="plus" size={16} weight="bold" tintColor="#fff" />
        </Pressable>
      </View>
      <View style={[s.search, { backgroundColor: t.chip }]}>
        <SymbolView name="magnifyingglass" size={16} tintColor={t.dim} />
        <TextInput value={q} onChangeText={setQ} placeholder="Пошук" placeholderTextColor={t.dim} clearButtonMode="while-editing" style={{ flex: 1, fontSize: 16, color: t.text }} />
      </View>
      <KindChips value={kind} onChange={setKind} counts={counts} total={all.length} />
      {error && !data ? <Text style={{ color: t.bad, marginTop: 16 }}>{error}</Text> : null}
      {!data ? <Card style={{ marginTop: 16 }}><Empty text="Завантажую…" /></Card> : null}
      {PROJECT_KINDS.map((g) => {
        const rows = list.filter((c) => (c.kind || 'client') === g.k);
        if (!rows.length) return null;
        return (
          <View key={g.k}>
            <Section title={g.many} right={`${rows.length}`} />
            <Card>
              {rows.map((c, i) => (
                <Pressable key={c.id} onPress={() => router.push(`/clients/${c.id}`)}
                  style={({ pressed }) => [s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }, pressed && { backgroundColor: t.chip }]}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={[s.dot, { backgroundColor: KINDS.find((k) => k.k === (c.kind || 'client'))?.color }]} />
                      <Text style={{ color: t.text, fontSize: 17, fontWeight: '600', flexShrink: 1 }}>{c.name}</Text>
                    </View>
                    {c.main ? <Text style={{ color: tone(t, c.main.tone), fontSize: 14 }}>★ {c.main.text}</Text> : c.niche ? <Text style={{ color: t.dim, fontSize: 14 }}>{c.niche}</Text> : null}
                    <View style={s.meta}>
                      {c.status !== 'active' ? <Pill text={c.statusUa} color={t.warn} /> : null}
                      {c.openTasks ? <Pill text={`задач ${c.openTasks}`} /> : null}
                      {c.bad ? <Pill text="горить" color={t.bad} /> : null}
                      {c.debt ? <Pill text={`борг ${c.debt}`} color={t.bad} /> : null}
                      {c.flags.filter((f) => f.text !== 'борг по оплаті').map((f) => <Pill key={f.text} text={f.text} color={f.level === 'bad' ? t.bad : t.warn} />)}
                    </View>
                  </View>
                  <SymbolView name="chevron.right" size={14} tintColor={t.dim} />
                </Pressable>
              ))}
            </Card>
          </View>
        );
      })}
      {data && !list.length ? <Card style={{ marginTop: 16 }}><Empty text="Нікого не знайшов." /></Card> : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 110 },
  h1: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  plus: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
