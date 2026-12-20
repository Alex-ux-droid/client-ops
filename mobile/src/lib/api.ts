// Запити до сервера з ключем пристрою (Authorization: Device ...). Ключ — у захищеному сховищі iPhone (Keychain).
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { API_URL } from './config';
import { makeRepeatGuard } from './once';

const KEY = 'device_token';
let token: string | null | undefined; // undefined — ще не прочитали
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export async function loadToken() {
  token = (await SecureStore.getItemAsync(KEY)) ?? null;
  emit();
}
export async function saveToken(t: string | null) {
  if (t) await SecureStore.setItemAsync(KEY, t);
  else await SecureStore.deleteItemAsync(KEY);
  token = t;
  emit();
}
export const useToken = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => token);

export class AuthError extends Error {}

// Та сама дія з тими самими даними вдруге за 10 с (подвійний тап, повтор) — не шлемо, віддаємо першу відповідь (UI-RULES 2.10).
const repeat = makeRepeatGuard<Promise<unknown>>(10_000);

export function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  if ((init.method ?? 'GET') !== 'POST') return send<T>(path, init);
  const key = `${path} ${JSON.stringify(init.body ?? null)}`;
  return repeat(key, () => send<T>(path, init).catch((e) => { repeat.forget(key); throw e; })) as Promise<T>;
}

async function send<T>(path: string, init: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(API_URL + path, {
    method: init.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Device ${token}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (res.status === 401 && token) { await saveToken(null); throw new AuthError('Потрібен вхід'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Помилка ${res.status}`);
  return data as T;
}

// Файл на сервер (голосовий запис): multipart, той самий ключ пристрою.
export async function upload<T>(path: string, field: string, file: { uri: string; name: string; type: string }): Promise<T> {
  const fd = new FormData();
  fd.append(field, file as unknown as Blob);
  const res = await fetch(API_URL + path, { method: 'POST', headers: token ? { authorization: `Device ${token}` } : {}, body: fd });
  if (res.status === 401 && token) { await saveToken(null); throw new AuthError('Потрібен вхід'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Помилка ${res.status}`);
  return data as T;
}

// Дані екрана: вантажимо при відкритті, при поверненні в додаток і потягнувши вниз.
export function useData<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    try { setData(await api<T>(path)); setError(null); }
    catch (e) { if (!(e instanceof AuthError)) setError(e instanceof Error ? e.message : 'Немає звʼязку'); }
    finally { setRefreshing(false); }
  }, [path]);
  useEffect(() => {
    load();
    const s = AppState.addEventListener('change', (st) => { if (st === 'active') load(); });
    return () => s.remove();
  }, [load]);
  return { data, setData, error, refreshing, reload: load };
}

// Картинка з сервера (лого, файли) — з тим самим ключем пристрою.
export const authImage = (path: string) => ({ uri: API_URL + path, headers: token ? { authorization: `Device ${token}` } : undefined });
