// Шар анімацій (19.12, Саша: «більше анімації»). Принцип — як у Things/Linear: швидко (150–350 мс), м'яко, без «цирку».
// Нові екрани беруть анімації ТІЛЬКИ звідси, щоб усе рухалось однаково:
//   PressScale — кнопка/картка злегка «вдавлюється» під пальцем;   Appear / enter(i) / EXIT / LAYOUT — поява і зникнення рядків списку;
//   CheckCircle — галочка з «пружинкою» і вібро;   ProgressBar — смуга, що плавно заповнюється;   Pulse — пульс навколо кнопки (запис голосу);
//   Skeleton / SkeletonList — сірі «заглушки» замість крутилки, поки вантажиться;   FocusFade — плавна поява екрана при переході на вкладку;
//   SwipeAction — дія під свайпом, що «виростає» разом із пальцем.
// React Compiler: лише useXxx() на верхньому рівні; shared value — через .get()/.set(), не .value.
// «Зменшити рух» в iOS поважаємо: повтори (пульс, скелет) вимикаються, поява — системою Reanimated.
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type AccessibilityRole, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, Easing, Extrapolation, FadeIn, FadeInDown, FadeOut, interpolate, LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withRepeat, withSequence, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { haptic } from '@/lib/haptics';
import { ASPHALT, R, SP, useTheme } from '@/lib/theme';

/** Тривалості й пружини — єдині на всю апку. */
export const MOTION = {
  fast: 160, base: 220, slow: 380,
  ease: Easing.bezier(0.2, 0, 0, 1), // «emphasized» — швидкий старт, м'яка зупинка
  spring: { damping: 18, stiffness: 320, mass: 0.6 },
  bouncy: { damping: 11, stiffness: 380, mass: 0.6 },
} as const;

// ---------- Поява / зникнення в списках ----------
/** Поява рядка: легкий підйом на 8 pt + проявлення. i — номер у списку (каскад до 8 рядків, далі без затримки). */
export const enter = (i = 0) => FadeInDown.duration(MOTION.base).delay(Math.min(i, 8) * 28).easing(MOTION.ease)
  .withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] });
export const EXIT = FadeOut.duration(MOTION.fast);
/** Сусіди плавно з'їжджають, коли рядок зник/зʼявився. */
export const LAYOUT = LinearTransition.duration(MOTION.base).easing(MOTION.ease);
export const FADE = FadeIn.duration(MOTION.base);

/** Обгортка для елемента списку/блоку: поява, зникнення, плавний зсув сусідів. */
export function Appear({ index = 0, children, style, noLayout }: { index?: number; children: ReactNode; style?: ViewStyle; noLayout?: boolean }) {
  return <Animated.View entering={enter(index)} exiting={EXIT} layout={noLayout ? undefined : LAYOUT} style={style}>{children}</Animated.View>;
}

// ---------- Натискання ----------
/** Кнопка/картка, що м'яко стискається під пальцем (0.97) і пружинить назад. haptic — який вібровідгук на тап. */
export function PressScale({ children, onPress, onLongPress, style, scaleTo = 0.97, haptic: h = 'tap', disabled, label, role = 'button', hitSlop, delayLongPress }: {
  children: ReactNode; onPress?: () => void; onLongPress?: () => void; style?: ViewStyle | ViewStyle[]; scaleTo?: number;
  haptic?: keyof typeof haptic | false; disabled?: boolean; label?: string; role?: AccessibilityRole; hitSlop?: number; delayLongPress?: number;
}) {
  const sc = useSharedValue(1);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: sc.get() }] }));
  return (
    <Pressable disabled={disabled} accessibilityRole={role} accessibilityLabel={label} hitSlop={hitSlop} delayLongPress={delayLongPress}
      onPressIn={() => sc.set(withSpring(scaleTo, MOTION.spring))} onPressOut={() => sc.set(withSpring(1, MOTION.spring))}
      onPress={onPress ? () => { if (h) haptic[h](); onPress(); } : undefined} onLongPress={onLongPress}>
      <Animated.View style={[style, st]}>{children}</Animated.View>
    </Pressable>
  );
}

// ---------- Галочка ----------
/** Кружечок задачі. Тап → одразу зелена галочка з «пружинкою», хвиля навколо і вібро «успіх» (не чекаючи сервера).
 *  onToggle повертає false, якщо не вийшло, — тоді галочка повертається назад. */
