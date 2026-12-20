// Спільні компоненти дизайн-системи (див. lib/theme.ts): екран, заголовок, група, рядок, рядок задачі зі свайпами,
// мітка, фільтр, пошук, сегменти, стани «порожньо / помилка / завантаження». Нові екрани збирати ТІЛЬКИ з цього.
import * as Haptics from 'expo-haptics';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { type ReactNode, useRef } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';
import ReanimatedSwipeable, { SwipeDirection, type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Enter } from '@/components/Enter';
import { CheckCircle, FocusFade, PressScale, SkeletonList, SwipeAction } from '@/components/motion';
import { haptic } from '@/lib/haptics';
import { kindOf } from '@/lib/kinds';
import { openTask } from '@/lib/taskSheet';
import { mins, patchTask, pickDate, kyivDay, postpone, taskMenu, toggleDone } from '@/lib/taskOps';
import { ASPHALT, HIT, Ink, PAGE, R, ROW, SP, TYPE, useTheme, type Theme } from '@/lib/theme';

export type Task = {
  id: number; title: string; client_id?: number | null; client: string | null; kind?: string; status: string; priority: string;
  due: string | null; time: string | null; items: string | null; spent?: number; startedAt?: string | null; waiting?: boolean; goal?: number | null;
};

// ---------- Каркас екрана ----------
export function Screen({ children, refreshing, onRefresh, scroll = true, style }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void; scroll?: boolean; style?: ViewStyle }) {
  const t = useTheme();
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: t.bg }, style]}>{children}</View>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={[s.page, style]} refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}>
      <FocusFade>{children}</FocusFade>
    </ScrollView>
  );
}

/** Великий заголовок екрана + підзаголовок + кнопки справа (по 44 pt). */
export function Header({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={s.header}>
      <View style={{ flex: 1 }}>
        {sub ? <Text style={[TYPE.foot, { color: t.dim, fontWeight: '600' }]}>{sub}</Text> : null}
        <Text style={[TYPE.large, { color: t.text }]} numberOfLines={1}>{title}</Text>
      </View>
      {children ? <View style={{ flexDirection: 'row', gap: SP.xs }}>{children}</View> : null}
    </View>
  );
}

export function IconBtn({ icon, onPress, label, tint, filled }: { icon: SFSymbol; onPress: () => void; label: string; tint?: string; filled?: boolean }) {
  const t = useTheme();
  return (
    <PressScale label={label} hitSlop={4} scaleTo={0.88} haptic="select" onPress={onPress} style={[s.iconBtn, { backgroundColor: filled ? t.accent : t.fill }]}>
      <SymbolView name={icon} size={18} weight="semibold" tintColor={filled ? t.onAccent : tint ?? t.text} />
    </PressScale>
  );
}

// ---------- Групи і рядки ----------
/** Картка-зведення: світло-сіра (soft), звичайна палітра сторінки. dark — темний «асфальт» з білим текстом:
 *  лише ОДИН такий акцент на екрані (стиль А, 20.12). */
export function Card({ children, style, dark }: { children: ReactNode; style?: ViewStyle; dark?: boolean }) {
  const t = useTheme();
  if (dark) return <View style={[s.card, { backgroundColor: ASPHALT }, style]}><Ink>{children}</Ink></View>;
  return <View style={[s.card, { backgroundColor: t.soft }, style]}>{children}</View>;
}

/** Група: дрібний сірий підпис (звичайним регістром) + кількість справа, під ним простий білий список з тонкими лініями (як Things/Нагадування).
 *  Порожня група не рендериться (children=null). */
export function Group({ title, count, action, onAction, children, tint, style }: { title?: string; count?: number | string; action?: string; onAction?: () => void; children: ReactNode; tint?: string; style?: ViewStyle }) {
  const t = useTheme();
  if (!children || (Array.isArray(children) && !children.filter(Boolean).length)) return null;
  const hasCount = count !== undefined && count !== '';
  return (
    <View style={[{ marginTop: title ? SP.xl : SP.l }, style]}>
      {title ? (
        <View style={s.groupHead}>
          <Text style={[TYPE.section, { color: tint ?? t.dim, flex: 1 }]} numberOfLines={1}>{title}</Text>
          {action ? <Text onPress={onAction} suppressHighlighting style={[TYPE.foot, { color: t.text, fontWeight: '600' }]}>{action}</Text>
            : hasCount ? <Text style={[TYPE.section, { color: t.dim, fontVariant: ['tabular-nums'] }]}>{count}</Text> : null}
        </View>
      ) : null}
      <View style={s.list}>{children}</View>
    </View>
  );
}
/** Сумісність зі старими екранами. */
export function Section({ title, right }: { title: string; right?: string }) {
  const t = useTheme();
  return (
    <View style={[s.groupHead, { marginTop: SP.xl }]}>
      <Text style={[TYPE.section, { color: t.dim }]}>{title}</Text>
      {right ? <Text style={[TYPE.foot, { color: t.dim }]}>{right}</Text> : null}
    </View>
  );
}

