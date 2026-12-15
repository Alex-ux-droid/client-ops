// Задачі: зверху швидке додавання (назва + коли), далі вкладки Фокус / Тиждень / Пізніше / Готово.
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card, Empty, TaskRow, type Task } from '@/components/ui';
import { api, useData } from '@/lib/api';
import { useTheme } from '@/lib/theme';

const VIEWS = [
  { k: 'focus', l: 'Фокус' },
  { k: 'week', l: 'Тиждень' },
  { k: 'later', l: 'Пізніше' },
  { k: 'done', l: 'Готово' },
] as const;
const WHEN = [
  { k: 'today', l: 'Сьогодні' },
  { k: 'tomorrow', l: 'Завтра' },
  { k: 'none', l: 'Без дати' },
] as const;
const kyivDay = (plus: number) => new Date(Date.now() + 2 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10);

export default function Tasks() {
  const t = useTheme();
  const [view, setView] = useState<(typeof VIEWS)[number]['k']>('focus');
  const [when, setWhen] = useState<(typeof WHEN)[number]['k']>('today');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const { data, setData, error, refreshing, reload } = useData<{ tasks: Task[] }>(`/api/mobile/tasks?view=${view}`);

  const toggle = async (task: Task) => {
    const status = task.status === 'done' ? 'todo' : 'done';
    setData((x) => x && { tasks: x.tasks.map((f) => (f.id === task.id ? { ...f, status } : f)) });
    await api('/api/mobile/tasks', { method: 'PATCH', body: { id: task.id, status } }).catch((e) => Alert.alert('Не вийшло', String(e.message)));
  };

  const add = async () => {
    const text = title.trim();
    if (!text || saving) return;
    setSaving(true);
    try {
      const due = when === 'today' ? kyivDay(0) : when === 'tomorrow' ? kyivDay(1) : null;
      await api('/api/mobile/tasks', { method: 'POST', body: { title: text, due_date: due } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTitle('');
      reload();
    } catch (e) {
      Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку');
    } finally { setSaving(false); }
  };

  const list = data?.tasks ?? [];
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.page}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => reload(true)} />}>
        <Text style={[s.h1, { color: t.text }]}>Задачі</Text>

        <Card style={{ padding: 12, gap: 10, marginTop: 12 }}>
          <TextInput
            value={title} onChangeText={setTitle} onSubmitEditing={add} placeholder="Нова задача…" placeholderTextColor={t.dim}
            returnKeyType="done" style={[s.input, { color: t.text }]}
          />
          <View style={s.row}>
            {WHEN.map((w) => (
              <Pressable key={w.k} onPress={() => { Haptics.selectionAsync(); setWhen(w.k); }}
                style={[s.chip, { backgroundColor: when === w.k ? t.accent : t.chip }]}>
                <Text style={{ color: when === w.k ? t.onAccent : t.text, fontSize: 14 }}>{w.l}</Text>
              </Pressable>
            ))}
            <Pressable onPress={add} disabled={!title.trim() || saving} style={[s.add, { backgroundColor: t.accent, opacity: title.trim() && !saving ? 1 : 0.4 }]}>
              <Text style={{ color: t.onAccent, fontWeight: '600', fontSize: 14 }}>Додати</Text>
            </Pressable>
          </View>
        </Card>

        <View style={[s.seg, { backgroundColor: t.chip }]}>
          {VIEWS.map((v) => (
            <Pressable key={v.k} onPress={() => { Haptics.selectionAsync(); setView(v.k); }}
              style={[s.segI, view === v.k && { backgroundColor: t.card }]}>
              <Text style={{ color: t.text, fontSize: 14, fontWeight: view === v.k ? '600' : '400' }}>{v.l}</Text>
            </Pressable>
          ))}
        </View>

        {error && !data ? <Text style={{ color: t.bad, marginTop: 16 }}>{error}</Text> : null}
        <Card style={{ marginTop: 12 }}>
          {list.length ? list.map((x, i) => <TaskRow key={x.id} task={x} onToggle={toggle} onChange={reload} last={i === list.length - 1} />)
            : <Empty text={!data ? 'Завантажую…' : view === 'done' ? 'Ще нічого не закрито.' : 'Тут порожньо.'} />}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 110 },
  h1: { fontSize: 30, fontWeight: '800' },
  input: { fontSize: 17, paddingVertical: 6 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  add: { marginLeft: 'auto', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  seg: { flexDirection: 'row', borderRadius: 10, padding: 3, marginTop: 16 },
  segI: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 8 },
});