export function CheckCircle({ done, doing, high, onToggle, size = 24, icon = 'circle' }: { done: boolean; doing?: boolean; high?: boolean; onToggle: () => Promise<unknown> | unknown; size?: number; icon?: SFSymbol }) {
  const t = useTheme();
  const reduce = useReducedMotion();
  const [opt, setOpt] = useState<boolean | null>(null);
  const [prev, setPrev] = useState(done);
  if (prev !== done) { setPrev(done); setOpt(null); } // прийшли свіжі дані — показуємо їх
  const shown = opt ?? done;
  const sc = useSharedValue(1);
  const ring = useSharedValue(0);
  const iconSt = useAnimatedStyle(() => ({ transform: [{ scale: sc.get() }] }));
  const wave = useAnimatedStyle(() => ({ opacity: interpolate(ring.get(), [0, 0.15, 1], [0, 0.45, 0]), transform: [{ scale: interpolate(ring.get(), [0, 1], [0.6, 1.9]) }] }));
  const press = async () => {
    const next = !shown;
    setOpt(next);
    if (next) {
      haptic.success();
      if (!reduce) {
        sc.set(withSequence(withTiming(0.75, { duration: 70 }), withSpring(1, MOTION.bouncy)));
        ring.set(0); ring.set(withTiming(1, { duration: 420, easing: Easing.out(Easing.quad) }));
      }
    } else { haptic.warn(); sc.set(withSequence(withTiming(0.85, { duration: 60 }), withSpring(1, MOTION.spring))); }
    const ok = await onToggle();
    if (ok === false) { setOpt(null); haptic.error(); }
  };
  const tint = shown ? t.ok : doing ? t.accent : high ? t.bad : icon !== 'circle' ? t.text : t.dim;
  return (
    <Pressable hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: shown }} accessibilityLabel="Зроблено" onPress={press} style={[s.check, { width: size + 4 }]}>
      <Animated.View pointerEvents="none" style={[s.wave, { width: size, height: size, borderRadius: size / 2, backgroundColor: t.ok }, wave]} />
      <Animated.View style={iconSt}>
        <SymbolView name={shown ? 'checkmark.circle.fill' : doing ? 'circle.inset.filled' : icon} size={size} tintColor={tint} />
      </Animated.View>
    </Pressable>
  );
}

// ---------- Прогрес ----------
/** Смуга прогресу, що плавно заповнюється (при першій появі — від нуля). value 0..1. */
export function ProgressBar({ value, color, track, height = 6, style }: { value: number; color?: string; track?: string; height?: number; style?: ViewStyle }) {
  const t = useTheme();
  const v = Math.max(0, Math.min(1, value || 0));
  const w = useSharedValue(0);
  useEffect(() => { w.set(withDelay(80, withTiming(v, { duration: 650, easing: MOTION.ease }))); }, [v, w]);
  const fill = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }));
  return (
    <View style={[{ height, borderRadius: height / 2, backgroundColor: track ?? t.fill, overflow: 'hidden' }, style]}
      accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      <Animated.View style={[{ height: '100%', borderRadius: height / 2, backgroundColor: color ?? t.ok }, fill]} />
    </View>
  );
}

// ---------- Пульс ----------
/** М'які кола, що розходяться від кнопки, поки active (наприклад, іде запис голосу). Кладеться ПІД кнопку, розмір = кнопці. */
export function Pulse({ active, size, color }: { active: boolean; size: number; color?: string }) {
  const t = useTheme();
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    if (active && !reduce) p.set(withRepeat(withTiming(1, { duration: 1300, easing: Easing.out(Easing.quad) }), -1, false));
    else { cancelAnimation(p); p.set(withTiming(0, { duration: MOTION.fast })); }
  }, [active, reduce, p]);
  const a = useAnimatedStyle(() => ({ opacity: interpolate(p.get(), [0, 0.1, 1], [0, 0.35, 0]), transform: [{ scale: interpolate(p.get(), [0, 1], [1, 1.7]) }] }));
  const b = useAnimatedStyle(() => { const q = (p.get() + 0.5) % 1; return { opacity: active ? interpolate(q, [0, 0.1, 1], [0, 0.25, 0]) : 0, transform: [{ scale: interpolate(q, [0, 1], [1, 1.7]) }] }; });
  const ring = { position: 'absolute' as const, width: size, height: size, borderRadius: size / 2, backgroundColor: color ?? t.bad };
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      <Animated.View style={[ring, a]} />
      <Animated.View style={[ring, b]} />
    </View>
  );
}

