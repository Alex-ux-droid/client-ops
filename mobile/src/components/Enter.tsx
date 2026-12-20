// Поява без layout-анімацій Reanimated (UI-RULES 2.1): entering/exiting/layout на новій архітектурі дають нативний
// SIGSEGV (LayoutAnimationsProxy). Тут — звичайна анімація стилю на mount; зникнення миттєве.
// React Compiler: shared value лише через .get()/.set().
import { type ReactNode, useEffect } from 'react';
import type { ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

export function Enter({ from = 'fade', delay = 0, duration = 250, children, style }: {
  from?: 'fade' | 'down' | 'zoom'; delay?: number; duration?: number; children: ReactNode; style?: ViewStyle | ViewStyle[];
}) {
  const reduce = useReducedMotion();
  const p = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    const go = withTiming(1, { duration, easing: Easing.out(Easing.cubic) });
    p.set(delay ? withDelay(delay, go) : go);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const a = useAnimatedStyle(() => {
    const v = p.get(), o = Math.min(1, Math.max(0, v));
    if (from === 'down') return { opacity: o, transform: [{ translateY: (1 - v) * 8 }] };
    if (from === 'zoom') return { opacity: o, transform: [{ scale: 0.6 + 0.4 * v }] };
    return { opacity: o };
  });
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}
