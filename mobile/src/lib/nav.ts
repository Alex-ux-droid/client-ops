// Усі переходи вперед — ТІЛЬКИ тут (UI-RULES 2.2): два швидкі тапи не відкривають екран двічі.
// router.push / router.navigate напряму в екранах заборонені (ловить tests/freeze.test.ts).
import { router } from 'expo-router';
import { makeTapGate } from './once';

const gate = makeTapGate(600);
export const nav = {
  push: ((...a: Parameters<typeof router.push>) => { if (gate()) router.push(...a); }) as typeof router.push,
  navigate: ((...a: Parameters<typeof router.navigate>) => { if (gate()) router.navigate(...a); }) as typeof router.navigate,
};
