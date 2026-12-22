// Швидке додавання (велика «+» внизу справа): тап — одразу пишеться голос; «Готово» → сервер ділить фразу на окремі задачі
// з датою/часом/проєктом → список на перевірку → «Додати». Затиснути «+» — те саме, але текстом.
// Без мікрофона в збірці (стара версія) — поле з клавіатурою, де є iOS-диктовка.
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Appear, Breathe, Pulse } from '@/components/motion';
import { SheetOverlay } from '@/components/SheetOverlay';
import { haptic } from '@/lib/haptics';
import { api, upload } from '@/lib/api';
import { addTaskSheet, getFabDay, tasksChanged, useAddTaskSheet } from '@/lib/events';
import { useAnyOverlay } from '@/lib/overlays';
import { canRecord, cancelRec, startRec, stopRec } from '@/lib/recorder';
import { kyivDay } from '@/lib/taskOps';
import { HIT, PAGE, R, SP, TYPE, useTheme } from '@/lib/theme';
import { WhenPanel, dayText } from '@/components/WhenPanel';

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
  const covered = useAnyOverlay(); // поки відкрита шторка — «+» не видно
  if (covered) return null;
  return (
    <Pressable accessibilityLabel="Швидко додати задачу" accessibilityRole="button" hitSlop={8}
      onPress={() => { haptic.snap(); const d = getFabDay(); addTaskSheet.open(null, false, d ? { date: d, time: null } : undefined); }}
      onLongPress={() => { haptic.snap(); const d = getFabDay(); addTaskSheet.open(null, true, d ? { date: d, time: null } : undefined); }}
      style={({ pressed }) => [s.fab, { bottom: ins.bottom + 60, transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
      <SymbolView name="plus" size={24} weight="semibold" tintColor={t.onInk} />
    </Pressable>
  );
}

export default function QuickAdd() {
  const t = useTheme();
  const { height: H } = useWindowDimensions();
  const { open, clientId, text: typeFirst, at } = useAddTaskSheet();
  const [mode, setMode] = useState<Mode>('type');
  const [text, setText] = useState('');
  const [heard, setHeard] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [projects, setProjects] = useState<Proj[]>([]);
  const [sec, setSec] = useState(0);
  const [saving, setSaving] = useState(false);
  // Текстом (як у TickTick): дата, час, проєкт і «важливо» — кнопками під полем, без зайвих вікон.
  const [when, setWhen] = useState<{ date: string | null; time: string | null }>({ date: null, time: null });
  const [touched, setTouched] = useState(false); // дату/час вибрали кнопками — не розбираємо текст
  const [proj, setProj] = useState<number | null>(null);
  const [high, setHigh] = useState(false);
  const [panel, setPanel] = useState(false); // відкритий вибір дати/часу під полем
  const [editI, setEditI] = useState<number | null>(null); // у списку на перевірку — у якої задачі відкритий вибір дати/часу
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
    setWhen({ date: at?.date ?? kyivDay(0), time: at?.time ?? null }); setTouched(!!at?.time); setProj(clientId ?? null); setHigh(false); setPanel(false); setEditI(null);
    api<{ clients: Proj[] }>('/api/mobile/clients').then((r) => setProjects(r.clients.filter((c) => c.status === 'active' || c.status === 'lead'))).catch(() => {});
    if (canRecord && !typeFirst) record(); else setMode('type');
  }, [open]);

  const close = () => { stopTimer(); cancelRec(); addTaskSheet.close(); };

  // Новий розбір додається до вже зібраного списку («ще голосом» — дописати).
  const take = (r: Parsed) => {
    // З Календаря (тап по годині): задача без дати стає на цей день і час.
    // Без дати в розборі — дата з кнопки (за замовчуванням сьогодні або день з Календаря); проєкт і «важливо» — з кнопок.
    const got = r.tasks.map((d) => ({ ...d, client_id: d.client_id ?? proj ?? clientId ?? null, priority: high ? 'high' as const : d.priority,
      ...(!d.due_date && when.date ? { due_date: when.date, due_time: d.due_time ?? when.time } : {}) }));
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
    // Дату/час вибрано кнопками — одна задача одразу, без розбору (миттєво, як у TickTick).
    if (touched && back === 'type') {
      setSaving(true);
      try {
        await api('/api/mobile/tasks', { method: 'POST', body: { title: text.trim(), due_date: when.date, due_time: when.time, client_id: proj, priority: high ? 'high' : 'normal' } });
        haptic.success(); tasksChanged(); addTaskSheet.close();
      } catch (e) { Alert.alert('Не вийшло', e instanceof Error ? e.message : 'Немає звʼязку'); }
      finally { setSaving(false); }
      return;
    }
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
  const pickProj = (i: number) => {
    const o = [{ id: null as number | null, name: 'Особисте / без проєкту' }, ...projects];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Проєкт', options: [...o.map((x) => x.name), 'Скасувати'], cancelButtonIndex: o.length },
      (k) => { if (k < o.length) set(i, { client_id: o[k].id }); });
  };
  const pickTypedProj = () => {
    const o = [{ id: null as number | null, name: 'Без проєкту' }, ...projects];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Проєкт', options: [...o.map((x) => x.name), 'Скасувати'], cancelButtonIndex: o.length },
      (k) => { if (k < o.length) { haptic.select(); setProj(o[k].id); } });
  };
  const projName = (id: number | null) => (id ? projects.find((p) => p.id === id)?.name ?? 'Проєкт' : 'Без проєкту');

  const mm = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <SheetOverlay visible={open} onClose={close} dirty={mode === 'busy' || saving || !!text.trim() || drafts.length > 0}>
        <View style={s.sheet}>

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
            <View style={{ gap: SP.m, flexShrink: 1 }}>
              <View style={s.head}>
                <Pressable hitSlop={12} onPress={close}><Text style={[TYPE.body, { color: t.dim }]}>Скасувати</Text></Pressable>
                <Text style={[TYPE.headline, { color: t.text }]}>{mode === 'review' ? `Задачі${drafts.length ? ` · ${chosen.length}` : ''}` : 'Нова задача'}</Text>
                <View style={{ width: 70 }} />
              </View>

              {mode === 'review' ? (
                <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: SP.s }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets={false}>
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
                          <Pressable onPress={() => { haptic.select(); setEditI(editI === i ? null : i); }} style={[s.meta, { backgroundColor: editI === i ? t.ink : t.raised }]}>
                            <SymbolView name="calendar" size={12} tintColor={editI === i ? t.onInk : t.text2} /><Text style={[TYPE.foot, { color: editI === i ? t.onInk : t.text2 }]}>{whenText(d)}</Text>
                          </Pressable>
                          <Pressable onPress={() => pickProj(i)} style={[s.meta, { backgroundColor: t.raised }]}>
                            <SymbolView name="folder" size={12} tintColor={t.text2} /><Text style={[TYPE.foot, { color: t.text2 }]} numberOfLines={1}>{projName(d.client_id)}</Text>
                          </Pressable>
                          <Pressable onPress={() => set(i, { priority: d.priority === 'high' ? 'normal' : 'high' })} style={[s.meta, { backgroundColor: t.raised }]}>
                            <Text style={[TYPE.foot, { color: d.priority === 'high' ? t.bad : t.text2 }]}>{d.priority === 'high' ? '⚑ Важливо' : '⚑'}</Text>
                          </Pressable>
                        </View>
                        {editI === i ? <WhenPanel date={d.due_date} time={d.due_time} onChange={(date, time) => set(i, { due_date: date, due_time: time })} /> : null}
                      </View>
                    </View></Appear>
                  )) : <Text style={[TYPE.body, { color: t.text2, paddingVertical: SP.l, textAlign: 'center' }]}>Не почув задач. Спробуй ще раз.</Text>}
                </ScrollView>
              ) : (
                <>
                  <TextInput autoFocus value={text} onChangeText={setText} multiline placeholder={'Що треба зробити? Можна кілька: «завтра о 10 подзвонити Олегу, скинути звіт Амонте»'}
                    placeholderTextColor={t.dim} selectionColor={t.text} style={[TYPE.body, s.input, { color: t.text, backgroundColor: t.fill, maxHeight: Math.round(H * (panel ? 0.16 : 0.26)) }]} />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: SP.s }} style={{ flexGrow: 0 }}>
                    <Chip icon="calendar" text={dayText(when.date)} on={panel} onPress={() => setPanel((v) => !v)} />
                    <Chip icon="clock" text={when.time ?? 'Час'} on={panel} dim={!when.time} onPress={() => setPanel((v) => !v)} />
                    <Chip icon="folder" text={proj ? projName(proj) : 'Проєкт'} dim={!proj} onPress={pickTypedProj} />
                    <Chip icon="flag" text={high ? 'Важливо' : ''} color={high ? t.bad : undefined} dim={!high} onPress={() => setHigh((v) => !v)} />
                  </ScrollView>
                  {panel ? <WhenPanel date={when.date} time={when.time} onChange={(date, time) => { setWhen({ date, time }); setTouched(true); }} /> : null}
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
                    {saving ? <ActivityIndicator color={t.onInk} /> : <Text style={[TYPE.headline, { color: t.onInk }]}>{touched && mode === 'type' ? 'Додати' : 'Далі'}</Text>}
                  </Pressable>
                )}
              </View>
              {mode === 'review' && !canRecord ? (
                <Pressable hitSlop={8} onPress={() => setMode('type')}><Text style={[TYPE.sub, { color: t.text2, textAlign: 'center' }]}>+ Дописати ще</Text></Pressable>
              ) : null}
            </View>
          )}
        </View>
    </SheetOverlay>
  );
}

