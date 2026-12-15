// Налаштування: тема (як у системі / темна / світла), версія, вийти.
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Card } from '@/components/ui';
import { api, saveToken } from '@/lib/api';
import { settingsSheet, useSettingsSheet } from '@/lib/events';
import { getThemePref, saveThemePref, type ThemePref } from '@/lib/prefs';
import { useTheme } from '@/lib/theme';

// Версія з app.json (без expo-constants / expo-updates: їхній JS падав «Cannot read property 'next' of undefined»).
const VERSION: string = (() => { try { return String(require('../../app.json').expo.version); } catch { return ''; } })();

const THEMES: { k: ThemePref; l: string }[] = [{ k: 'auto', l: 'Як у системі' }, { k: 'dark', l: 'Темна' }, { k: 'light', l: 'Світла' }];

export default function Settings() {
  const t = useTheme();
  const { open } = useSettingsSheet();
  const [pref, setPref] = useState<ThemePref>('auto');
  const [push, setPush] = useState<{ key: string; label: string; on: boolean }[]>([]);
  useEffect(() => {
    if (!open) return;
    getThemePref().then(setPref);
    api<{ prefs: { key: string; label: string; on: boolean }[] }>('/api/mobile/push').then((r) => setPush(r.prefs)).catch(() => {});
  }, [open]);
  const togglePush = (key: string, on: boolean) => {
    Haptics.selectionAsync();
    setPush((p) => p.map((x) => (x.key === key ? { ...x, on } : x)));
    api('/api/mobile/push', { method: 'PATCH', body: { key, on } }).catch((e) => Alert.alert('Не збережено', String(e.message)));
  };

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={settingsSheet.close}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={s.bar}>
          <Text style={{ color: t.text, fontSize: 17, fontWeight: '600' }}>Налаштування</Text>
          <Pressable onPress={settingsSheet.close} hitSlop={12}><Text style={{ color: t.accent, fontSize: 17, fontWeight: '600' }}>Готово</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 40 }}>
          <Text style={[s.label, { color: t.dim }]}>ТЕМА</Text>
          <Card>
            {THEMES.map((x, i) => (
              <Pressable key={x.k} onPress={() => { Haptics.selectionAsync(); setPref(x.k); saveThemePref(x.k); }}
                style={[s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                <Text style={{ color: t.text, fontSize: 16, flex: 1 }}>{x.l}</Text>
                {pref === x.k ? <Text style={{ color: t.accent, fontSize: 17, fontWeight: '700' }}>✓</Text> : null}
              </Pressable>
            ))}
          </Card>
          {push.length ? (
            <>
              <Text style={[s.label, { color: t.dim, marginTop: 16 }]}>ПУШІ</Text>
              <Card>
                {push.map((x, i) => (
                  <View key={x.key} style={[s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                    <Text style={{ color: t.text, fontSize: 16, flex: 1 }}>{x.label}</Text>
                    <Switch value={x.on} onValueChange={(v) => togglePush(x.key, v)} trackColor={{ true: t.accent }} />
                  </View>
                ))}
              </Card>
            </>
          ) : null}
          <Text style={[s.label, { color: t.dim, marginTop: 16 }]}>ДОДАТОК</Text>
          <Card>
            <View style={s.row}><Text style={{ color: t.text, fontSize: 16, flex: 1 }}>Версія</Text><Text style={{ color: t.dim, fontSize: 15 }}>{VERSION}</Text></View>
            <Pressable onPress={() => Alert.alert('Вийти з додатку?', 'Щоб зайти знову, знадобиться пароль і підтвердження в Telegram.', [
              { text: 'Скасувати', style: 'cancel' },
              { text: 'Вийти', style: 'destructive', onPress: () => { settingsSheet.close(); saveToken(null); } },
            ])} style={[s.row, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
              <Text style={{ color: t.bad, fontSize: 16 }}>Вийти</Text>
            </Pressable>
          </Card>
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 18, paddingBottom: 6 },
  label: { fontSize: 13, paddingHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
});
