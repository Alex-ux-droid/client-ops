// Пуші: дозвіл, Expo-токен → сервер (/api/mobile/push). Які саме пуші — сервер (lib/push.ts), вимикаються в Налаштуваннях.
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { api } from '@/lib/api';
import { reviewSheet } from '@/lib/events';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

// projectId записує `eas init` у app.json під час збірки/оновлення в CI.
const projectId: string | undefined = (() => { try { return require('../../app.json').expo.extra?.eas?.projectId; } catch { return undefined; } })();

export async function registerPush() {
  try {
    const cur = await Notifications.getPermissionsAsync();
    const st = cur.granted ? cur : await Notifications.requestPermissionsAsync();
    if (!st.granted) return;
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await api('/api/mobile/push', { method: 'POST', body: { token: data } });
  } catch { /* без пушів додаток працює далі */ }
}

// Тап по пушу: задача → картка задачі, клієнт → картка проєкту, план → Задачі, вечір → «Закрити день».
export function listenPushTaps(openTask: (id: number) => void) {
  const go = (d: Record<string, unknown> | undefined) => {
    if (!d) return;
    if (typeof d.task === 'number') openTask(d.task);
    else if (typeof d.client === 'number') router.navigate(`/clients/${d.client}`);
    else if (d.to === 'tasks') router.navigate('/tasks');
    else if (d.to === 'review') reviewSheet.open();
  };
  Notifications.getLastNotificationResponseAsync().then((r) => go(r?.notification.request.content.data)).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener((r) => go(r.notification.request.content.data));
  return () => sub.remove();
}
