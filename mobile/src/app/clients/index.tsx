// Список клієнтів: пошук, групи (активні / ліди / пауза), на кожному — що горить, ★ метрика, задачі, борг.
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card, Empty, Pill, Section } from '@/components/ui';
import { useData } from '@/lib/api';
import { tone, useTheme } from '@/lib/theme';

export type ClientBrief = {
  id: number; name: string; niche: string; status: string; statusUa: string; openTasks: number; overdue: number; debt: string | null;
  bad: number; flags: { text: string; level: string }[]; main: { text: string; tone: string } | null; nextStep: string | null;
};
const GROUPS = [{ k: 'active', l: 'Активні' }, { k: 'lead', l: 'Ліди' }, { k: 'paused', l: 'На паузі' }];

export default function Clients() {
  const t = useTheme();
  const [q, setQ] = useState('');
  const { data, error, refreshing, reload } = useData<{ clients: ClientBrief[] }>('/api/mobile/clients');
  const list = (data?.clients ?? []).filter((c) => !q.trim() || `${c.name} ${c.niche}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.page} keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} />}>
      <Text style={[s.h1, { color: t.text }]}>Клієнти</Text>
      <View style={[s.search, { backgroundColor: t.chip }]}>
        <SymbolView name="magnifyingglass" size={16} tintColor={t.dim} />
        <TextInput value={q} onChangeText={setQ} placeholder="Пошук" placeholderTextColor={t.dim} clearButtonMode="while-editing" style={{ flex: 1, fontSize: 16, color: t.text }} />
      </View>
      {error && !data ? <Text style={{ color: t.bad, marginTop: 16 }}>{error}</Text> : null}
      {!data ? <Card style={{ marginTop: 16 }}><Empty text="Завантажую…" /></Card> : null}
      {GROUPS.map((g) => {
        const rows = list.filter((c) => c.status === g.k);
        if (!rows.length) return null;
        return (
          <View key={g.k}>
            <Section title={g.l} right={`${rows.length}`} />
            <Card>
              {rows.map((c, i) => (
                <Pressable key={c.id} onPress={() => router.push(`/clients/${c.id}`)}
                  style={({ pressed }) => [s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }, pressed && { backgroundColor: t.chip }]}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {c.bad ? <View style={[s.dot, { backgroundColor: t.bad }]} /> : null}
                      <Text style={{ color: t.text, fontSize: 17, fontWeight: '600', flexShrink: 1 }}>{c.name}</Text>
                    </View>
                    {c.main ? <Text style={{ color: tone(t, c.main.tone), fontSize: 14 }}>★ {c.main.text}</Text> : c.niche ? <Text style={{ color: t.dim, fontSize: 14 }}>{c.niche}</Text> : null}
                    <View style={s.meta}>
                      {c.openTasks ? <Pill text={`задач ${c.openTasks}`} /> : null}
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
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