/** Кнопка-пігулка під полем: іконка + коротко (дата, час, проєкт, важливо). */
function Chip({ icon, text, on, dim, color, onPress }: { icon: 'calendar' | 'clock' | 'folder' | 'flag'; text: string; on?: boolean; dim?: boolean; color?: string; onPress: () => void }) {
  const t = useTheme();
  const fg = on ? t.onInk : color ?? (dim ? t.text2 : t.text);
  return (
    <Pressable onPress={() => { haptic.select(); onPress(); }} accessibilityRole="button" accessibilityLabel={text || 'Важливо'}
      style={({ pressed }) => [s.chip, { backgroundColor: on ? t.ink : t.fill }, pressed && { opacity: 0.6 }]}>
      <SymbolView name={icon} size={15} tintColor={fg} />
      {text ? <Text style={[TYPE.sub, { color: fg, fontWeight: '600', maxWidth: 140 }]} numberOfLines={1}>{text}</Text> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: SP.m, minHeight: 40, borderRadius: R.item },
  fab: { position: 'absolute', right: SP.l, width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: PAGE.ink,
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  sheet: { paddingHorizontal: SP.l, paddingTop: SP.xs, paddingBottom: SP.s, flexShrink: 1 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: HIT },
  mic: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 110, borderRadius: R.card, padding: SP.m, textAlignVertical: 'top' },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: SP.m, padding: SP.m, borderRadius: R.card },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: SP.s, paddingVertical: 4, borderRadius: R.item, maxWidth: 200 },
  side: { width: 52, minHeight: 52, borderRadius: R.card, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, minHeight: 52, borderRadius: R.card, alignItems: 'center', justifyContent: 'center' },
});
