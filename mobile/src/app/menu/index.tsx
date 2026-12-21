// «Профіль» (була «Ще»): хто я → «Мені винні» (дебіторка одразу на екрані, 21.12 Саша) → мій тиждень → робочі розділи → налаштування і «Система».
// Принцип (Саша 19.12): без зайвого. Рядок «Підтверди» — тільки коли є що підтверджувати. Дані — /api/mobile/menu?tool=index.
import { nav } from '@/lib/nav';
import { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Logo } from '@/components/Logo';
import { ErrorBar, Group, Row, Screen, Sep } from '@/components/ui';
import { useData } from '@/lib/api';
import { settingsSheet, useOnTasksChanged } from '@/lib/events';
import { mins } from '@/lib/taskOps';
import { ASPHALT, PAGE, R, SP, TYPE, useTheme } from '@/lib/theme';

type Index = {
  confirms: number; errors: { critical: number; action: number; watch: number }; debt: string | null;
  version: string; updated: string; backup: string | null; backupError: string | null;
  week?: { done: number; prev: number; minutes: number; days: number[] };
  owed?: { total: string | null; received: string; upcoming: string | null; list: { clientId: number; client: string; amount: string; days: number; logo: string | null }[] };
};
const go = (tool: string) => nav.push(`/menu/${tool}`);

export default function Profile() {
  const t = useTheme();
  const { data: d, error, refreshing, reload } = useData<Index>('/api/mobile/menu?tool=index');
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));
  const errN = d ? d.errors.critical + d.errors.action : 0;
  const sysText = !d ? undefined : errN ? `потрібна дія: ${errN}` : d.backupError ? 'бекап не пройшов' : 'все працює';
  const sysBad = !!d && (errN > 0 || !!d.backupError);

  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)}>
      <ErrorBar error={error} hasData={!!d} onRetry={() => reload(true)} />

      {/* Хто я */}
      <View style={s.me}>
        <View style={[s.ava, { backgroundColor: ASPHALT }]}><Text style={[TYPE.title, { color: '#FFFFFF' }]}>С</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={[TYPE.title, { color: t.text }]}>Саша</Text>
          <Text style={[TYPE.foot, { color: t.dim }]}>{new Date().toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
        </View>
      </View>

      <Owed o={d?.owed} />

      <Week w={d?.week} />

      <Group>
        {d?.confirms ? <Row first icon="checkmark.seal.fill" title="Підтверди" sub="що Джері знайшов у чатах" value={String(d.confirms)} valueColor={PAGE.text} onPress={() => go('confirm')} /> : null}
        <Row first={!d?.confirms} icon="clock.arrow.circlepath" title="Історія подій" onPress={() => go('history')} />
        <Row icon="archivebox.fill" title="Архів" onPress={() => go('archive')} />
      </Group>

      <Group>
        <Row first icon="gearshape.fill" title="Налаштування" sub="сповіщення, вихід" onPress={() => settingsSheet.open()} />
        <Row icon={sysBad ? 'exclamationmark.triangle.fill' : 'cpu'} iconColor={sysBad ? PAGE.bad : undefined} title="Система"
          value={sysText} valueColor={sysBad ? PAGE.bad : PAGE.dim} onPress={() => go('system')} />
      </Group>
    </Screen>
  );
}

/** Мені винні: велика сума боргу (червона) або «ніхто не винен», під нею хто скільки і скільки днів, внизу — отримано за місяць і що ще чекаю.
 *  Тап по клієнту → його картка, «Усі гроші» → Фінанси. */
