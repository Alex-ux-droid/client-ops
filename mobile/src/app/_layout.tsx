// Корінь: без ключа — екран входу; з ключем — нативні вкладки iOS (Головна · План · Календар · Проєкти · Профіль; Джері-чату нема — 19.12 Саша) + велика «+» і шторки поверх усього.
// Шторки — лише SheetOverlay у цьому дереві (RN <Modal> заборонений, UI-RULES 2.3); правила й тести — docs/mobile-ui-rules.md, `cd mobile && npm test`.
// Вкладки нативні (UITabBar): не перекривають контент, кожна тримає свій стан при перемиканні.
import { NativeTabs } from 'expo-router/native-tabs';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import Login from '@/components/Login';
import TaskSheet from '@/components/TaskSheet';
import QuickAdd, { QuickFab } from '@/components/QuickAdd';
import Settings from '@/components/Settings';
import DayReview from '@/components/DayReview';
import { AskTextHost } from '@/components/AskText';
import { SafeBox } from '@/components/SafeBox';
import { addTaskSheet, reviewSheet, settingsSheet } from '@/lib/events';
import { closeTask, openTask } from '@/lib/taskSheet';
import { listenPushTaps, registerPush } from '@/lib/push';
import { loadThemePref } from '@/lib/prefs';
import { loadToken, useToken } from '@/lib/api';
import { reloadWidgetOnLeave, syncWidget } from '@/lib/widget';
import { useTheme } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

export default function Root() {
  const token = useToken();
  const t = useTheme();
  useEffect(() => { Promise.all([loadToken(), loadThemePref()]).finally(() => SplashScreen.hideAsync()); }, []);
  // Є вхід → дозвіл на пуші і токен на сервер; тапи по пушах відкривають потрібне.
  useEffect(() => { if (token) { registerPush(); return listenPushTaps((id) => openTask(id)); } }, [token]);
  // Віджет на головному екрані: ключ у спільне сховище, оновлення при виході з додатку.
  useEffect(() => { if (token !== undefined) syncWidget(token); }, [token]);
  useEffect(() => reloadWidgetOnLeave(), []);
  if (token === undefined) return null;
  if (!token) return <Login />;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <NativeTabs tintColor={t.accent}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Головна</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tasks">
        <NativeTabs.Trigger.Label>План</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'calendar', selected: 'calendar' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="calendar">
        <NativeTabs.Trigger.Label>Календар</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'calendar.day.timeline.left', selected: 'calendar.day.timeline.left' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="clients">
        <NativeTabs.Trigger.Label>Проєкти</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'square.stack', selected: 'square.stack.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="menu">
        <NativeTabs.Trigger.Label>Профіль</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} />
      </NativeTabs.Trigger>
    </NativeTabs>
    <SafeBox name="Задача" onReset={closeTask}><TaskSheet /></SafeBox>
    <SafeBox name="Кнопка +"><QuickFab /></SafeBox>
    <SafeBox name="Нова задача" onReset={addTaskSheet.close}><QuickAdd /></SafeBox>
    <SafeBox name="Налаштування" onReset={settingsSheet.close}><Settings /></SafeBox>
    <SafeBox name="Закрити день" onReset={reviewSheet.close}><DayReview /></SafeBox>
    <SafeBox name="Поле вводу"><AskTextHost /></SafeBox>
    </GestureHandlerRootView>
  );
}
