// Корінь: без ключа — екран входу; з ключем — нативні вкладки iOS (Центр, Задачі, Джері, Клієнти) + картка задачі поверх усього.
import { NativeTabs } from 'expo-router/native-tabs';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import Login from '@/components/Login';
import TaskSheet from '@/components/TaskSheet';
import AddTaskSheet from '@/components/AddTaskSheet';
import Settings from '@/components/Settings';
import { loadThemePref } from '@/lib/prefs';
import { loadToken, useToken } from '@/lib/api';
import { useTheme } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

export default function Root() {
  const token = useToken();
  const t = useTheme();
  useEffect(() => { Promise.all([loadToken(), loadThemePref()]).finally(() => SplashScreen.hideAsync()); }, []);
  if (token === undefined) return null;
  if (!token) return <Login />;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <NativeTabs tintColor={t.accent}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Центр</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tasks">
        <NativeTabs.Trigger.Label>Робота</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'checklist', selected: 'checklist' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="jerry">
        <NativeTabs.Trigger.Label>Джері</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'bubble.left.and.text.bubble.right', selected: 'bubble.left.and.text.bubble.right.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="clients">
        <NativeTabs.Trigger.Label>Клієнти</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} />
      </NativeTabs.Trigger>
    </NativeTabs>
    <TaskSheet />
    <AddTaskSheet />
    <Settings />
    </GestureHandlerRootView>
  );
}
