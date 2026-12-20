// Єдина шторка на всю апку (UI-RULES 1.1, 1.7, 2.3, 2.7, 2.8) — замість RN <Modal> (окреме вікно iOS: зависання й падіння).
// Лежить у самому дереві (absoluteFill), тінь на ВЕСЬ екран плавно 0 → 40 %, шторка пружиною знизу без «перельоту»;
// закриття — те саме навпаки, потім знімаємо з дерева через 60 мс. Свайп униз за «ручку»/шапку: шторка за пальцем,
// закрити, якщо > 120 pt або швидко. dirty — є незбережене: свайп і тап по тіні не закривають (лише ✕ / кнопка).
// Висота — від екрана (full: на весь екран мінус статус-бар), не голим числом. Клавіатура піднімає вміст кадр у кадр.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedKeyboard, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCountOverlay } from '@/lib/overlays';
import { useTheme } from '@/lib/theme';

const OPEN = { damping: 28, stiffness: 260, mass: 1, overshootClamping: true } as const;
const SHUT_MS = 220;
const SHUT = { duration: SHUT_MS, easing: Easing.in(Easing.cubic) };

export function SheetOverlay({ visible, onClose, children, full, dirty, head }: {
  visible: boolean; onClose: () => void; children: ReactNode; full?: boolean; dirty?: boolean;
  /** Шапка шторки (за неї можна тягнути вниз). Решта — children, там має бути ScrollView. */
  head?: ReactNode;
}) {
  const [mounted, setMounted] = useState(visible);
  const [prev, setPrev] = useState(visible);
  if (prev !== visible) { setPrev(visible); if (visible) setMounted(true); }
  if (!mounted) return null;
  return <Sheet visible={visible} onClose={onClose} onGone={() => setMounted(false)} full={full} dirty={dirty} head={head}>{children}</Sheet>;
}

function Sheet({ visible, onClose, onGone, children, full, dirty, head }: {
  visible: boolean; onClose: () => void; onGone: () => void; children: ReactNode; full?: boolean; dirty?: boolean; head?: ReactNode;
}) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const { height: H } = useWindowDimensions();
  useCountOverlay();
  const y = useSharedValue(H);
  const fade = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kb = useAnimatedKeyboard();
  const b = Math.max(ins.bottom, 12);

  useEffect(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (visible) {
      y.set(withSpring(0, OPEN));
      fade.set(withTiming(1, { duration: 260, easing: Easing.out(Easing.quad) }));
    } else {
      fade.set(withTiming(0, SHUT));
      y.set(withTiming(H, SHUT));
      // Знімаємо з дерева не в тому ж кадрі, де скінчилась анімація (UI-RULES 2.1), і не залежимо від «finished».
      timer.current = setTimeout(onGone, SHUT_MS + 60);
    }
    return () => { if (timer.current) clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const request = () => { if (visible) onClose(); };
  const pan = usePanGesture({
    enabled: visible && !dirty,
    activeOffsetY: 14, failOffsetY: -10, failOffsetX: [-14, 14],
    onUpdate: (e) => { 'worklet'; const d = Math.max(0, e.translationY); y.set(d); fade.set(Math.max(0, 1 - d / 400)); },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > 120 || e.velocityY > 900) runOnJS(request)();
      else { y.set(withSpring(0, OPEN)); fade.set(withTiming(1, { duration: 160 })); }
    },
  });

  const shade = useAnimatedStyle(() => ({ opacity: fade.get() }));
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  // Клавіатура: низ шторки піднімається рівно на її висоту (мінус уже врахований safe area).
  const lift = useAnimatedStyle(() => {
    const k = kb.height.get();
    return { paddingBottom: Math.max(b, k) };
  });
  const maxH = H - ins.top - 10;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'box-none' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0, 0, 0, 0.4)' }, shade]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dirty ? undefined : request} accessibilityLabel="Закрити" />
      </Animated.View>
      <Animated.View style={[s.sheet, { backgroundColor: t.bg, maxHeight: maxH }, full && { height: maxH }, move, lift]}>
        <GestureDetector gesture={pan}>
          <View>
            <View style={[s.grab, { backgroundColor: t.line }]} />
            {head}
          </View>
        </GestureDetector>
        {children}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderCurve: 'continuous', overflow: 'hidden' },
  grab: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 8, marginBottom: 4 },
});
