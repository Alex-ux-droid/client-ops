// «Календар» (21.12, Саша: «зробити як у TickTick, тільки кольори наші»).
// Вид «Місяць»: зверху сітка місяця Пн–Нд (крапка під днем — є задачі: чорна — відкриті, червона — прострочені, зелена — усе зроблено),
// сьогодні — в обвідці, вибраний день — чорне коло. Свайп вліво/вправо — інший місяць; свайп сітки вгору — згорнути в тиждень, вниз — розгорнути.
// Під сіткою — задачі вибраного дня (галочки, свайпи як усюди), порожньо — «Вільний день». Велика «+» додає саме на вибраний день.
// Вид «День» / «Тиждень» — розклад по годинах (components/Timeline). Цілі місяця — рядок «Цілі …» → екран «Цілі» (колишній «План»).
// Дані: /api/mobile/calendar?from&to (сітка ≤ 42 дні), цілі — /api/mobile/plan?period=month (лише лічильник).
import { SymbolView } from 'expo-symbols';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Directions, GestureDetector, ScrollView, useExclusiveGestures, useFlingGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Timeline, { MON, MON_G, WD, WD_LONG, ViewToggle, addDays, monday, wdIdx, type CalView } from '@/components/Timeline';
import { ErrorBar, Loading, TaskRow, type Task } from '@/components/ui';
import { Enter } from '@/components/Enter';
import { useData } from '@/lib/api';
import { setFabDay, useOnTasksChanged } from '@/lib/events';
import { haptic } from '@/lib/haptics';
import { nav } from '@/lib/nav';
import { kyivDay } from '@/lib/taskOps';
import { SP, TYPE, useTheme } from '@/lib/theme';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const first = (d: string) => d.slice(0, 8) + '01';
const daysIn = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate();
/** Той самий місяць ± n, перше число. */
const shiftMonth = (d: string, n: number) => { const x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + n, 1)); return x.toISOString().slice(0, 10); };

export default function CalendarScreen() {
  const today = kyivDay(0);
  const { day: linkDay } = useLocalSearchParams<{ day?: string }>();
  const [view, setView] = useState<CalView>('month');
  const [day, setDay] = useState(today);
  // Посилання з віджета (clientops://widget?day=…) — одразу на цей день.
  useEffect(() => { if (linkDay && DAY.test(linkDay)) { setDay(linkDay); setView('month'); } }, [linkDay]);
  // Поки Календар відкритий — велика «+» кладе задачу на вибраний день.
  useFocusEffect(useCallback(() => { setFabDay(day); return () => setFabDay(null); }, [day]));
  if (view !== 'month') return <Timeline mode={view} setMode={setView} day={day} setDay={setDay} />;
  return <Month day={day} setDay={setDay} setView={setView} />;
}

