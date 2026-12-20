// Вхід: пароль → кнопка «✅ Це я» в Telegram → ключ пристрою на 180 днів у Keychain.
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardBox } from '@/components/KeyboardBox';
import { api, saveToken } from '@/lib/api';
import { btn } from './ui';
import { useTheme } from '@/lib/theme';

export default function Login() {
  const t = useTheme();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!wait) return;
    const started = Date.now();
    const timer = setInterval(async () => {
      try {
        const r = await api<{ state: string; token?: string }>(`/api/mobile/login?id=${encodeURIComponent(wait)}`);
        if (r.state === 'ok' && r.token) { clearInterval(timer); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); await saveToken(r.token); }
        else if (r.state === 'no' || r.state === 'gone' || Date.now() - started > 5 * 60_000) {
          clearInterval(timer); setWait(null); setErr(r.state === 'no' ? 'Вхід відхилено в Telegram.' : 'Час вийшов. Спробуй ще раз.');
        }
      } catch { /* мережа — питаємо далі */ }
    }, 2000);
    return () => clearInterval(timer);
  }, [wait]);

  const submit = async () => {
    if (!pw || busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await api<{ wait?: string; token?: string }>('/api/mobile/login', { method: 'POST', body: { password: pw } });
      if (r.token) await saveToken(r.token);
      else if (r.wait) setWait(r.wait);
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setErr(e instanceof Error ? e.message : 'Немає звʼязку');
    } finally { setBusy(false); }
  };

  return (
    <KeyboardBox style={{ backgroundColor: t.bg }}><View style={s.wrap}>
      <View style={s.box}>
        <Text style={[s.h, { color: t.text }]}>Client Ops</Text>
        {wait ? (
          <View style={{ gap: 16, alignItems: 'center' }}>
            <ActivityIndicator />
            <Text style={[s.p, { color: t.text }]}>Підтверди вхід у Telegram: «✅ Це я»</Text>
            <Pressable onPress={() => setWait(null)}><Text style={{ color: t.dim }}>Скасувати</Text></Pressable>
          </View>
        ) : (
          <>
            <TextInput
              value={pw} onChangeText={setPw} onSubmitEditing={submit} placeholder="Пароль" placeholderTextColor={t.dim}
              secureTextEntry textContentType="password" autoComplete="current-password" returnKeyType="go" autoFocus
              style={[s.input, { color: t.text, backgroundColor: t.field, borderColor: t.line }]}
            />
            <Pressable onPress={submit} style={({ pressed }) => [btn(t), { opacity: pressed || busy ? 0.7 : 1 }]}>
              {busy ? <ActivityIndicator color={t.onAccent} /> : <Text style={{ color: t.onAccent, fontSize: 17, fontWeight: '600' }}>Увійти</Text>}
            </Pressable>
          </>
        )}
        {err ? <Text style={{ color: t.bad, textAlign: 'center' }}>{err}</Text> : null}
      </View>
    </View></KeyboardBox>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center' },
  box: { paddingHorizontal: 28, gap: 14 },
  h: { fontSize: 34, fontWeight: '800', textAlign: 'center', marginBottom: 12 },
  p: { fontSize: 17, textAlign: 'center' },
  input: { fontSize: 17, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14 },
});
