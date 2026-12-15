// Налаштування додатку на телефоні: тема (як у системі / темна / світла). Зберігається в Keychain, застосовується через Appearance.
import * as SecureStore from 'expo-secure-store';
import { Appearance } from 'react-native';

export type ThemePref = 'auto' | 'dark' | 'light';
const KEY = 'theme_pref';
export async function loadThemePref(): Promise<ThemePref> {
  const v = ((await SecureStore.getItemAsync(KEY).catch(() => null)) ?? 'auto') as ThemePref;
  Appearance.setColorScheme(v);
  return v;
}
export async function saveThemePref(v: ThemePref) {
  Appearance.setColorScheme(v);
  await SecureStore.setItemAsync(KEY, v).catch(() => {});
}
