// Віджет на головному екрані (mobile/targets/widget): кладемо ключ пристрою і адресу сервера в спільне сховище (App Group),
// віджет сам тягне /api/mobile/widget. Коли виходиш з додатку — просимо віджет оновитись (щоб бачив щойно змінене).
import { AppState } from 'react-native';
import { API_URL } from './config';

const GROUP = 'group.com.alexbentsa.clientops';

// Нативний модуль є лише у збірці з віджетом (1.2.0+); у старій — тихо нічого.
type Storage = { new (g: string): { set(k: string, v?: string): void; remove(k: string): void }; reloadWidget(name?: string): void };
const ES: Storage | null = (() => { try { return require('@bacons/apple-targets').ExtensionStorage; } catch { return null; } })();

export function syncWidget(token: string | null) {
  if (!ES) return;
  try {
    const s = new ES(GROUP);
    if (token) { s.set('token', token); s.set('api', API_URL); } else { s.remove('token'); s.remove('cache'); }
    ES.reloadWidget();
  } catch { /* без віджета додаток працює далі */ }
}

export function reloadWidgetOnLeave() {
  const sub = AppState.addEventListener('change', (st) => { if (st === 'background' && ES) { try { ES.reloadWidget(); } catch { /* */ } } });
  return () => sub.remove();
}
