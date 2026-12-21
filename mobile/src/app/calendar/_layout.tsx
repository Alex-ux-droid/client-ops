// Календар: місяць/розклад → «Цілі» (колишня вкладка «План», 21.12 Саша: злити План у Календар). Нативний стек зі свайпом назад.
import { Stack } from 'expo-router';
import { useTheme } from '@/lib/theme';

export default function CalendarLayout() {
  const t = useTheme();
  return (
    <Stack screenOptions={{ headerTintColor: t.text, headerStyle: { backgroundColor: t.bg }, headerShadowVisible: false, contentStyle: { backgroundColor: t.bg }, headerBackTitle: 'Календар' }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="goals" options={{ title: '' }} />
    </Stack>
  );
}
