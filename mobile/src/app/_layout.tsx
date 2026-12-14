// Корінь: без ключа — екран входу; з ключем — нативні вкладки iOS (Центр, Задачі).
import { NativeTabs } from 'expo-router/native-tabs';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import Login from '@/components/Login';
import { loadToken, useToken } from '@/lib/api';
import { useTheme } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

export default function Root() {
  const token = useToken();
  const t = useTheme();
  useEffect(() => { loadToken().finally(() => SplashScreen.hideAsync()); }, []);
  if (token === undefined) return null;
  if (!token) return <Login />;
  return (
    <NativeTabs tintColor={t.accent}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Центр</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tasks">
        <NativeTabs.Trigger.Label>Задачі</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'checklist', selected: 'checklist' }} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
