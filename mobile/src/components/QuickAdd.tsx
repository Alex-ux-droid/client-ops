// Швидке додавання (велика «+» внизу справа): тап — одразу пишеться голос; «Готово» → сервер ділить фразу на окремі задачі
// з датою/часом/проєктом → список на перевірку → «Додати». Затиснути «+» — те саме, але текстом.
// Без мікрофона в збірці (стара версія) — поле з клавіатурою, де є iOS-диктовка.
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Appear, Breathe, Pulse } from '@/components/motion';
import { haptic } from '@/lib/haptics';
import { api, upload } from '@/lib/api';
import { addTaskSheet, tasksChanged, useAddTaskSheet } from '@/lib/events';
import { canRecord, cancelRec, startRec, stopRec } from '@/lib/recorder';
import { kyivDay, nextMonday } from '@/lib/taskOps';
import { HIT, R, SP, TYPE, useTheme } from '@/lib/theme';

type Draft = { title: string; due_date: string | null; due_time: string | null; client_id: number | null; priority: 'high' | 'normal'; off?: boolean };
type Parsed = { text: string; tasks: Draft[] };
type Proj = { id: number; name: string; status: string };
type Mode = 'rec' | 'busy' | 'type' | 'review';

const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
function whenText(d: Draft) {
  if (!d.due_date) return 'Без дати';
  const day = d.due_date === kyivDay(0) ? 'Сьогодні' : d.due_date === kyivDay(1) ? 'Завтра' : `${+d.due_date.slice(8)} ${MON[+d.due_date.slice(5, 7) - 1]}`;
  return d.due_time ? `${day}, ${d.due_time}` : day;
}

