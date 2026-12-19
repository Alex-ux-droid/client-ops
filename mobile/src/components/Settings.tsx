// Налаштування: пуші, версія, вийти. (Теми нема: одна світла, 19.12.)
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Card } from '@/components/ui';
import { api, saveToken } from '@/lib/api';
import { settingsSheet, useSettingsSheet } from '@/lib/events';
import { INK, useTheme } from '@/lib/theme';

// Версія з app.json (без expo-constants / expo-updates: їхній JS падав «Cannot read property 'next' of undefined»).
const VERSION: string = (() => { try { return String(require('../../app.json').expo.version); } catch { return ''; } })();

export default function Settings() {
  const t = useTheme();
  const k = INK; // усередині темних блоків
  const { open } = useSettingsSheet();
  const [push, setPush] = useState<{ key: string; label: string; on: boolean }[]>([]);
  useEffect(() => {
    if (!open) return;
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
          {push.length ? (
            <>
              <Text style={[s.label, { color: t.dim }]}>ПУШІ</Text>
              <Card>
                {push.map((x, i) => (
                  <View key={x.key} style={[s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: k.line }]}>
                    <Text style={{ color: k.text, fontSize: 16, flex: 1 }}>{x.label}</Text>
                    <Switch value={x.on} onValueChange={(v) => togglePush(x.key, v)} trackColor={{ true: k.ok }} />
                  </View>
                ))}
              </Card>
            </>
          ) : null}
          <Text style={[s.label, { color: t.dim, marginTop: 16 }]}>ДОДАТОК</Text>
          <Card>
            <View style={s.row}><Text style={{ color: k.text, fontSize: 16, flex: 1 }}>Версія</Text><Text style={{ color: k.dim, fontSize: 15 }}>{VERSION}</Text></View>
            <Pressable onPress={() => Alert.alert('Вийти з додатку?', 'Щоб зайти знову, знадобиться пароль і підтвердження в Telegram.', [
              { text: 'Скасувати', style: 'cancel' },
              { text: 'Вийти', style: 'destructive', onPress: () => { settingsSheet.close(); saveToken(null); } },
            ])} style={[s.row, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: k.line }]}>
              <Text style={{ color: k.bad, fontSize: 16 }}>Вийти</Text>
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
