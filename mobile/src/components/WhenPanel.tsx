// Дата й час одним дотиком (21.12, Саша: «час виставляти не можна»): два рядки «пігулок», гортаються вбік.
// Верхній — день (Сьогодні, Завтра, далі 2 тижні з днем тижня, Без дати), нижній — час кожні 30 хв (Без часу, 07:00–23:00).
// Вибране — чорне. Без нативних модулів (працює по повітрю, нова збірка не потрібна).
import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { haptic } from '@/lib/haptics';
import { kyivDay } from '@/lib/taskOps';
import { R, SP, TYPE, useTheme } from '@/lib/theme';

const WD = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const TIMES = Array.from({ length: 33 }, (_, i) => { const m = 7 * 60 + i * 30; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${m % 60 ? '30' : '00'}`; });
const PILL_W = 72; // час
const DAY_W = 56, WORD_W = 92; // день числом / «Сьогодні», «Завтра»

/** «Сьогодні» / «Завтра» / «Пн 28» / «12 січ» — коротко для кнопки. */
export function dayText(d: string | null) {
  if (!d) return 'Без дати';
  if (d === kyivDay(0)) return 'Сьогодні';
  if (d === kyivDay(1)) return 'Завтра';
  if (d === kyivDay(-1)) return 'Вчора';
  return `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]}`;
}

export function WhenPanel({ date, time, onChange }: { date: string | null; time: string | null; onChange: (date: string | null, time: string | null) => void }) {
  const t = useTheme();
  const days = Array.from({ length: 15 }, (_, i) => kyivDay(i));
  // Дата з Календаря може бути далеко — тоді вона першою.
  if (date && !days.includes(date)) days.unshift(date);
  const times = time && !TIMES.includes(time) ? [...TIMES, time].sort() : TIMES;
  const timeRef = useRef<{ scrollTo: (o: { x: number; animated?: boolean }) => void } | null>(null);
  const dateRef = useRef<{ scrollTo: (o: { x: number; animated?: boolean }) => void } | null>(null);
  const word = (d: string, i: number) => i < 2 && d === kyivDay(i);
  useEffect(() => {
    // Вибраний день — у полі зору (з Календаря може бути через тиждень-два).
    const di = date ? days.indexOf(date) : -1;
    if (di > 2) { let x = 0; for (let k = 0; k < di - 1; k++) x += (word(days[k], k) ? WORD_W : DAY_W) + SP.s; setTimeout(() => dateRef.current?.scrollTo({ x, animated: false }), 0); }
    const i = time ? times.indexOf(time) : times.indexOf('09:00');
    const id = setTimeout(() => timeRef.current?.scrollTo({ x: Math.max(0, (i + 1) * (PILL_W + SP.s) - 2 * (PILL_W + SP.s)), animated: false }), 0);
    return () => clearTimeout(id);
    // лише при відкритті
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const pill = (key: string, label: string, sub: string | null, on: boolean, press: () => void, w?: number) => (
    <Pressable key={key} onPress={() => { haptic.select(); press(); }} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={({ pressed }) => [s.pill, w ? { width: w } : null, { backgroundColor: on ? t.ink : t.fill }, pressed && !on && { opacity: 0.6 }]}>
      {sub ? <Text style={[TYPE.cap, { color: on ? t.onInk : t.dim, fontWeight: '600' }]}>{sub}</Text> : null}
      <Text style={[TYPE.sub, { color: on ? t.onInk : t.text, fontWeight: '600', fontVariant: ['tabular-nums'] }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: SP.s }}>
      <ScrollView ref={dateRef as never} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row} keyboardShouldPersistTaps="handled">
        {days.map((d, i) => pill(d, word(d, i) ? dayText(d) : `${+d.slice(8)}`, word(d, i) ? null : WD[new Date(d + 'T00:00:00Z').getUTCDay()], d === date, () => onChange(d, time), word(d, i) ? WORD_W : DAY_W))}
        {pill('none', 'Без дати', null, !date, () => onChange(null, null), WORD_W)}
      </ScrollView>
      <ScrollView ref={timeRef as never} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row} keyboardShouldPersistTaps="handled">
        {pill('notime', 'Без часу', null, !time, () => onChange(date, null), 90)}
        {times.map((x) => pill(x, x, null, x === time, () => onChange(date ?? kyivDay(0), x), PILL_W))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  row: { gap: SP.s, paddingVertical: 2 },
  pill: { minHeight: 44, paddingHorizontal: SP.xs, borderRadius: R.item, alignItems: 'center', justifyContent: 'center' },
});
