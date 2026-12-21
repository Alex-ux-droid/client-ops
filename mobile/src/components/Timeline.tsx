// Розклад по годинах для «Календаря» (вид День / Тиждень; вид Місяць — app/calendar/index.tsx).
// Задачі з часом стоять у своїх клітинках (блок = 1 година), без часу — рядком «Без часу» зверху.
// Тап по задачі — картка (тап по кружечку зліва — готово); довгий тап і тягни — інший час (крок 15 хв), у тижні — і інший день.
// Тап по порожній годині — «Нова задача» з цією датою й часом. Свайп по смузі днів — попередній / наступний день чи тиждень.
// Дані: /api/mobile/calendar?from&to (тиждень Пн–Нд), перенесення — PATCH /api/mobile/tasks { due_date, due_time }.
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Directions, GestureDetector, ScrollView, useExclusiveGestures, useFlingGesture, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ErrorBar, type Task } from '@/components/ui';
import { useData } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { addTaskSheet, useOnTasksChanged } from '@/lib/events';
import { openTask } from '@/lib/taskSheet';
import { kyivDay, patchTask, toggleDone } from '@/lib/taskOps';
import { R, SP, TYPE, useTheme, type Theme } from '@/lib/theme';

type Mode = 'day' | 'week';
export type CalView = 'month' | Mode;
const GUT = 44; // ліва колонка з годинами
const SNAP = 15; // крок перетягування, хв
const LEN = 60; // задача без тривалості займає годину
export const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
export const WD_LONG = ['понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота', 'неділя'];
export const MON = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
export const MON_G = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];

