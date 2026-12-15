// Клієнти: список → картка клієнта (нативний стек iOS зі свайпом назад).
import { Stack } from 'expo-router';
import { useTheme } from '@/lib/theme';

export default function ClientsLayout() {
  const t = useTheme();
  return (
    <Stack screenOptions={{ headerTintColor: t.text, headerStyle: { backgroundColor: t.bg }, headerShadowVisible: false, contentStyle: { backgroundColor: t.bg }, headerBackTitle: 'Клієнти' }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: '' }} />
    </Stack>
  );
}
