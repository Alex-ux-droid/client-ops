// Дизайн-система Business OS (ТЗ 15.12): нативний iOS + мінімалізм Linear + компактність Things 3.
// Кольори: помаранчевий — дії, червоний — критичне, зелений — зроблено, жовтий — увага, сірий — другорядне.
// Відступи — сітка 4/8 (SP), заокруглення помірні (R), шрифт — системний SF Pro (fontFamily не задаємо), розміри — TYPE.
import { useColorScheme } from 'react-native';

export const ACCENT = '#FF5A1F';

const dark = {
  bg: '#000000', card: '#1C1C1E', raised: '#2C2C2E', text: '#FFFFFF', text2: 'rgba(235, 235, 245, 0.62)', dim: '#8E8E93', line: 'rgba(84, 84, 88, 0.55)',
  accent: ACCENT, onAccent: '#FFFFFF', accentSoft: 'rgba(255, 90, 31, 0.18)',
  ink: '#FFFFFF', onInk: '#000000',
  ok: '#30D158', warn: '#FFD60A', bad: '#FF453A', chip: 'rgba(118, 118, 128, 0.24)', fill: 'rgba(118, 118, 128, 0.18)',
  okSoft: 'rgba(48, 209, 88, 0.16)', badSoft: 'rgba(255, 69, 58, 0.16)', warnSoft: 'rgba(255, 214, 10, 0.16)',
};
const light: typeof dark = {
  bg: '#F2F2F7', card: '#FFFFFF', raised: '#FFFFFF', text: '#000000', text2: 'rgba(60, 60, 67, 0.72)', dim: '#8A8A8E', line: 'rgba(60, 60, 67, 0.18)',
  accent: ACCENT, onAccent: '#FFFFFF', accentSoft: 'rgba(255, 90, 31, 0.12)',
  ink: '#000000', onInk: '#FFFFFF',
  ok: '#1F9D45', warn: '#B87F00', bad: '#E0342A', chip: 'rgba(118, 118, 128, 0.12)', fill: 'rgba(118, 118, 128, 0.08)',
  okSoft: 'rgba(31, 157, 69, 0.12)', badSoft: 'rgba(224, 52, 42, 0.10)', warnSoft: 'rgba(184, 127, 0, 0.12)',
};
export type Theme = typeof dark;
export const useTheme = (): Theme => (useColorScheme() === 'light' ? light : dark);
export const tone = (t: Theme, x?: string | null) => (x === 'bad' || x === 'critical' ? t.bad : x === 'ok' ? t.ok : x === 'warn' ? t.warn : t.text);

/** Відступи (pt), сітка 4/8. Екран — 16 по горизонталі. */
export const SP = { xxs: 2, xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, screen: 16 } as const;
/** Заокруглення: картки/групи 12, елементи 8, «пігулки» лише для фільтрів. */
export const R = { card: 12, item: 8, pill: 999 } as const;
/** Типографіка iOS (розміри Apple HIG). Dynamic Type працює, бо висоти рядків — мінімальні, не фіксовані. */
export const TYPE = {
  large: { fontSize: 30, fontWeight: '700' as const, letterSpacing: 0.2 },
  title: { fontSize: 22, fontWeight: '700' as const },
  headline: { fontSize: 17, fontWeight: '600' as const },
  body: { fontSize: 17 },
  callout: { fontSize: 16 },
  sub: { fontSize: 15 },
  foot: { fontSize: 13 },
  cap: { fontSize: 12 },
  section: { fontSize: 13, fontWeight: '600' as const, letterSpacing: 0.3 },
} as const;
/** Мінімальні висоти: рядок списку 56 (з підрядком), зона натискання 44. */
export const ROW = 56, HIT = 44;