/** Розділювач між рядками (з відступом під іконку). */
export const Sep = ({ inset = SP.l }: { inset?: number }) => { const t = useTheme(); return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.line, marginLeft: inset }} />; };

/** Універсальний рядок: іконка в квадраті, назва, підрядок, значення, стрілка. */
export function Row({ icon, iconColor, left, title, sub, value, valueColor, onPress, onLongPress, chevron, first, danger, numberOfLines = 1 }: {
  icon?: SFSymbol; iconColor?: string; left?: ReactNode; title: string; sub?: string; value?: string; valueColor?: string; onPress?: () => void; onLongPress?: () => void;
  chevron?: boolean; first?: boolean; danger?: boolean; numberOfLines?: number;
}) {
  const t = useTheme();
  const inset = icon || left ? SP.l + 28 + SP.m : SP.l;
  return (
    <>
      {!first ? <Sep inset={inset} /> : null}
      <Pressable disabled={!onPress && !onLongPress} onPress={onPress} onLongPress={onLongPress} accessibilityRole={onPress ? 'button' : undefined}
        style={({ pressed }) => [s.row, pressed && { backgroundColor: t.fill }]}>
        {left ?? (icon ? <View style={[s.rowIcon, { backgroundColor: iconColor ?? t.fill }]}><SymbolView name={icon} size={15} tintColor={iconColor ? '#fff' : t.text} weight="semibold" /></View> : null)}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[TYPE.body, { color: danger ? t.bad : t.text }]} numberOfLines={numberOfLines}>{title}</Text>
          {sub ? <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={2}>{sub}</Text> : null}
        </View>
        {value ? <Text style={[TYPE.sub, { color: valueColor ?? t.dim, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>{value}</Text> : null}
        {chevron ?? !!onPress ? <SymbolView name="chevron.right" size={13} weight="semibold" tintColor={t.dim} /> : null}
      </Pressable>
    </>
  );
}

// ---------- Мітки ----------
/** Невелика мітка: іконка + текст (статус ніколи не лише кольором). */
export function Tag({ text, icon, color, bg }: { text: string; icon?: SFSymbol; color?: string; bg?: string }) {
  const t = useTheme();
  return (
    <View style={[s.tag, { backgroundColor: bg ?? t.fill }]}>
      {icon ? <SymbolView name={icon} size={11} weight="semibold" tintColor={color ?? t.text2} /> : null}
      <Text style={[TYPE.cap, { color: color ?? t.text2, fontWeight: '600' }]} numberOfLines={1}>{text}</Text>
    </View>
  );
}
export const Pill = ({ text, color }: { text: string; color?: string }) => <Tag text={text} color={color} />;
export function KindPill({ task }: { task: Task }) {
  const t = useTheme();
  const k = kindOf(task.kind ?? (task.client ? 'client' : 'personal'));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={[s.dot, { backgroundColor: k.color }]} />
      <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={1}>{task.client ?? 'Особисте'}</Text>
    </View>
  );
}

export function dueLabel(due: string | null, time: string | null): { text: string; late: boolean; today: boolean } | null {
  if (!due) return null;
  const d = kyivDay(0);
  const late = due < d;
  const [, m, day] = due.split('-');
  const text = due === d ? 'Сьогодні' : due === kyivDay(1) ? 'Завтра' : late ? `Прострочено · ${day}.${m}` : `${day}.${m}`;
  return { text: time ? `${text} ${time}` : text, late, today: due === d };
}

// ---------- Рядок задачі ----------
/** Компактний рядок задачі (56+ pt): кружечок — зроблено; тап — картка; довгий тап — усі дії;
 *  свайп вправо до кінця — зроблено, вліво — на завтра (якщо вже на завтра — вибір дати). */
export function TaskRow({ task, first, last, onChange, hideProject, swipe = true, index, onOpen }: { task: Task; first?: boolean; last?: boolean; onChange?: () => void; hideProject?: boolean; swipe?: boolean; index?: number; onOpen?: () => void }) {
  const t = useTheme();
  const open = onOpen ?? (() => openTask(task.id, onChange));
  const ref = useRef<SwipeableMethods>(null);
  const done = task.status === 'done';
  const body = (
    <View style={{ backgroundColor: t.card }}>
      {!first ? <Sep inset={SP.l + 28 + SP.m} /> : null}
      <View style={s.task}>
        <CheckCircle done={done} doing={task.status === 'doing'} high={task.priority === 'high'} onToggle={() => patchTask(task.id, { status: done ? 'todo' : 'done' })} />
        <Pressable style={{ flex: 1, gap: 3, paddingVertical: SP.m }} onPress={open} onLongPress={() => taskMenu(task, open)} delayLongPress={300}>
          <Text style={[TYPE.body, { color: done ? t.dim : t.text, lineHeight: 22 }, done && { textDecorationLine: 'line-through' }]} numberOfLines={2}>{task.title}</Text>
          <TaskMeta task={task} hideProject={hideProject} />
        </Pressable>
      </View>
    </View>
  );
  void last;
  // Рядок плавно зʼявляється (каскадом за index). Без layout-анімацій Reanimated (UI-RULES 2.1: нативне падіння).
  const wrap = (x: ReactNode) => (index !== undefined ? <Enter from="down" delay={Math.min(index, 8) * 28} duration={220}>{x}</Enter> : <>{x}</>);
  if (!swipe || done) return wrap(body);
  // Свайп до кінця = дія одразу (як у Things/TickTick): вправо — готово, вліво — на завтра; вже на завтра — вибір дати.
  const tomorrow = task.due === kyivDay(1);
  const later = () => { ref.current?.close(); if (tomorrow) pickDate(task); else postpone(task, kyivDay(1)); };
  return wrap(
    <ReanimatedSwipeable ref={ref} friction={1.4} overshootLeft={false} overshootRight={false} leftThreshold={64} rightThreshold={64}
      onSwipeableWillOpen={() => haptic.snap()}
      onSwipeableOpen={(dir) => { if (dir === SwipeDirection.RIGHT) { ref.current?.close(); toggleDone(task); } else later(); }}
      renderLeftActions={(p) => (
        <SwipeAction progress={p} width={96} icon="checkmark" text="Готово" color={t.ok} onPress={() => { ref.current?.close(); toggleDone(task); }} />
      )}
      renderRightActions={(p) => (
        <View style={{ flexDirection: 'row' }}>
          <SwipeAction progress={p} width={96} icon={tomorrow ? 'calendar' : 'arrow.turn.up.right'} text={tomorrow ? 'Дата' : 'Завтра'} color="#4A5059" onPress={later} />
        </View>
      )}>
      {body}
    </ReanimatedSwipeable>
  );
}

/** Підрядок задачі: проєкт · дата · важливо · таймер · очікування · кроки. Кожен статус — іконка + слово. */
export function TaskMeta({ task, hideProject }: { task: Task; hideProject?: boolean }) {
  const t = useTheme();
  const due = dueLabel(task.due, task.time);
  const done = task.status === 'done';
  const parts: ReactNode[] = [];
  if (!hideProject) parts.push(<KindPill key="p" task={task} />);
  if (due) parts.push(<Text key="d" style={[TYPE.foot, { color: due.late && !done ? t.bad : due.today ? t.accent : t.dim, fontWeight: due.late || due.today ? '600' : '400' }]}>{due.text}</Text>);
  if (task.priority === 'high' && !done) parts.push(<Meta key="h" icon="flag.fill" text="важливо" color={t.bad} />);
  if (task.status === 'doing') parts.push(<Meta key="w" icon="play.fill" text={task.spent ? mins(task.spent) : 'у роботі'} color={t.accent} />);
  else if (task.spent) parts.push(<Meta key="s" icon="clock" text={mins(task.spent)} color={t.dim} />);
  if (task.waiting) parts.push(<Meta key="wt" icon="hourglass" text="чекаю" color={t.warn} />);
  if (task.items) parts.push(<Meta key="i" icon="checklist" text={task.items} color={t.dim} />);
  if (!parts.length) return null;
  return <View style={s.meta}>{parts}</View>;
}
function Meta({ icon, text, color }: { icon: SFSymbol; text: string; color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <SymbolView name={icon} size={11} tintColor={color} /><Text style={[TYPE.foot, { color }]}>{text}</Text>
    </View>
  );
}

// ---------- Фільтри, пошук, сегменти ----------
export function Chip({ text, on, onPress, chevron, dot }: { text: string; on?: boolean; onPress: () => void; chevron?: boolean; dot?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => { Haptics.selectionAsync(); onPress(); }} style={({ pressed }) => [s.chip, { backgroundColor: on ? t.ink : t.fill }, pressed && { opacity: 0.7 }]}>
      {dot ? <View style={[s.dot, { backgroundColor: dot }]} /> : null}
      <Text style={[TYPE.sub, { color: on ? t.onInk : t.text, fontWeight: on ? '600' : '500' }]} numberOfLines={1}>{text}</Text>
      {chevron ? <SymbolView name="chevron.down" size={10} weight="bold" tintColor={on ? t.onInk : t.dim} /> : null}
    </Pressable>
  );
}
export function ChipRow({ children }: { children: ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -SP.screen, marginTop: SP.m, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: SP.screen, gap: SP.s }}>{children}</ScrollView>;
}
export function Search({ value, onChange, placeholder = 'Пошук' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const t = useTheme();
  return (
    <View style={[s.search, { backgroundColor: t.fill }]}>
      <SymbolView name="magnifyingglass" size={15} tintColor={t.dim} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={t.dim} returnKeyType="search"
        style={[TYPE.body, { flex: 1, color: t.text, paddingVertical: 8 }]} selectionColor={t.accent} />
      {value ? (
        <Pressable hitSlop={10} onPress={() => onChange('')} accessibilityLabel="Очистити">
          <SymbolView name="xmark.circle.fill" size={16} tintColor={t.dim} />
        </Pressable>
      ) : null}
    </View>
  );
}
export function Segmented<K extends string>({ items, value, onChange }: { items: { k: K; l: string }[]; value: K; onChange: (k: K) => void }) {
  const t = useTheme();
  return (
    <View style={[s.seg, { backgroundColor: t.fill }]}>
      {items.map((x) => (
        <Pressable key={x.k} onPress={() => { Haptics.selectionAsync(); onChange(x.k); }} style={[s.segI, value === x.k && s.segOn]}>
          <Text style={[TYPE.foot, { color: t.text, fontWeight: value === x.k ? '600' : '500' }]} numberOfLines={1}>{x.l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// ---------- Стани ----------
export function Empty({ text, icon }: { text: string; icon?: SFSymbol }) {
  const t = useTheme();
  return (
    <View style={s.empty}>
      {icon ? <SymbolView name={icon} size={22} tintColor={t.dim} /> : null}
      <Text style={[TYPE.sub, { color: t.dim, textAlign: icon ? 'center' : 'left', flex: icon ? undefined : 1 }]}>{text}</Text>
    </View>
  );
}
/** Поки вантажиться — «заглушки» у формі списку (не крутилка). small — проста крутилка для дрібних місць. */
export function Loading({ rows = 4, small }: { rows?: number; small?: boolean }) {
  if (small) return <View style={{ paddingVertical: 24 }}><ActivityIndicator /></View>;
  return <><SkeletonList n={rows} /><SkeletonList n={2} /></>;
}
/** Плашка «немає звʼязку / помилка» з повтором. Коли дані вже є — показує, що вони з кешу. */
export function ErrorBar({ error, hasData, onRetry }: { error: string | null; hasData: boolean; onRetry: () => void }) {
  const t = useTheme();
  if (!error) return null;
  return (
    <Pressable onPress={onRetry} style={[s.err, { backgroundColor: t.badSoft }]}>
      <SymbolView name="wifi.exclamationmark" size={15} tintColor={t.bad} />
      <Text style={[TYPE.foot, { color: t.text, flex: 1 }]}>{hasData ? 'Немає звʼязку — показую останнє.' : `Не вийшло завантажити: ${error}`}</Text>
      <Text style={[TYPE.foot, { color: t.accent, fontWeight: '600' }]}>Повторити</Text>
    </Pressable>
  );
}

/** Плитка-цифра: світло-сіра, велике число. */
export function Stat({ n, l, color, onPress }: { n: number | string; l: string; color?: string; onPress?: () => void }) {
  const t = useTheme();
  return (
    <PressScale disabled={!onPress} onPress={onPress} haptic="select" style={[s.stat, { backgroundColor: t.soft }]}>
      <StatText n={n} l={l} color={color} />
    </PressScale>
  );
}
function StatText({ n, l, color }: { n: number | string; l: string; color?: string }) {
  const t = useTheme();
  return (
    <>
      <Text style={[TYPE.title, { color: color ?? t.text, fontVariant: ['tabular-nums'] }]}>{n}</Text>
      <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={1}>{l}</Text>
    </>
  );
}

/** Кільце прогресу без SVG (дві половинки, що обертаються). p 0..1; bg — колір фону під кільцем (дірка всередині). */
export function Ring({ p, size = 52, stroke = 6, color, track, bg, children }: { p: number; size?: number; stroke?: number; color?: string; track?: string; bg?: string; children?: ReactNode }) {
  const t = useTheme();
  const v = Math.max(0, Math.min(1, p || 0));
  const c = color ?? t.ok, h = size / 2;
  const half = (side: 'r' | 'l', deg: number) => (
    <View style={{ position: 'absolute', top: 0, left: side === 'r' ? h : 0, width: h, height: size, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', top: 0, left: side === 'r' ? -h : 0, width: size, height: size, transform: [{ rotate: `${deg}deg` }] }}>
        <View style={{ position: 'absolute', top: 0, left: side === 'r' ? 0 : h, width: h, height: size, backgroundColor: c,
          borderTopLeftRadius: side === 'r' ? h : 0, borderBottomLeftRadius: side === 'r' ? h : 0, borderTopRightRadius: side === 'l' ? h : 0, borderBottomRightRadius: side === 'l' ? h : 0 }} />
      </View>
    </View>
  );
  return (
    <View style={{ width: size, height: size, borderRadius: h, backgroundColor: track ?? t.line }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      {v > 0 ? half('r', Math.min(v, 0.5) * 360) : null}
      {v > 0.5 ? half('l', (v - 0.5) * 360) : null}
      <View style={{ position: 'absolute', top: stroke, left: stroke, width: size - stroke * 2, height: size - stroke * 2, borderRadius: h - stroke, backgroundColor: bg ?? t.bg, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
    </View>
  );
}

export const btn = (t: Theme) => ({ backgroundColor: t.accent, borderRadius: R.item, minHeight: HIT, paddingVertical: SP.m, alignItems: 'center' as const, justifyContent: 'center' as const });

const s = StyleSheet.create({
  page: { paddingHorizontal: SP.screen, paddingTop: SP.s, paddingBottom: 120 }, // знизу місце під «+» і таб-бар
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: SP.s, paddingTop: SP.s },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', margin: 4 },
  card: { borderRadius: R.card, overflow: 'hidden', borderCurve: 'continuous' },
  groupHead: { flexDirection: 'row', alignItems: 'baseline', gap: SP.s, paddingHorizontal: SP.xs, marginBottom: SP.xs },
  list: { marginHorizontal: -SP.m },
  row: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.l, minHeight: HIT + 4, paddingVertical: SP.s + 2 },
  rowIcon: { width: 28, height: 28, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, alignSelf: 'flex-start' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  task: { flexDirection: 'row', alignItems: 'flex-start', gap: SP.m, paddingHorizontal: SP.l, minHeight: ROW },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: SP.m - 2, rowGap: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: SP.m, minHeight: 34, borderRadius: R.pill },
  search: { flexDirection: 'row', alignItems: 'center', gap: SP.s, borderRadius: 10, paddingHorizontal: 10, marginTop: SP.m, minHeight: 38 },
  seg: { flexDirection: 'row', borderRadius: 9, padding: 2, marginTop: SP.m },
  segOn: { backgroundColor: PAGE.raised, shadowColor: '#0F172A', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  segI: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 32, borderRadius: 7, paddingHorizontal: 4 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: SP.s, padding: SP.l },
  err: { flexDirection: 'row', alignItems: 'center', gap: SP.s, padding: SP.m, borderRadius: R.item, marginTop: SP.m },
  stat: { flex: 1, borderRadius: R.card, paddingVertical: SP.m, paddingHorizontal: SP.m, gap: 2, borderCurve: 'continuous' },
});
