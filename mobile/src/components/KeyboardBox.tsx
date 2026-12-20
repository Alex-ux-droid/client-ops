// Клавіатура (UI-RULES 2.7): замість KeyboardAvoidingView (рахує від onLayout, запізнюється на кадри) —
// useAnimatedKeyboard на UI-потоці: вміст піднімається рівно на висоту клавіатури, кадр у кадр.
import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';

export function KeyboardBox({ children, style, inset = 0 }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; inset?: number }) {
  const kb = useAnimatedKeyboard();
  const lift = useAnimatedStyle(() => { const h = kb.height.get(); return { paddingBottom: Math.max(0, h - (h > 0 ? inset : 0)) }; });
  return <View style={[{ flex: 1 }, style]}><Animated.View style={[{ flex: 1 }, lift]}>{children}</Animated.View></View>;
}
