// Промпт для іншого чату: беру з сервера і відкриваю меню «Поділитись» iOS — там «Скопіювати» або одразу Claude / ChatGPT.
// Відповідь чату (блок [CLIENT-OPS:РОБОТА]) Саша вставляє в Джері — той розкладає по проєктах.
import * as Haptics from 'expo-haptics';
import { Alert, Share } from 'react-native';
import { api } from '@/lib/api';

export async function sharePrompt(kind: 'work' | 'update', clientId?: number) {
  try {
    Haptics.selectionAsync();
    const q = kind === 'update' ? `?type=update&client=${clientId}` : '?type=work';
    const { text } = await api<{ text: string }>(`/api/mobile/prompt${q}`);
    await Share.share({ message: text });
  } catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
}

export const PROMPT_HINT = 'Встав у чат, де це обговорював → відповідь чату встав Джері. Він сам створить проєкти й задачі.';