// ---------- Дати як рядки YYYY-MM-DD (без часових поясів) ----------
export const toD = (s: string) => new Date(s + 'T00:00:00Z');
export const fromD = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => fromD(new Date(toD(s).getTime() + n * 86400_000));
export const wdIdx = (s: string) => (toD(s).getUTCDay() + 6) % 7; // 0 = понеділок
export const monday = (s: string) => addDays(s, -wdIdx(s));
export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMin = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
/** Хвилини зараз за Києвом. */
const nowMin = () => { const d = new Date(Date.now() + 2 * 3600_000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };

/** Розкласти блоки дня по «доріжках», щоб задачі на той самий час стояли поруч, а не одна на одній. */
function lanes(tasks: Task[]) {
  const rows = tasks.map((x) => ({ x, start: toMin(x.time!), end: toMin(x.time!) + LEN, lane: 0, of: 1 })).sort((a, b) => a.start - b.start || a.x.id - b.x.id);
  let group: typeof rows = [], ends: number[] = [], maxEnd = -1;
  const close = () => { group.forEach((r) => { r.of = ends.length; }); group = []; ends = []; };
  for (const r of rows) {
    if (r.start >= maxEnd) close();
    let l = ends.findIndex((e) => e <= r.start);
    if (l < 0) { l = ends.length; ends.push(r.end); } else ends[l] = r.end;
    r.lane = l; group.push(r); maxEnd = Math.max(maxEnd, r.end);
  }
  close();
  return rows;
}

export default function Timeline({ mode, setMode, day, setDay }: { mode: Mode; setMode: (v: CalView) => void; day: string; setDay: (d: string | ((d: string) => string)) => void }) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const today = kyivDay(0);
  const [dragging, setDragging] = useState(false);
  const week = monday(day);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const { data, setData, error, reload } = useData<{ tasks: Task[] }>(`/api/mobile/calendar?from=${week}&to=${addDays(week, 6)}`);
  useOnTasksChanged(useCallback(() => { reload(); }, [reload]));
  const tasks = data?.tasks ?? [];

  const hourH = mode === 'day' ? 60 : 52;
  const cols = mode === 'day' ? [day] : days;
  const colW = (width - GUT - (mode === 'day' ? SP.s : 0)) / cols.length;

  // Прокрутка до «зараз» (сьогодні) або до 8:00.
  const scroll = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>(null);
  useEffect(() => {
    const y = (cols.includes(today) ? Math.max(0, nowMin() - 90) : 8 * 60) / 60 * hourH;
    const id = setTimeout(() => scroll.current?.scrollTo({ y, animated: false }), 0);
    return () => clearTimeout(id);
    // лише при зміні режиму/тижня, не на кожне оновлення даних
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, week]);

  const go = (dir: 1 | -1) => { haptic.select(); setDay((d) => addDays(d, dir * (mode === 'day' ? 1 : 7))); };
  const goNext = () => go(1), goPrev = () => go(-1);
  const flingL = useFlingGesture({ direction: Directions.LEFT, runOnJS: true, onActivate: goNext });
  const flingR = useFlingGesture({ direction: Directions.RIGHT, runOnJS: true, onActivate: goPrev });
  const fling = useExclusiveGestures(flingL, flingR);

  /** Перенести задачу (оптимістично: одразу на новому місці, потім сервер). */
  const move = (x: Task, date: string, time: string | null) => {
    if (x.due === date && x.time === time) return;
    if (data) setData({ ...data, tasks: data.tasks.map((y) => (y.id === x.id ? { ...y, due: date, time } : y)) });
    patchTask(x.id, { due_date: date, due_time: time }).then((ok) => { if (!ok) reload(); });
  };
  const pickHour = (x: Task) => {
    const hrs = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map((h) => hhmm(h * 60));
    ActionSheetIOS.showActionSheetWithOptions({ title: 'На яку годину?', message: x.title, options: [...hrs, 'Скасувати'], cancelButtonIndex: hrs.length },
      (i) => { if (i < hrs.length) move(x, x.due!, hrs[i]); });
  };
  /** Тап по порожньому місцю сітки → «Нова задача» на цей день і годину (крок 30 хв). */
  const tapGrid = (lx: number, ly: number) => {
    if (!Number.isFinite(lx) || !Number.isFinite(ly)) return;
    const ci = Math.min(cols.length - 1, Math.max(0, Math.floor(lx / colW)));
    const m = Math.min(23 * 60 + 30, Math.max(0, Math.floor((ly / hourH) * 2) * 30));
    haptic.select();
    addTaskSheet.open(null, false, { date: cols[ci], time: hhmm(m) });
  };

  const byDay = (d: string) => tasks.filter((x) => x.due === d);
  const untimed = (d: string) => byDay(d).filter((x) => !x.time);
  // Назва — місяць (як у вигляді «Місяць»); вибраний день видно на смузі днів нижче.
  const title = MON[Number((mode === 'day' ? day : days[3]).slice(5, 7)) - 1];
  const onToday = mode === 'day' ? day === today : days.includes(today);
  const nowY = (nowMin() / 60) * hourH;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: ins.top }}>
      {/* Верх: дата · День/Тиждень (додавати — велика «+» або тап по годині) */}
      <View style={s.top}>
        <Pressable onPress={() => { haptic.select(); setDay(today); }} style={{ flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 6 }} accessibilityLabel="До сьогодні">
          <Text style={[TYPE.title, { color: t.text }]} numberOfLines={1}>{title}</Text>
          {!onToday ? <Text style={[TYPE.foot, { color: t.text, fontWeight: '700', marginLeft: 4 }]}>· Сьогодні</Text> : null}
        </Pressable>
        <ViewToggle value={mode} onChange={setMode} />
      </View>

      {/* Смуга днів тижня: тап — цей день; свайп — далі/назад */}
      <GestureDetector gesture={fling}>
        <View style={[s.strip, { paddingLeft: mode === 'week' ? GUT : SP.s, paddingRight: mode === 'week' ? 0 : SP.s }]}>
          {days.map((d, i) => {
            const sel = mode === 'day' && d === day, isToday = d === today;
            const open = byDay(d).filter((x) => x.status !== 'done');
            const late = d < today && open.length > 0;
            return (
              <Pressable key={d} style={s.dayCell} onPress={() => { haptic.select(); setDay(d); setMode('day'); }}>
                <Text style={[TYPE.cap, { color: i > 4 ? t.dim : t.text2, fontWeight: '600' }]}>{WD[i]}</Text>
                <View style={[s.dayNum, sel && { backgroundColor: t.ink }, !sel && isToday && { borderWidth: 1.5, borderColor: t.text }]}>
                  <Text style={[TYPE.sub, { color: sel ? t.onInk : t.text, fontWeight: sel || isToday ? '700' : '500', fontVariant: ['tabular-nums'] }]}>{Number(d.slice(8))}</Text>
                </View>
                <View style={[s.mark, { backgroundColor: open.length ? (late ? t.bad : t.text) : 'transparent' }]} />
              </Pressable>
            );
          })}
        </View>
      </GestureDetector>

      <ErrorBar error={error} hasData={!!data} onRetry={() => reload(true)} />

      {/* Без часу */}
      {mode === 'day' ? (
        untimed(day).length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={s.allDay}>
            <Text style={[TYPE.cap, { color: t.dim, fontWeight: '600', alignSelf: 'center', width: GUT - SP.s }]}>Без{'\n'}часу</Text>
            {untimed(day).map((x) => <AllDayChip key={x.id} t={t} x={x} today={today} onLong={() => pickHour(x)} />)}
          </ScrollView>
        ) : null
      ) : days.some((d) => untimed(d).length) ? (
        <View style={[s.weekAllDay, { paddingLeft: GUT }]}>
          {days.map((d) => {
            const n = untimed(d).filter((x) => x.status !== 'done').length;
            return (
              <Pressable key={d} style={{ width: colW, alignItems: 'center' }} onPress={() => { setDay(d); setMode('day'); }}>
                {n ? <View style={[s.count, { backgroundColor: d < today ? t.badSoft : t.fill }]}><Text style={[TYPE.cap, { color: d < today ? t.bad : t.text, fontWeight: '700' }]}>{n}</Text></View> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.line }} />

      {/* Сітка по годинах */}
      <ScrollView ref={scroll as never} scrollEnabled={!dragging} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        <View style={{ height: 24 * hourH + 8, marginTop: 8 }}>
          {/* Порожнє місце: тап → нова задача */}
          <Pressable style={[StyleSheet.absoluteFill, { left: GUT }]} onPress={(e) => tapGrid(Number(e.nativeEvent.locationX), Number(e.nativeEvent.locationY))} accessibilityLabel="Додати задачу на цей час" />
          {Array.from({ length: 24 }, (_, h) => (
            <View key={h} pointerEvents="none" style={[s.hour, { top: h * hourH }]}>
              <Text style={[s.hourT, { color: t.dim }]}>{h ? hhmm(h * 60) : ''}</Text>
              <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: t.line }} />
            </View>
          ))}
          {mode === 'week' ? days.map((d, i) => i ? <View key={d} pointerEvents="none" style={[s.vline, { left: GUT + i * colW, height: 24 * hourH, backgroundColor: t.line }]} /> : null) : null}
          {/* Зараз */}
          {cols.includes(today) ? (
            <View pointerEvents="none" style={[s.now, { top: nowY - 4, left: GUT - 4 + (mode === 'week' ? cols.indexOf(today) * colW : 0), width: mode === 'week' ? colW + 4 : undefined, right: mode === 'week' ? undefined : SP.s }]}>
              <View style={[s.nowDot, { backgroundColor: t.text }]} />
              <View style={{ flex: 1, height: 1.5, backgroundColor: t.text }} />
            </View>
          ) : null}
          {/* Задачі з часом */}
          {cols.map((d, ci) => lanes(byDay(d).filter((x) => !!x.time)).map((r) => (
            <Block key={r.x.id} t={t} x={r.x} today={today} mode={mode} hourH={hourH} colW={colW} col={ci} cols={cols.length}
              left={GUT + ci * colW + (r.lane * colW) / r.of} width={colW / r.of} top={(r.start / 60) * hourH}
              onDrag={setDragging} onDrop={(dc, m) => move(r.x, cols[Math.min(cols.length - 1, Math.max(0, ci + dc))], hhmm(m))} />
          )))}
        </View>
      </ScrollView>
    </View>
  );
}

