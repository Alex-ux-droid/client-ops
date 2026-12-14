// Кольори як у вебі Client Ops: світлий фон, білі картки, графітовий акцент; темна тема — «асфальт».
import { useColorScheme } from 'react-native';

const light = {
  bg: '#f4f5f7', card: '#ffffff', text: '#1d2127', dim: '#6b7280', line: 'rgba(17, 24, 39, 0.08)',
  accent: '#2b2f36', onAccent: '#ffffff', ok: '#16a34a', warn: '#d97706', bad: '#dc2626', chip: 'rgba(17, 24, 39, 0.06)',
};
const dark: typeof light = {
  bg: '#16191d', card: '#23272d', text: '#eef0f3', dim: '#9aa1ab', line: 'rgba(255, 255, 255, 0.08)',
  accent: '#eef0f3', onAccent: '#16191d', ok: '#4ade80', warn: '#fbbf24', bad: '#f87171', chip: 'rgba(255, 255, 255, 0.08)',
};
export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
export const tone = (t: Theme, x?: string | null) => (x === 'bad' ? t.bad : x === 'ok' ? t.ok : x === 'warn' ? t.warn : t.text);
