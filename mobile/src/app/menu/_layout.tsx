// «Профіль»: каталог → окремий екран кожного інструмента (нативний стек зі свайпом назад).
import { Stack } from 'expo-router';
import { useTheme } from '@/lib/theme';

export default function MenuLayout() {
  const t = useTheme();
  return (
    <Stack screenOptions={{ headerTintColor: t.accent, headerTitleStyle: { color: t.text }, headerStyle: { backgroundColor: t.bg }, headerShadowVisible: false, contentStyle: { backgroundColor: t.bg }, headerBackTitle: 'Профіль' }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[tool]" options={{ title: '' }} />
    </Stack>
  );
}
