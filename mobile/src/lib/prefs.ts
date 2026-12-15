// Налаштування додатку на телефоні: тема (як у системі / темна / світла). Зберігається в Keychain, застосовується через Appearance.
import * as SecureStore from 'expo-secure-store';
import { Appearance } from 'react-native';

export type ThemePref = 'auto' | 'dark' | 'light';
const KEY = 'theme_pref';
export async function getThemePref(): Promise<ThemePref> {
  const v = await SecureStore.getItemAsync(KEY).catch(() => null);
  return v === 'dark' || v === 'light' ? v : 'auto';
}
// Тільки при старті: застосувати збережену тему. (Не викликати під час показу вікна — iOS міняє стиль усіх вікон.)
export async function loadThemePref(): Promise<ThemePref> {
  const v = await getThemePref();
  if (v !== 'auto') Appearance.setColorScheme(v);
  return v;
}
export async function saveThemePref(v: ThemePref) {
  Appearance.setColorScheme(v);
  await SecureStore.setItemAsync(KEY, v).catch(() => {});
}