/** Легке «дихання» (масштаб 1 ↔ 1.06) — для кнопки, поки вона активна. */
export function Breathe({ active, children }: { active: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  const sc = useSharedValue(1);
  useEffect(() => {
    if (active && !reduce) sc.set(withRepeat(withSequence(withTiming(1.06, { duration: 600 }), withTiming(1, { duration: 600 })), -1, false));
    else { cancelAnimation(sc); sc.set(withSpring(1, MOTION.spring)); }
  }, [active, reduce, sc]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: sc.get() }] }));
  return <Animated.View style={st}>{children}</Animated.View>;
}

// ---------- Завантаження ----------
/** Сіра «заглушка», що м'яко дихає. На темному блоці бери dark. */
export function Skeleton({ w = '100%', h = 14, r = 6, dark, style }: { w?: number | `${number}%`; h?: number; r?: number; dark?: boolean; style?: ViewStyle }) {
  const reduce = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => { if (!reduce) o.set(withRepeat(withSequence(withTiming(0.45, { duration: 700 }), withTiming(1, { duration: 700 })), -1, false)); }, [reduce, o]);
  const st = useAnimatedStyle(() => ({ opacity: o.get() }));
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: dark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(14, 15, 17, 0.07)' }, st, style]} />;
}

/** Заглушка списку: темний блок із n рядками «кружечок + 2 лінії» — схоже на справжні задачі. */
export function SkeletonList({ n = 4, title = true }: { n?: number; title?: boolean }) {
  const widths: `${number}%`[] = ['78%', '62%', '84%', '55%', '70%', '66%'];
  return (
    <Animated.View entering={FADE} exiting={EXIT} style={{ marginTop: SP.xl }}>
      {title ? <Skeleton w={90} h={11} style={{ marginLeft: SP.l, marginBottom: SP.s + 2 }} /> : null}
      <View style={[s.skCard, { backgroundColor: ASPHALT }]}>
        {Array.from({ length: n }, (_, i) => (
          <View key={i} style={s.skRow}>
            <Skeleton dark w={22} h={22} r={11} />
            <View style={{ flex: 1, gap: 8 }}>
              <Skeleton dark w={widths[i % widths.length]} h={13} />
              <Skeleton dark w="34%" h={10} />
            </View>
          </View>
        ))}
      </View>
    </Animated.View>
  );
}

// ---------- Перехід між вкладками ----------
/** Екран вкладки щоразу плавно проявляється (легкий підйом 6 pt), коли на нього перейшли. */
export function FocusFade({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(1);
  useFocusEffect(useCallback(() => {
    if (reduce) return;
    p.set(0); p.set(withTiming(1, { duration: MOTION.base + 40, easing: MOTION.ease }));
  }, [reduce, p]));
  const st = useAnimatedStyle(() => ({ opacity: interpolate(p.get(), [0, 1], [0.35, 1]), transform: [{ translateY: interpolate(p.get(), [0, 1], [6, 0]) }] }));
  return <Animated.View style={[style, st]}>{children}</Animated.View>;
}

// ---------- Свайп ----------
/** Дія під свайпом: іконка «виростає» і проявляється разом із пальцем. progress — з renderLeft/RightActions. */
export function SwipeAction({ progress, icon, text, color, onPress, width = 84 }: { progress: SharedValue<number>; icon: SFSymbol; text: string; color: string; onPress: () => void; width?: number }) {
  const st = useAnimatedStyle(() => {
    const p = progress.get();
    return { opacity: interpolate(p, [0, 0.5, 1], [0, 0.6, 1], Extrapolation.CLAMP), transform: [{ scale: interpolate(p, [0, 1, 1.4], [0.6, 1, 1.12], Extrapolation.CLAMP) }] };
  });
  return (
    <Pressable onPress={onPress} style={[s.swipe, { backgroundColor: color, width }]} accessibilityRole="button" accessibilityLabel={text}>
      <Animated.View style={[{ alignItems: 'center', gap: 3 }, st]}>
        <SymbolView name={icon} size={19} weight="bold" tintColor="#fff" />
        <Text style={s.swipeT}>{text}</Text>
      </Animated.View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  check: { height: 44, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  wave: { position: 'absolute' },
  skCard: { borderRadius: R.card, overflow: 'hidden', borderCurve: 'continuous', paddingVertical: SP.xs },
  skRow: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.l, paddingVertical: SP.m + 2 },
  swipe: { alignItems: 'center', justifyContent: 'center' },
  swipeT: { color: '#fff', fontSize: 12, fontWeight: '600' },
});
