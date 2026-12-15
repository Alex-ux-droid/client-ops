// Збірка 1.0.0 без expo-notifications: пуші вимкнені (є тільки в 1.1.0+).
export async function registerPush() {}
export function listenPushTaps(_openTask: (id: number) => void) { return () => {}; }