function Owed({ o }: { o?: Index['owed'] }) {
  const t = PAGE;
  return (
    <View style={[s.week, { backgroundColor: t.soft, paddingBottom: SP.s }]}>
      <View style={s.weekHead}>
        <Text style={[TYPE.section, { color: t.dim }]}>Мені винні</Text>
        {o?.list.length ? <Text style={[TYPE.foot, { color: t.dim }]}>{o.list.length === 1 ? '1 клієнт' : `${o.list.length} клієнти`}</Text> : null}
      </View>
      <Text style={[s.big, { color: o?.total ? t.bad : t.text }]}>{!o ? '—' : o.total ?? 'нікому'}</Text>
      {o?.list.map((x) => (
        <View key={x.clientId}>
          <Sep inset={0} />
          <Pressable onPress={() => nav.push(`/clients/${x.clientId}`)} accessibilityRole="button" accessibilityLabel={`${x.client} винен ${x.amount}, ${x.days} днів`}
            style={({ pressed }) => [s.debt, pressed && { opacity: 0.6 }]}>
            <Logo name={x.client} logo={x.logo} size={28} />
            <View style={{ flex: 1 }}>
              <Text style={[TYPE.body, { color: t.text }]} numberOfLines={1}>{x.client}</Text>
              <Text style={[TYPE.foot, { color: x.days > 14 ? t.bad : t.dim }]}>прострочено {x.days} дн.</Text>
            </View>
            <Text style={[TYPE.headline, { color: t.bad, fontVariant: ['tabular-nums'] }]}>{x.amount}</Text>
          </Pressable>
        </View>
      ))}
      <Sep inset={0} />
      <Pressable onPress={() => go('finance')} accessibilityRole="button" style={({ pressed }) => [s.debt, pressed && { opacity: 0.6 }]}>
        <Text style={[TYPE.foot, { color: t.dim, flex: 1 }]}>
          {o ? `Отримано цього місяця ${o.received}${o.upcoming ? ` · чекаю ще ${o.upcoming}` : ''}` : ' '}
        </Text>
        <Text style={[TYPE.foot, { color: t.text, fontWeight: '600' }]}>Усі гроші</Text>
      </Pressable>
    </View>
  );
}

/** Мій тиждень: світло-сірий блок — закрито задач, години в роботі, порівняння з минулим, 7 стовпчиків. Тап → Прогрес. */
function Week({ w }: { w?: Index['week'] }) {
  const t = PAGE;
  const diff = w ? w.done - w.prev : 0;
  const max = Math.max(1, ...(w?.days ?? [0]));
  return (
    <Pressable onPress={() => go('progress')} accessibilityRole="button" accessibilityLabel={w ? `Тиждень: закрито ${w.done} задач, у роботі ${mins(w.minutes)}` : 'Тиждень'}
      style={({ pressed }) => [s.week, { backgroundColor: t.soft }, pressed && { opacity: 0.85 }]}>
      <View style={s.weekHead}>
        <Text style={[TYPE.section, { color: t.dim }]}>Цей тиждень</Text>
        {w ? <Text style={[TYPE.foot, { color: t.dim }]}>{diff === 0 ? 'як минулого' : `${diff > 0 ? '+' : ''}${diff} проти минулого`}</Text> : null}
      </View>
      <View style={s.weekRow}>
        <View style={{ flex: 1 }}>
          <Text style={[s.big, { color: t.text }]}>{w ? w.done : '—'}</Text>
          <Text style={[TYPE.foot, { color: t.dim }]}>задач закрито</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[s.big, { color: t.text }]}>{w ? (w.minutes ? (w.minutes / 60).toFixed(w.minutes < 600 ? 1 : 0).replace('.', ',') : '0') : '—'}</Text>
          <Text style={[TYPE.foot, { color: t.dim }]}>годин у роботі</Text>
        </View>
        <View style={s.bars}>
          {(w?.days ?? Array(7).fill(0)).map((n, i) => (
            <View key={i} style={[s.bar, { height: 4 + (n / max) * 36, backgroundColor: t.text, opacity: i === 6 ? 1 : 0.45 }]} />
          ))}
        </View>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingTop: SP.m },
  ava: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  week: { marginTop: SP.l, borderRadius: R.card, padding: SP.l, gap: SP.m, borderCurve: 'continuous' },
  weekHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  weekRow: { flexDirection: 'row', alignItems: 'flex-end', gap: SP.m },
  big: { fontSize: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 40 },
  bar: { width: 6, borderRadius: 3 },
  debt: { flexDirection: 'row', alignItems: 'center', gap: SP.m, minHeight: 48, paddingVertical: SP.s },
});
