// Дизайн-система — стиль «А · Світлий» (20.12, вибір Саші; референс Things 3 / Нагадування): усе біле, списки — прості білі рядки з тонкими лініями,
// картки-зведення — світло-сірі (soft). Темний «асфальт» — ЛИШЕ один акцент на екрані (напр. «Зараз» на Головній, Card dark).
// Кольори: чорний — дії (кнопки, активні вкладки), зелений — зроблено/галочки, червоний — прострочене/критичне, жовтий — увага.
// Помаранчевого більше нема. Дві палітри: PAGE (сторінка, білий) і INK (усередині темного блоку). Card і <Ink> самі
// перемикають палітру для всього, що всередині, тому useTheme() у рядку всередині картки вже дає білий текст.
// Відступи — сітка 4/8 (SP), заокруглення помірні (R), шрифт — системний SF Pro (fontFamily не задаємо), розміри — TYPE.
import { createContext, createElement, type ReactNode, useContext } from 'react';

/** Темний асфальт — колір блоків: майже чорний з ледь сірим відтінком (Саша 19.12: «ще темніший»). */
export const ASPHALT = '#18191B';

const PAGE = {
  bg: '#FFFFFF', card: '#FFFFFF', soft: '#F4F5F7', raised: '#FFFFFF', field: '#F2F3F5', text: '#0E0F11', text2: 'rgba(14, 15, 17, 0.68)', dim: '#8B9098', line: 'rgba(14, 15, 17, 0.10)',
  accent: '#0E0F11', onAccent: '#FFFFFF', accentSoft: 'rgba(14, 15, 17, 0.07)',
  ink: '#0E0F11', onInk: '#FFFFFF',
  ok: '#1E9E50', warn: '#B98000', bad: '#E5322B', chip: 'rgba(14, 15, 17, 0.06)', fill: 'rgba(14, 15, 17, 0.05)',
  okSoft: 'rgba(30, 158, 80, 0.12)', badSoft: 'rgba(229, 50, 43, 0.10)', warnSoft: 'rgba(185, 128, 0, 0.12)',
};
export type Theme = typeof PAGE;
/** Палітра всередині темного блоку. */
export const INK: Theme = {
  bg: ASPHALT, card: ASPHALT, soft: '#26282B', raised: '#26282B', field: 'rgba(255, 255, 255, 0.08)', text: '#FFFFFF', text2: 'rgba(255, 255, 255, 0.74)', dim: '#8E949C', line: 'rgba(255, 255, 255, 0.09)',
  accent: '#FFFFFF', onAccent: '#0E0F11', accentSoft: 'rgba(255, 255, 255, 0.12)',
  ink: '#FFFFFF', onInk: '#0E0F11',
  ok: '#34D46B', warn: '#F2B21B', bad: '#FF5A4E', chip: 'rgba(255, 255, 255, 0.10)', fill: 'rgba(255, 255, 255, 0.08)',
  okSoft: 'rgba(52, 212, 107, 0.16)', badSoft: 'rgba(255, 90, 78, 0.16)', warnSoft: 'rgba(242, 178, 27, 0.16)',
};
export { PAGE };

const Ctx = createContext<Theme>(PAGE);
export const useTheme = (): Theme => useContext(Ctx);
/** Усе всередині — на темному блоці (білий текст, світлі лінії). */
export const Ink = ({ children }: { children: ReactNode }) => createElement(Ctx.Provider, { value: INK }, children);
export const tone = (t: Theme, x?: string | null) => (x === 'bad' || x === 'critical' ? t.bad : x === 'ok' ? t.ok : x === 'warn' ? t.warn : t.text);

/** Відступи (pt), сітка 4/8. Екран — 16 по горизонталі. */
export const SP = { xxs: 2, xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, screen: 16 } as const;
/** Заокруглення: картки/групи 16, елементи 10, «пігулки» лише для фільтрів. */
export const R = { card: 16, item: 10, pill: 999 } as const;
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
  section: { fontSize: 13, fontWeight: '600' as const },
} as const;
/** Мінімальні висоти: рядок списку 56 (з підрядком), зона натискання 44. */
export const ROW = 56, HIT = 44;
