// Кольори додатку: чорний і білий + один акцент (Марс з іконки). Акцент міняється тут, у ACCENT.
import { useColorScheme } from 'react-native';

export const ACCENT = '#FF5A1F';

const dark = {
  bg: '#000000', card: '#121214', raised: '#1C1C1F', text: '#FFFFFF', dim: '#8E8E93', line: 'rgba(255, 255, 255, 0.09)',
  accent: ACCENT, onAccent: '#FFFFFF', accentSoft: 'rgba(255, 90, 31, 0.16)',
  ink: '#FFFFFF', onInk: '#000000',
  ok: '#30D158', warn: '#FFD60A', bad: '#FF453A', chip: 'rgba(255, 255, 255, 0.08)',
};
const light: typeof dark = {
  bg: '#F2F2F4', card: '#FFFFFF', raised: '#FFFFFF', text: '#0A0A0A', dim: '#6E6E73', line: 'rgba(0, 0, 0, 0.08)',
  accent: ACCENT, onAccent: '#FFFFFF', accentSoft: 'rgba(255, 90, 31, 0.12)',
  ink: '#0A0A0A', onInk: '#FFFFFF',
  ok: '#1FA347', warn: '#C98A00', bad: '#E5342A', chip: 'rgba(0, 0, 0, 0.05)',
};
export type Theme = typeof dark;
export const useTheme = (): Theme => (useColorScheme() === 'light' ? light : dark);
export const tone = (t: Theme, x?: string | null) => (x === 'bad' ? t.bad : x === 'ok' ? t.ok : x === 'warn' ? t.warn : t.text);
