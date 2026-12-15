// «Нова задача»: аркуш знизу з будь-якого екрана (кнопка +). Назва, коли, клієнт, «важливо».
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { addTaskSheet, tasksChanged, useAddTaskSheet } from '@/lib/events';
import { useTheme } from '@/lib/theme';
const KIND_ORDER = ['client', 'partner', 'own_product'];

const kyivDay = (plus: number) => new Date(Date.now() + 2 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10);
const nextMonday = () => { const d = new Date(Date.now() + 2 * 3600_000); return kyivDay(((8 - d.getUTCDay()) % 7) || 7); };
const WHEN = [{ l: 'Сьогодні', d: () => kyivDay(0) }, { l: 'Завтра', d: () => kyivDay(1) }, { l: 'Понеділок', d: nextMonday }, { l: 'Без дати', d: () => null }];

export default function AddTaskSheet() {
  const t = useTheme();
  const { open, clientId } = useAddTaskSheet();
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState(0);
  const [client, setClient] = useState<number | null>(null);
  const [high, setHigh] = useState(false);
  const [clients, setClients] = useState<{ id: number; name: string; status: string; kind?: string }[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(''); setWhen(0); setHigh(false); setClient(clientId ?? null);
    api<{ clients: { id: number; name: string; status: string; kind?: string }[] }>('/api/mobile/clients').then((r) => setClients(r.clients.filter((c) => c.status === 'active' || c.status === 'lead').sort((a, b) => KIND_ORDER.indexOf(a.kind ?? 'client') - KIND_ORDER.indexOf(b.kind ?? 'client')))).catch(() => {});
  }, [open, clientId]);

  const save = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      await api('/api/mobile/tasks', { method: 'POST', body: { title: title.trim(), due_date: WHEN[when].d(), client_id: client, priority: high ? 'high' : 'normal' } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      tasksChanged();
      addTaskSheet.close();
    } catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
    finally { setBusy(false); }
  };

  const Chip = ({ on, text, onPress }: { on: boolean; text: string; onPress: () => void }) => (
    <Pressable onPress={() => { Haptics.selectionAsync(); onPress(); }} style={[s.chip, { backgroundColor: on ? t.ink : t.chip }]}>
      <Text style={{ color: on ? t.onInk : t.text, fontSize: 15, fontWeight: on ? '600' : '400' }}>{text}</Text>
    </Pressable>
  );

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={addTaskSheet.close}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={s.bar}>
          <Pressable onPress={addTaskSheet.close} hitSlop={12}><Text style={{ color: t.dim, fontSize: 17 }}>Скасувати</Text></Pressable>
          <Text style={{ color: t.text, fontSize: 17, fontWeight: '600' }}>Нова задача</Text>
          <Pressable onPress={save} disabled={!title.trim() || busy} hitSlop={12}>
            {busy ? <ActivityIndicator /> : <Text style={{ color: title.trim() ? t.accent : t.dim, fontSize: 17, fontWeight: '700' }}>Додати</Text>}
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 18, gap: 18 }} keyboardShouldPersistTaps="handled">
          <TextInput autoFocus value={title} onChangeText={setTitle} placeholder="Що треба зробити?" placeholderTextColor={t.dim} multiline
            onSubmitEditing={save} submitBehavior="submit" returnKeyType="done" selectionColor={t.accent} style={[s.input, { color: t.text }]} />
          <View style={s.row}>{WHEN.map((w, i) => <Chip key={w.l} on={when === i} text={w.l} onPress={() => setWhen(i)} />)}</View>
          <Pressable onPress={() => { Haptics.selectionAsync(); setHigh((h) => !h); }} style={[s.chip, { alignSelf: 'flex-start', backgroundColor: high ? t.accent : t.chip }]}>
            <Text style={{ color: high ? '#fff' : t.text, fontSize: 15, fontWeight: high ? '600' : '400' }}>{high ? '🔥 Важливо' : 'Важливо?'}</Text>
          </Pressable>
          {clients.length ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: t.dim, fontSize: 13 }}>ПРОЄКТ</Text>
              <View style={s.row}>
                <Chip on={client === null} text="Особисте" onPress={() => setClient(null)} />
                {clients.map((c) => <Chip key={c.id} on={client === c.id} text={c.name} onPress={() => setClient(c.id)} />)}
              </View>
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

// Кругла кнопка «+» над вкладками.
export function AddButton({ clientId = null }: { clientId?: number | null }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); addTaskSheet.open(clientId); }}
      style={({ pressed }) => [s.fab, { backgroundColor: t.accent, transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
      <Text style={{ color: '#fff', fontSize: 30, lineHeight: 32, fontWeight: '400' }}>+</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 18, paddingBottom: 6 },
  input: { fontSize: 20, fontWeight: '500', minHeight: 60 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  fab: { position: 'absolute', right: 20, bottom: 104, width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#FF5A1F', shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
});
