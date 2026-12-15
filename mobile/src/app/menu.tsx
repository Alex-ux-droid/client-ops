// Меню — все другорядне, щоб не заважало на Центрі: профіль і здоровʼя системи, налаштування, промпт «Над чим я працюю»,
// «Підтверди», помилки (що треба мені — вже задачі), журнал (що полагоджено само), оновлення. Дані: /api/mobile/menu.
import * as Haptics from 'expo-haptics';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/ui';
import { api, useData } from '@/lib/api';
import { settingsSheet } from '@/lib/events';
import { PROMPT_HINT, sharePrompt } from '@/lib/sharePrompt';
import { useTheme } from '@/lib/theme';

type Menu = {
  health: { ok: boolean; version: string; updated: string; backup: string | null; errorsOpen: number; agent: boolean };
  confirms: { id: number; client: string; kind: string; title: string; evidence: string }[];
  errors: { id: number; text: string; app: string; who: string }[];
  journal: { id: number; text: string; app: string; note: string; at: string | null }[];
  updates: { id: number; title: string; body: string; at: string }[];
};
const VERSION: string = require('../../app.json').expo.version;
const dm = (s: string | null) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}` : '');

export default function MenuScreen() {
  const t = useTheme();
  const { data: d, setData, error, refreshing, reload } = useData<Menu>('/api/mobile/menu');
  const [more, setMore] = useState<Record<string, boolean>>({});
  const decide = async (id: number, op: 'ok' | 'skip') => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setData((x) => x && { ...x, confirms: x.confirms.filter((c) => c.id !== id) });
    await api('/api/mobile/confirm', { method: 'POST', body: { id, op } }).catch((e) => Alert.alert('Не вийшло', String(e.message)));
  };
  const cut = <T,>(k: string, l: T[]) => (more[k] ? l : l.slice(0, 5));
  const More = ({ k, n }: { k: string; n: number }) => (n > 5 && !more[k]
    ? <Text onPress={() => setMore((m) => ({ ...m, [k]: true }))} style={[s.more, { color: t.accent }]}>Показати всі {n}</Text> : null);

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.page}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} />}>
      {/* Профіль + здоровʼя */}
      <Card style={s.prof}>
        <View style={[s.ava, { backgroundColor: t.accent }]}><Text style={s.avaT}>С</Text></View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ color: t.text, fontSize: 20, fontWeight: '800' }}>Саша</Text>
          {d ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={[s.dot, { backgroundColor: d.health.ok ? t.ok : t.warn }]} />
              <Text style={{ color: t.dim, fontSize: 14 }}>{d.health.ok ? 'Система працює' : 'Є що зробити тобі'}</Text>
            </View>
          ) : <Text style={{ color: error ? t.bad : t.dim, fontSize: 14 }}>{error ?? 'Завантажую…'}</Text>}
        </View>
      </Card>
      {d ? (
        <View style={s.stats}>
          <Stat l="додаток" v={VERSION} />
          <Stat l="сервер" v={dm(d.health.updated)} />
          <Stat l="бекап" v={dm(d.health.backup) || '—'} />
          <Stat l="помилки" v={String(d.health.errorsOpen)} />
        </View>
      ) : null}

      <Card style={{ marginTop: 16 }}>
        <Row icon="gearshape" text="Налаштування" sub="тема, пуші, вихід" onPress={() => settingsSheet.open()} />
        <Row icon="text.bubble" text="Над чим я працюю" sub={PROMPT_HINT} onPress={() => sharePrompt('work')} top />
      </Card>

      {d?.confirms.length ? (
        <Group title="Підтверди" n={d.confirms.length}>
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
        </Group>
      ) : null}

      {d ? (
        <Group title="Помилки" n={d.errors.length}>
          {d.errors.length ? cut('err', d.errors).map((e, i) => <Line key={e.id} top={i > 0} title={e.text} sub={`${e.app} · ${e.who}`} />)
            : <Text style={[s.none, { color: t.dim }]}>Нема. Все працює.</Text>}
          <More k="err" n={d.errors.length} />
        </Group>
      ) : null}

      {d ? (
        <Group title="Журнал · полагоджено" n={d.journal.length}>
          {d.journal.length ? cut('jr', d.journal).map((e, i) => <Line key={e.id} top={i > 0} title={e.text} sub={[e.app, dm(e.at), e.note].filter(Boolean).join(' · ')} ok />)
            : <Text style={[s.none, { color: t.dim }]}>За 2 тижні нічого не ламалось.</Text>}
          <More k="jr" n={d.journal.length} />
        </Group>
      ) : null}

      {d?.updates.length ? (
        <Group title="Що нового в системі">
          {cut('up', d.updates).map((u, i) => <Line key={u.id} top={i > 0} title={u.title} sub={dm(u.at)} onPress={() => Alert.alert(u.title, u.body)} />)}
          <More k="up" n={d.updates.length} />
        </Group>
      ) : null}
    </ScrollView>
  );
}

function Group({ title, n, children }: { title: string; n?: number; children: ReactNode }) {
  const t = useTheme();
  return (
    <>
      <View style={s.label}>
        <Text style={[s.labelT, { color: t.dim }]}>{title}</Text>
        {n ? <Text style={{ color: t.dim, fontSize: 14 }}>{n}</Text> : null}
      </View>
      <Card>{children}</Card>
    </>
  );
}

function Row({ icon, text, sub, onPress, top }: { icon: SFSymbol; text: string; sub?: string; onPress: () => void; top?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.row, top && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }, pressed && { opacity: 0.6 }]}>
      <SymbolView name={icon} size={20} tintColor={t.accent} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>{text}</Text>
        {sub ? <Text style={{ color: t.dim, fontSize: 13 }} numberOfLines={2}>{sub}</Text> : null}
      </View>
      <SymbolView name="chevron.right" size={13} tintColor={t.dim} />
    </Pressable>
  );
}

function Line({ title, sub, top, ok, onPress }: { title: string; sub?: string; top?: boolean; ok?: boolean; onPress?: () => void }) {
  const t = useTheme();
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={[s.line, top && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
      {ok ? <SymbolView name="checkmark.circle.fill" size={18} tintColor={t.ok} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: t.text, fontSize: 15 }} numberOfLines={2}>{title}</Text>
        {sub ? <Text style={{ color: t.dim, fontSize: 13 }} numberOfLines={2}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
}

function Stat({ l, v }: { l: string; v: string }) {
  const t = useTheme();
  return (
    <Card style={s.stat}>
      <Text style={{ color: t.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] }} numberOfLines={1}>{v}</Text>
      <Text style={{ color: t.dim, fontSize: 12 }}>{l}</Text>
    </Card>
  );
}

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 140 },
  prof: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  ava: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  avaT: { color: '#fff', fontSize: 24, fontWeight: '800' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 10 },
  stat: { flex: 1, padding: 10, gap: 1, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  label: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 24, marginBottom: 8, paddingHorizontal: 4 },
  labelT: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  none: { padding: 14, fontSize: 15 },
  more: { padding: 14, paddingTop: 4, fontSize: 15, fontWeight: '600' },
  cf: { padding: 14, gap: 4 },
  cfB: { flexDirection: 'row', gap: 10, marginTop: 8 },
  cfBtn: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
});