/** Перемикач вигляду календаря: Місяць · День · Тиждень (спільний для обох видів). */
export function ViewToggle({ value, onChange }: { value: CalView; onChange: (m: CalView) => void }) {
  const t = useTheme();
  return (
    <View style={[s.toggle, { backgroundColor: t.fill }]}>
      {([['month', 'Місяць'], ['day', 'День'], ['week', 'Тиждень']] as const).map(([k, l]) => (
        <Pressable key={k} onPress={() => { haptic.select(); onChange(k); }} accessibilityRole="button" accessibilityState={{ selected: value === k }}
          style={[s.toggleI, value === k && { backgroundColor: t.raised, shadowColor: '#0F172A', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } }]}>
          <Text style={[TYPE.foot, { color: t.text, fontWeight: '600' }]}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Підкладка задачі в календарі — світло-сіра (стиль А). */
const EVENT_BG = '#ECEEF1';

function AllDayChip({ t, x, today, onLong }: { t: Theme; x: Task; today: string; onLong: () => void }) {
  const done = x.status === 'done', late = !done && !!x.due && x.due < today;
  return (
    <Pressable onPress={() => openTask(x.id)} onLongPress={onLong} style={({ pressed }) => [s.chip, { backgroundColor: done ? t.fill : EVENT_BG }, pressed && { opacity: 0.7 }]}>
      {late ? <View style={[s.lateDot, { backgroundColor: t.bad }]} /> : null}
      {done ? <SymbolView name="checkmark" size={11} weight="bold" tintColor={t.ok} /> : null}
      <Text style={[TYPE.foot, { color: done ? t.dim : t.text, fontWeight: '600', maxWidth: 200, textDecorationLine: done ? 'line-through' : 'none' }]} numberOfLines={1}>{x.title}</Text>
    </Pressable>
  );
}

/** Задача в сітці: тап — картка (кружечок — готово), довгий тап і тягни — новий час (і день у тижні). */
function Block({ t, x, today, mode, hourH, colW, col, cols, left, width, top, onDrag, onDrop }: {
  t: Theme; x: Task; today: string; mode: Mode; hourH: number; colW: number; col: number; cols: number;
  left: number; width: number; top: number; onDrag: (on: boolean) => void; onDrop: (dayShift: number, min: number) => void;
}) {
  const start = toMin(x.time!);
  const done = x.status === 'done', late = !done && !!x.due && x.due < today;
  const h = Math.max(22, (LEN / 60) * hourH - 2);
  const [label, setLabel] = useState<string | null>(null);
  const tx = useSharedValue(0), ty = useSharedValue(0), lift = useSharedValue(0), last = useSharedValue(-1);

  const begin = () => { haptic.snap(); onDrag(true); };
  const tick = (m: number) => { haptic.select(); setLabel(hhmm(m)); };
  const end = (dc: number, m: number, moved: boolean) => {
    onDrag(false); setLabel(null);
    if (moved) { haptic.success(); onDrop(dc, m); }
    tx.value = 0; ty.value = 0; lift.value = 0; last.value = -1;
  };
  const pan = usePanGesture({
    activateAfterLongPress: 280,
    onActivate: () => { 'worklet'; lift.value = 1; runOnJS(begin)(); },
    onUpdate: (e) => {
      'worklet';
      const m = Math.min(24 * 60 - SNAP, Math.max(0, Math.round((start + (e.translationY / hourH) * 60) / SNAP) * SNAP));
      const dc = mode === 'week' ? Math.min(cols - 1 - col, Math.max(-col, Math.round(e.translationX / colW))) : 0;
      ty.value = ((m - start) / 60) * hourH; tx.value = dc * colW;
      if (m * 10 + dc + 5 !== last.value) { last.value = m * 10 + dc + 5; runOnJS(tick)(m); }
    },
    onDeactivate: (e) => {
      'worklet';
      const m = Math.min(24 * 60 - SNAP, Math.max(0, Math.round((start + (e.translationY / hourH) * 60) / SNAP) * SNAP));
      const dc = mode === 'week' ? Math.min(cols - 1 - col, Math.max(-col, Math.round(e.translationX / colW))) : 0;
      runOnJS(end)(dc, m, !e.canceled && (m !== start || dc !== 0));
    },
    onFinalize: () => { 'worklet'; if (lift.value) { lift.value = 0; runOnJS(end)(0, start, false); } },
  });
  const tap = useTapGesture({
    runOnJS: true,
    onActivate: (e) => {
      if (mode === 'day' && e.x < 30) toggleDone(x);
      else openTask(x.id);
    },
  });
  const gesture = useExclusiveGestures(pan, tap);
  const anim = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: lift.value ? 1.03 : 1 }],
    zIndex: lift.value ? 10 : 1,
    shadowOpacity: lift.value ? 0.25 : 0,
  }));

  // Як в Apple Календарі: світла підкладка + смужка зліва; темний — лише те, що зараз у роботі.
  const doing = x.status === 'doing';
  const bg = done ? t.fill : doing ? t.ink : EVENT_BG;
  const fg = done ? t.dim : doing ? t.onInk : t.text;
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[s.block, { left: left + 1, width: width - 3, top: top + 1, height: h, backgroundColor: bg, borderLeftWidth: 3, borderLeftColor: late ? t.bad : done ? 'transparent' : t.text }, anim]}>
        {mode === 'day' ? (
          <View style={s.blockRow}>
            <SymbolView name={done ? 'checkmark.circle.fill' : 'circle'} size={18} tintColor={done ? t.ok : fg} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.bt, { color: fg, textDecorationLine: done ? 'line-through' : 'none' }]} numberOfLines={h > 44 ? 2 : 1}>{x.title}</Text>
              <Text style={[s.bs, { color: late ? t.bad : fg, opacity: late ? 1 : 0.65 }]} numberOfLines={1}>
                {label ?? x.time}{x.client ? ` · ${x.client}` : ''}{x.status === 'doing' ? ' · у роботі' : ''}
              </Text>
            </View>
          </View>
        ) : (
          <>
            <Text style={[s.wt, { color: fg, textDecorationLine: done ? 'line-through' : 'none' }]} numberOfLines={3}>{x.title}</Text>
            {label ? <Text style={[s.wt, { color: fg, fontWeight: '700' }]}>{label}</Text> : null}
          </>
        )}
      </Animated.View>
    </GestureDetector>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: SP.s, paddingLeft: SP.screen, paddingRight: SP.s, paddingTop: SP.xs, minHeight: 48 },
  toggle: { flexDirection: 'row', borderRadius: 9, padding: 2 },
  toggleI: { paddingHorizontal: 10, minHeight: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  strip: { flexDirection: 'row', paddingTop: SP.xs, paddingBottom: SP.xs },
  dayCell: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 2 },
  dayNum: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 4, height: 4, borderRadius: 2 },
  allDay: { gap: SP.s, paddingHorizontal: SP.s, paddingBottom: SP.s, paddingTop: 2, alignItems: 'center' },
  weekAllDay: { flexDirection: 'row', paddingBottom: SP.s },
  count: { minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: SP.m, minHeight: 32, borderRadius: R.item },
  lateDot: { width: 6, height: 6, borderRadius: 3 },
  hour: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', height: 14, marginTop: -7 },
  hourT: { width: GUT, fontSize: 12, fontVariant: ['tabular-nums'], textAlign: 'right', paddingRight: 6 },
  vline: { position: 'absolute', top: 0, width: StyleSheet.hairlineWidth },
  now: { position: 'absolute', flexDirection: 'row', alignItems: 'center', height: 8, zIndex: 5 },
  nowDot: { width: 8, height: 8, borderRadius: 4 },
  block: { position: 'absolute', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 4, overflow: 'hidden', borderCurve: 'continuous', shadowColor: '#000', shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  blockRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 1 },
  bt: { fontSize: 15, fontWeight: '600', lineHeight: 19 },
  bs: { fontSize: 13, marginTop: 1 },
  wt: { fontSize: 12, fontWeight: '600', lineHeight: 15 },
});
