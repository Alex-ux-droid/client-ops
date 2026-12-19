// Вібровідгук — одна точка на всю апку, щоб «відчуття» було однакове на всіх екранах.
// tap — легкий дотик (кнопка), select — перемикач/вибір, snap — свайп дійшов до дії, success/warn/error — результат.
import * as Haptics from 'expo-haptics';

const safe = (p: Promise<unknown>) => { p.catch(() => {}); };

export const haptic = {
  tap: () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  soft: () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)),
  snap: () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  select: () => safe(Haptics.selectionAsync()),
  success: () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warn: () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