function Month({ day, setDay, setView }: { day: string; setDay: (d: string) => void; setView: (v: CalView) => void }) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const today = kyivDay(0);
  const [folded, setFolded] = useState(false); // згорнуто в один тиждень

  const m1 = first(day);
  const start = monday(m1);
  const rows = Math.ceil((wdIdx(m1) + daysIn(m1)) / 7);
  const end = addDays(start, rows * 7 - 1);
  const { data, error, refreshing, reload } = useData<{ tasks: Task[] }>(`/api/mobile/calendar?from=${start}&to=${end}`);
  const goals = useData<{ label: string; stats: { goals: number; goalsDone: number } }>(`/api/mobile/plan?period=month&at=${m1}`);
  useOnTasksChanged(useCallback(() => { reload(); goals.reload(); }, [reload, goals.reload]));

  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const x of data?.tasks ?? []) if (x.due) m.set(x.due, [...(m.get(x.due) ?? []), x]);
    return m;
  }, [data]);

  // Свайпи: вліво/вправо — місяць (у згорнутому — тиждень), вгору — згорнути, вниз — розгорнути.
  const step = (dir: 1 | -1) => {
    haptic.select();
    if (folded) return setDay(addDays(day, dir * 7));
    const m = shiftMonth(day, dir);
    setDay(m.slice(0, 7) === today.slice(0, 7) ? today : m);
  };
  const fl = useFlingGesture({ direction: Directions.LEFT, runOnJS: true, onActivate: () => step(1) });
  const fr = useFlingGesture({ direction: Directions.RIGHT, runOnJS: true, onActivate: () => step(-1) });
  const fu = useFlingGesture({ direction: Directions.UP, runOnJS: true, onActivate: () => { if (!folded) { haptic.select(); setFolded(true); } } });
  const fd = useFlingGesture({ direction: Directions.DOWN, runOnJS: true, onActivate: () => { if (folded) { haptic.select(); setFolded(false); } } });
  const fling = useExclusiveGestures(fl, fr, fu, fd);

  const weeks = Array.from({ length: rows }, (_, r) => Array.from({ length: 7 }, (_, i) => addDays(start, r * 7 + i)));
  const shown = folded ? [Array.from({ length: 7 }, (_, i) => addDays(monday(day), i))] : weeks;

  const list = (byDay.get(day) ?? []).slice().sort((a, b) =>
    Number(a.status === 'done') - Number(b.status === 'done')
    || (a.time ?? '99').localeCompare(b.time ?? '99')
    || Number(b.priority === 'high') - Number(a.priority === 'high')
    || a.id - b.id);
  const open = list.filter((x) => x.status !== 'done').length;
  const dayTitle = `${day === today ? 'Сьогодні' : day === kyivDay(1) ? 'Завтра' : day === kyivDay(-1) ? 'Вчора' : cap(WD_LONG[wdIdx(day)])}, ${+day.slice(8)} ${MON_G[+day.slice(5, 7) - 1]}`;
  const year = day.slice(0, 4) !== today.slice(0, 4) ? ` ${day.slice(0, 4)}` : '';
  const g = goals.data?.stats;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: ins.top }}>
      {/* Верх: місяць (тап — до сьогодні) · Місяць/День/Тиждень */}
      <View style={s.top}>
        <Pressable onPress={() => { haptic.select(); setDay(today); }} style={s.titleBtn} accessibilityLabel="До сьогодні">
          <Text style={[TYPE.title, { color: t.text }]} numberOfLines={1}>{MON[+m1.slice(5, 7) - 1]}{year}</Text>
          {m1 !== first(today) || (folded && monday(day) !== monday(today)) ? <Text style={[TYPE.foot, { color: t.text, fontWeight: '700' }]}>· Сьогодні</Text> : null}
        </Pressable>
        <ViewToggle value="month" onChange={setView} />
      </View>

      {/* Сітка місяця */}
      <GestureDetector gesture={fling}>
        <View style={s.grid} collapsable={false}>
          <View style={s.wd}>
            {WD.map((w, i) => <Text key={w} style={[s.wdT, { color: i > 4 ? t.dim : t.text2 }]}>{w}</Text>)}
          </View>
          {shown.map((w) => (
            <View key={w[0]} style={s.week}>
              {w.map((d) => {
                const sel = d === day, isToday = d === today, out = d.slice(0, 7) !== m1.slice(0, 7) && !folded;
                const xs = byDay.get(d) ?? [];
                const left = xs.filter((x) => x.status !== 'done').length;
                const dot = !xs.length ? null : left ? (d < today ? t.bad : t.text) : t.ok;
                return (
                  <Pressable key={d} style={s.cell} onPress={() => { haptic.select(); setDay(d); }}
                    accessibilityLabel={`${+d.slice(8)} ${MON_G[+d.slice(5, 7) - 1]}${left ? `, задач: ${left}` : ''}`} accessibilityState={{ selected: sel }}>
                    <View style={[s.num, sel && { backgroundColor: t.ink }, !sel && isToday && { borderWidth: 1.5, borderColor: t.text }]}>
                      <Text style={[s.numT, { color: sel ? t.onInk : out ? t.dim : t.text, fontWeight: sel || isToday ? '700' : '500', opacity: out && !sel ? 0.55 : 1 }]}>{+d.slice(8)}</Text>
                    </View>
                    <View style={[s.dot, { backgroundColor: dot ?? 'transparent', opacity: out ? 0.5 : 1 }]} />
                  </Pressable>
                );
              })}
            </View>
          ))}
          {/* Ручка: тап — згорнути / розгорнути */}
          <Pressable onPress={() => { haptic.select(); setFolded((v) => !v); }} hitSlop={6} style={s.handle} accessibilityLabel={folded ? 'Показати весь місяць' : 'Згорнути в тиждень'}>
            <SymbolView name={folded ? 'chevron.compact.down' : 'chevron.compact.up'} size={22} tintColor={t.dim} />
          </Pressable>
        </View>
      </GestureDetector>
      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.line }} />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { reload(true); goals.reload(true); }} />}>
        <ErrorBar error={error} hasData={!!data} onRetry={() => reload(true)} />

        {/* Цілі місяця — лише якщо вони є (порожніх «Додати ціль» нема) */}
        {g && g.goals > 0 ? (
          <Pressable onPress={() => nav.navigate('/calendar/goals')} style={({ pressed }) => [s.goals, { backgroundColor: t.soft }, pressed && { opacity: 0.7 }]} accessibilityRole="button">
            <SymbolView name="target" size={17} tintColor={g.goalsDone === g.goals ? t.ok : t.text} />
            <Text style={[TYPE.sub, { color: t.text, fontWeight: '600', flex: 1 }]} numberOfLines={1}>Цілі на {MON[+m1.slice(5, 7) - 1].toLowerCase()}</Text>
            <Text style={[TYPE.foot, { color: g.goalsDone === g.goals ? t.ok : t.dim, fontWeight: '600', fontVariant: ['tabular-nums'] }]}>{g.goalsDone}/{g.goals}</Text>
            <SymbolView name="chevron.right" size={12} weight="semibold" tintColor={t.dim} />
          </Pressable>
        ) : null}

        <View style={s.dayHead}>
          <Text style={[TYPE.headline, { color: t.text, flex: 1 }]} numberOfLines={1}>{dayTitle}</Text>
          {list.length ? <Text style={[TYPE.foot, { color: t.dim, fontVariant: ['tabular-nums'] }]}>{open ? `${open} з ${list.length}` : 'усе зроблено'}</Text> : null}
        </View>

        {!data ? (error ? null : <Loading rows={3} />) : list.length ? (
          <View style={s.list}>
            {list.map((x, i) => <TaskRow key={x.id} task={x} first={i === 0} index={i} />)}
          </View>
        ) : (
          <Enter key={day} from="down" duration={220}>
            <View style={s.free}>
              <View style={[s.freeIcon, { backgroundColor: t.soft }]}>
                <SymbolView name={day < today ? 'checkmark' : 'sun.max'} size={26} tintColor={t.dim} />
              </View>
              <Text style={[TYPE.headline, { color: t.text }]}>{day < today ? 'Задач не було' : 'Вільний день'}</Text>
              <Text style={[TYPE.foot, { color: t.dim, textAlign: 'center' }]}>{day < today ? ' ' : '«+» додасть задачу на цей день'}</Text>
            </View>
          </Enter>
        )}

        {/* Цілей ще нема — тихе посилання, без порожніх блоків */}
        {g && !g.goals ? (
          <Pressable onPress={() => nav.navigate('/calendar/goals')} hitSlop={6} style={s.goalsLink}>
            <SymbolView name="target" size={14} tintColor={t.dim} />
            <Text style={[TYPE.foot, { color: t.dim, fontWeight: '600' }]}>Цілі на місяць</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: SP.s, paddingLeft: SP.screen, paddingRight: SP.s, paddingTop: SP.xs, minHeight: 48 },
  titleBtn: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  grid: { paddingHorizontal: SP.s, paddingTop: SP.s },
  wd: { flexDirection: 'row', paddingBottom: SP.xs },
  wdT: { flex: 1, textAlign: 'center', fontSize: 13, fontWeight: '600' },
  week: { flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 3, minHeight: 46, gap: 2 },
  num: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  numT: { fontSize: 17, fontVariant: ['tabular-nums'] },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  handle: { alignSelf: 'center', height: 22, width: 60, alignItems: 'center', justifyContent: 'center' },
  page: { paddingHorizontal: SP.screen, paddingTop: SP.m, paddingBottom: 140 }, // місце під «+»
  goals: { flexDirection: 'row', alignItems: 'center', gap: SP.s, paddingHorizontal: SP.m, minHeight: 44, borderRadius: 12, marginBottom: SP.m },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: SP.s, paddingHorizontal: SP.xs, marginBottom: SP.xs },
  list: { marginHorizontal: -SP.m },
  free: { alignItems: 'center', gap: SP.s, paddingTop: SP.xxl, paddingHorizontal: SP.xl },
  freeIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: SP.xs },
  goalsLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: SP.xxl, minHeight: 44 },
});