/** Велика кнопка «+» над панеллю вкладок, під великим пальцем. */
export function QuickFab() {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <Pressable accessibilityLabel="Швидко додати задачу" accessibilityRole="button" hitSlop={8}
      onPress={() => { haptic.snap(); addTaskSheet.open(null); }}
      onLongPress={() => { haptic.snap(); addTaskSheet.open(null, true); }}
      style={({ pressed }) => [s.fab, { bottom: ins.bottom + 60, backgroundColor: t.ink, transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
      <SymbolView name="plus" size={24} weight="semibold" tintColor={t.onInk} />
    </Pressable>
  );
}

export default function QuickAdd() {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const { open, clientId, text: typeFirst, at } = useAddTaskSheet();
  const [mode, setMode] = useState<Mode>('type');
  const [text, setText] = useState('');
  const [heard, setHeard] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [projects, setProjects] = useState<Proj[]>([]);
  const [sec, setSec] = useState(0);
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimer = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  const record = async () => {
    try {
      if (!(await startRec())) { setMode('type'); return; }
      setMode('rec'); setSec(0); stopTimer();
      timer.current = setInterval(() => setSec((x) => x + 1), 1000);
    } catch (e) { setMode('type'); Alert.alert('Мікрофон', e instanceof Error ? e.message : 'Не вийшло'); }
  };

  useEffect(() => {
    if (!open) { stopTimer(); cancelRec(); return; }
    setText(''); setHeard(''); setDrafts([]); setSaving(false);
    api<{ clients: Proj[] }>('/api/mobile/clients').then((r) => setProjects(r.clients.filter((c) => c.status === 'active' || c.status === 'lead'))).catch(() => {});
    if (canRecord && !typeFirst) record(); else setMode('type');
  }, [open]);

  const close = () => { stopTimer(); cancelRec(); addTaskSheet.close(); };

  // Новий розбір додається до вже зібраного списку («ще голосом» — дописати).
  const take = (r: Parsed) => {
    // З Календаря (тап по годині): задача без дати стає на цей день і час.
    const got = r.tasks.map((d) => ({ ...d, client_id: d.client_id ?? clientId ?? null, ...(at && !d.due_date ? { due_date: at.date, due_time: d.due_time ?? at.time } : {}) }));
    setHeard((h) => [h, r.text].filter(Boolean).join(' · '));
    setDrafts((ds) => [...ds, ...got]);
    setText('');
    setMode('review');
    if (got.length) haptic.success();
  };
  const fail = (e: unknown, back: Mode) => { setMode(back); Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); };

  const finishRec = async () => {
    stopTimer(); setMode('busy');
    try {
      const uri = await stopRec();
      if (!uri) return setMode(drafts.length ? 'review' : 'type');
      take(await upload<Parsed>('/api/mobile/quick', 'audio', { uri, name: 'voice.m4a', type: 'audio/m4a' }));
    } catch (e) { fail(e, drafts.length ? 'review' : 'type'); }
  };
  const parseText = async () => {
    if (!text.trim()) return;
    const back = mode;
    setMode('busy');
    try { take(await api<Parsed>('/api/mobile/quick', { method: 'POST', body: { text: text.trim() } })); }
    catch (e) { fail(e, back); }
  };

  const chosen = drafts.filter((d) => !d.off && d.title.trim());
  const save = async () => {
    if (!chosen.length || saving) return;
    setSaving(true);
    try {
      await api('/api/mobile/quick', { method: 'POST', body: { tasks: chosen } });
      haptic.success();
      tasksChanged();
      addTaskSheet.close();
    } catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
    finally { setSaving(false); }
  };

  const set = (i: number, p: Partial<Draft>) => setDrafts((ds) => ds.map((d, j) => (j === i ? { ...d, ...p } : d)));
  const pickWhen = (i: number) => {
    const o = [{ l: 'Сьогодні', d: kyivDay(0) }, { l: 'Завтра', d: kyivDay(1) }, { l: 'Понеділок', d: nextMonday() }, { l: 'Через тиждень', d: kyivDay(7) }, { l: 'Без дати', d: null }];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Коли', options: [...o.map((x) => x.l), 'Скасувати'], cancelButtonIndex: o.length },
      (k) => { if (k < o.length) set(i, { due_date: o[k].d, due_time: o[k].d ? drafts[i].due_time : null }); });
  };
  const pickProj = (i: number) => {
    const o = [{ id: null as number | null, name: 'Особисте / без проєкту' }, ...projects];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Проєкт', options: [...o.map((x) => x.name), 'Скасувати'], cancelButtonIndex: o.length },
      (k) => { if (k < o.length) set(i, { client_id: o[k].id }); });
  };
  const projName = (id: number | null) => (id ? projects.find((p) => p.id === id)?.name ?? 'Проєкт' : 'Без проєкту');

  const mm = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)' }]} onPress={mode === 'busy' || saving ? undefined : close} />
        <View style={{ flex: 1 }} pointerEvents="box-none" />
        <View style={[s.sheet, { backgroundColor: t.bg, paddingBottom: ins.bottom + SP.l }]}>
          <View style={[s.grab, { backgroundColor: t.line }]} />

          {mode === 'rec' ? (
            <View style={{ alignItems: 'center', gap: SP.l, paddingVertical: SP.l }}>
              <Text style={[TYPE.headline, { color: t.text }]}>Говори, що треба зробити</Text>
              <Text style={[TYPE.sub, { color: t.text2, textAlign: 'center' }]}>Можна кілька справ підряд, з днем і часом</Text>
              <View style={{ width: 96, height: 96 }}>
                <Pulse active size={96} color={t.ink} />
                <Breathe active>
                  <Pressable accessibilityLabel="Готово" onPress={finishRec} style={({ pressed }) => [s.mic, { backgroundColor: t.ink, opacity: pressed ? 0.8 : 1 }]}>
                    <SymbolView name="stop.fill" size={30} tintColor={t.onInk} />
                  </Pressable>
                </Breathe>
              </View>
              <Text style={[TYPE.title, { color: t.text, fontVariant: ['tabular-nums'] }]}>{mm}</Text>
              <View style={{ flexDirection: 'row', gap: SP.xl }}>
                <Pressable hitSlop={12} onPress={() => { stopTimer(); cancelRec(); setMode(drafts.length ? 'review' : 'type'); }}><Text style={[TYPE.body, { color: t.dim }]}>{drafts.length ? 'Назад' : 'Написати текстом'}</Text></Pressable>
                <Pressable hitSlop={12} onPress={finishRec}><Text style={[TYPE.body, { color: t.text, fontWeight: '600' }]}>Готово</Text></Pressable>
              </View>
            </View>
          ) : mode === 'busy' ? (
            <View style={{ alignItems: 'center', gap: SP.m, paddingVertical: SP.xxl }}>
              <ActivityIndicator size="large" color={t.text} />
              <Text style={[TYPE.sub, { color: t.text2 }]}>Розбираю на задачі…</Text>
            </View>
          ) : (
            <View style={{ gap: SP.m }}>
              <View style={s.head}>
                <Pressable hitSlop={12} onPress={close}><Text style={[TYPE.body, { color: t.dim }]}>Скасувати</Text></Pressable>
                <Text style={[TYPE.headline, { color: t.text }]}>{mode === 'review' ? `Задачі${drafts.length ? ` · ${chosen.length}` : ''}` : 'Нова задача'}</Text>
                <View style={{ width: 70 }} />
              </View>

              {mode === 'review' ? (
                <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: SP.s }} keyboardShouldPersistTaps="handled">
                  {heard ? <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={3}>«{heard}»</Text> : null}
                  {drafts.length ? drafts.map((d, i) => (
                    <Appear key={i} index={i}><View style={[s.item, { backgroundColor: t.fill, opacity: d.off ? 0.45 : 1 }]}>
                      <Pressable hitSlop={10} onPress={() => { haptic.select(); set(i, { off: !d.off }); }} accessibilityLabel={d.off ? 'Додати' : 'Не додавати'}>
                        <SymbolView name={d.off ? 'circle' : 'checkmark.circle.fill'} size={24} tintColor={d.off ? t.dim : t.ink} />
                      </Pressable>
                      <View style={{ flex: 1, gap: SP.xs }}>
                        <TextInput value={d.title} onChangeText={(v) => set(i, { title: v })} multiline scrollEnabled={false} selectionColor={t.text}
                          style={[TYPE.body, { color: t.text, padding: 0, fontWeight: d.priority === 'high' ? '600' : '400' }]} />
                        <View style={{ flexDirection: 'row', gap: SP.s, flexWrap: 'wrap' }}>
                          <Pressable onPress={() => pickWhen(i)} style={[s.meta, { backgroundColor: t.raised }]}>
                            <SymbolView name="calendar" size={12} tintColor={t.text2} /><Text style={[TYPE.foot, { color: t.text2 }]}>{whenText(d)}</Text>
                          </Pressable>
                          <Pressable onPress={() => pickProj(i)} style={[s.meta, { backgroundColor: t.raised }]}>
                            <SymbolView name="folder" size={12} tintColor={t.text2} /><Text style={[TYPE.foot, { color: t.text2 }]} numberOfLines={1}>{projName(d.client_id)}</Text>
                          </Pressable>
                          {d.priority === 'high' ? <Pressable onPress={() => set(i, { priority: 'normal' })} style={[s.meta, { backgroundColor: t.raised }]}><Text style={[TYPE.foot, { color: t.bad }]}>⚑ Важливо</Text></Pressable> : null}
                        </View>
                      </View>
                    </View></Appear>
                  )) : <Text style={[TYPE.body, { color: t.text2, paddingVertical: SP.l, textAlign: 'center' }]}>Не почув задач. Спробуй ще раз.</Text>}
                </ScrollView>
              ) : (
                <>
                  <TextInput autoFocus value={text} onChangeText={setText} multiline placeholder={'Що треба зробити? Можна кілька: «завтра о 10 подзвонити Олегу, скинути звіт Амонте»'}
                    placeholderTextColor={t.dim} selectionColor={t.text} style={[TYPE.body, s.input, { color: t.text, backgroundColor: t.fill }]} />
                  {!canRecord ? <Text style={[TYPE.foot, { color: t.dim }]}>Голосом: натисни 🎙 на клавіатурі й диктуй.</Text> : null}
                </>
              )}

              <View style={{ flexDirection: 'row', gap: SP.s }}>
                {canRecord ? (
                  <Pressable accessibilityLabel={mode === 'review' ? 'Ще голосом' : 'Голосом'} onPress={record} style={({ pressed }) => [s.side, { backgroundColor: t.fill, opacity: pressed ? 0.7 : 1 }]}>
                    <SymbolView name="mic.fill" size={20} tintColor={t.text} />
                  </Pressable>
                ) : null}
                {mode === 'review' && !text ? (
                  <Pressable disabled={!chosen.length || saving} onPress={save} style={({ pressed }) => [s.main, { backgroundColor: t.ink, opacity: !chosen.length ? 0.35 : pressed ? 0.8 : 1 }]}>
                    {saving ? <ActivityIndicator color={t.onInk} /> : <Text style={[TYPE.headline, { color: t.onInk }]}>{chosen.length > 1 ? `Додати ${chosen.length}` : 'Додати'}</Text>}
                  </Pressable>
                ) : (
                  <Pressable disabled={!text.trim()} onPress={parseText} style={({ pressed }) => [s.main, { backgroundColor: t.ink, opacity: !text.trim() ? 0.35 : pressed ? 0.8 : 1 }]}>
                    <Text style={[TYPE.headline, { color: t.onInk }]}>Далі</Text>
                  </Pressable>
                )}
              </View>
              {mode === 'review' && !canRecord ? (
                <Pressable hitSlop={8} onPress={() => setMode('type')}><Text style={[TYPE.sub, { color: t.text2, textAlign: 'center' }]}>+ Дописати ще</Text></Pressable>
              ) : null}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  fab: { position: 'absolute', right: SP.l, width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: SP.l, paddingTop: SP.s },
  grab: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: SP.s },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: HIT },
  mic: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 110, maxHeight: 220, borderRadius: R.card, padding: SP.m, textAlignVertical: 'top' },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: SP.m, padding: SP.m, borderRadius: R.card },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: SP.s, paddingVertical: 4, borderRadius: R.item, maxWidth: 200 },
  side: { width: 52, minHeight: 52, borderRadius: R.card, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, minHeight: 52, borderRadius: R.card, alignItems: 'center', justifyContent: 'center' },
});
