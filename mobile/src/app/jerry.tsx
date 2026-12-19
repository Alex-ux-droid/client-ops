// Джері — операційний асистент (той самий, що у вебі, /api/chat). Загальний або проєктний контекст, історія діалогів.
// Відповіді — Markdown на всю ширину (як ChatGPT/Claude), мої повідомлення — бульбашки справа.
// Що Джері зробив (задача, проєкт, дедлайн, проблема…) — окремі компактні картки під відповіддю, тап — відкрити.
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, FlatList, Keyboard, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Row } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { Markdown } from '@/components/Markdown';
import { api } from '@/lib/api';
import { tasksChanged } from '@/lib/events';
import { openTask } from '@/lib/taskSheet';
import { ASPHALT, INK, R, SP, TYPE, useTheme } from '@/lib/theme';

type Action = { kind: string; text: string; href?: string };
type Msg = { id: number | string; role: 'user' | 'assistant'; content: string; actions: Action[]; failed?: string };
type Client = { id: number; name: string; status: string; kind?: string; logo?: string | null };
type Thread = { clientId: number | null; name: string; kind: string; last: string; at: string; count: number; logo: string | null };

// Тип дії → іконка і підпис картки.
const ACT: Record<string, { icon: SFSymbol; label: string; color: string }> = {
  task: { icon: 'checklist', label: 'Задача', color: '#4A5059' },
  done: { icon: 'checkmark.circle.fill', label: 'Зроблено', color: '#30D158' },
  client: { icon: 'square.stack.fill', label: 'Проєкт', color: '#0A84FF' },
  money: { icon: 'creditcard.fill', label: 'Гроші', color: '#30D158' },
  delete: { icon: 'trash.fill', label: 'Видалено', color: '#FF453A' },
  journal: { icon: 'exclamationmark.triangle.fill', label: 'Проблема', color: '#FFB800' },
  memory: { icon: 'brain', label: 'Памʼять', color: '#BF5AF2' },
  work: { icon: 'clock.arrow.circlepath', label: 'Історія', color: '#8E8E93' },
};
const actOf = (a: Action) => {
  if (a.kind === 'task' && /термін|дедлайн|перенес|календар/i.test(a.text)) return { icon: 'calendar' as SFSymbol, label: 'Дедлайн', color: '#C98A00' };
  if (a.kind === 'task' && /^Змінено/i.test(a.text)) return { icon: 'pencil' as SFSymbol, label: 'Оновлено', color: '#4A5059' };
  return ACT[a.kind] ?? { icon: 'sparkles' as SFSymbol, label: 'Дія', color: '#8E8E93' };
};

export default function Jerry() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ client?: string; task?: string; title?: string }>();
  const [clientId, setClientId] = useState<number | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [taskId, setTaskId] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [kb, setKb] = useState(false);
  const [history, setHistory] = useState<Thread[] | null>(null);
  const [picker, setPicker] = useState(false);
  const list = useRef<ComponentRef<typeof FlatList<Msg>>>(null);

  useEffect(() => { api<{ clients: Client[] }>('/api/mobile/clients').then((r) => setClients(r.clients)).catch(() => {}); }, []);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardWillShow', () => setKb(true)), b = Keyboard.addListener('keyboardWillHide', () => setKb(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  useEffect(() => {
    if (p.client !== undefined) setClientId(Number(p.client) > 0 ? Number(p.client) : null);
    if (p.task) { setTaskId(Number(p.task)); setText(`По задачі «${p.title ?? ''}»: `); }
  }, [p.client, p.task, p.title]);
  const load = () => {
    setMsgs(null); setLoadErr(null);
    api<{ messages: Msg[] }>(`/api/chat${clientId ? `?clientId=${clientId}` : ''}`).then((r) => setMsgs(r.messages)).catch((e) => { setMsgs([]); setLoadErr(String(e.message)); });
  };
  useEffect(load, [clientId]);
  useEffect(() => { setTimeout(() => list.current?.scrollToEnd({ animated: true }), 60); }, [msgs?.length, sending, kb]);

  const client = clients.find((c) => c.id === clientId);

  const send = async (again?: string) => {
    const message = (again ?? text).trim();
    if (!message || sending) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!again) setText('');
    setSending(true);
    setMsgs((m) => [...(m ?? []).filter((x) => !(again && x.failed === again)), { id: `u${Date.now()}`, role: 'user', content: message, actions: [] }]);
    try {
      const r = await api<{ reply: string; actions: Action[] }>('/api/chat', { method: 'POST', body: { message, clientId, taskId, page: 'iPhone-додаток: Джері', screen: client ? `Проєкт: ${client.name}` : '' } });
      setMsgs((m) => [...(m ?? []), { id: `a${Date.now()}`, role: 'assistant', content: r.reply, actions: r.actions ?? [] }]);
      setTaskId(null);
      if (r.actions?.length) tasksChanged();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setMsgs((m) => [...(m ?? []), { id: `e${Date.now()}`, role: 'assistant', content: e instanceof Error ? e.message : 'Немає звʼязку', actions: [], failed: message }]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally { setSending(false); }
  };

  const fresh = () => Alert.alert('Новий діалог?', 'Історія цього контексту очиститься з екрана. Памʼять Джері лишиться.', [
    { text: 'Скасувати', style: 'cancel' },
    { text: 'Почати новий', style: 'destructive', onPress: () => api('/api/chat', { method: 'POST', body: { clear: true, clientId } }).then(() => setMsgs([])).catch(() => {}) },
  ]);
  const openHistory = () => { setHistory([]); api<{ threads: Thread[] }>('/api/mobile/chats').then((r) => setHistory(r.threads)).catch(() => setHistory(null)); };

  const openAction = (a: Action) => {
    const task = a.href?.match(/[?&]task=(\d+)/);
    if (task) return openTask(Number(task[1]));
    const m = a.href?.match(/\/clients\/(\d+)/);
    if (m) router.navigate(`/clients/${m[1]}`);
    else if (a.href?.startsWith('/tasks')) router.navigate('/tasks');
  };
  const active = clients.filter((c) => c.status === 'active' || c.status === 'lead');

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg }}>
      {/* Шапка: контекст (загальний / проєкт), історія, новий діалог */}
      <View style={[s.top, { paddingTop: insets.top + SP.xs, borderBottomColor: t.line }]}>
        <Pressable onPress={() => setPicker(true)} style={({ pressed }) => [s.ctx, pressed && { opacity: 0.6 }]} accessibilityLabel="Змінити контекст">
          {client ? <Logo name={client.name} kind={client.kind} logo={client.logo} size={30} /> : <View style={[s.ctxIcon, { backgroundColor: t.accent }]}><SymbolView name="sparkles" size={15} tintColor="#fff" /></View>}
          <View style={{ flexShrink: 1 }}>
            <Text style={[TYPE.headline, { color: t.text }]} numberOfLines={1}>{client ? client.name : 'Джері'}</Text>
            <Text style={[TYPE.cap, { color: t.dim }]}>{client ? 'контекст проєкту' : 'загальний контекст'} ▾</Text>
          </View>
        </Pressable>
        <View style={{ flexDirection: 'row', marginLeft: 'auto' }}>
          <Pressable onPress={openHistory} hitSlop={6} style={s.hb} accessibilityLabel="Історія діалогів"><SymbolView name="clock.arrow.circlepath" size={21} tintColor={t.text} /></Pressable>
          <Pressable onPress={fresh} hitSlop={6} style={s.hb} accessibilityLabel="Новий діалог"><SymbolView name="square.and.pencil" size={21} tintColor={t.text} /></Pressable>
        </View>
      </View>

      <FlatList ref={list} data={msgs ?? []} keyExtractor={(m) => String(m.id)} contentContainerStyle={s.list} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
        ListEmptyComponent={msgs === null ? <ActivityIndicator style={{ marginTop: 40 }} /> : (
          <View style={{ marginTop: 32, gap: SP.m }}>
            {loadErr ? <Text style={[TYPE.sub, { color: t.bad, textAlign: 'center' }]} onPress={load}>Не вийшло завантажити ({loadErr}). Тапни, щоб повторити.</Text> : null}
            <Text style={[TYPE.callout, { color: t.dim, textAlign: 'center' }]}>{client ? `Про ${client.name}: що сталося, що зробити, як справи з рекламою.` : 'Я допомагаю вести роботу: задачі, проєкти, дедлайни, проблеми.'}</Text>
            {(client ? ['Що по проєкту зараз?', 'Які задачі горять?', 'Створи задачу на завтра: '] : ['Що горить сьогодні?', 'Над чим мені працювати першим?', 'Створи задачу: ']).map((x) => (
              <Pressable key={x} onPress={() => (x.endsWith(': ') ? setText(x) : send(x))} style={[s.suggest, { backgroundColor: ASPHALT }]}><Text style={[TYPE.sub, { color: INK.text, fontWeight: '500' }]}>{x}</Text></Pressable>
            ))}
          </View>
        )}
        renderItem={({ item: m }) => m.role === 'user' ? (
          <View style={[s.me, { backgroundColor: t.accent }]}><Text selectable style={[TYPE.body, { color: '#fff', lineHeight: 23 }]}>{m.content}</Text></View>
        ) : m.failed ? (
          <Pressable onPress={() => send(m.failed)} style={[s.err, { backgroundColor: t.badSoft }]}>
            <SymbolView name="exclamationmark.circle.fill" size={16} tintColor={t.bad} />
            <Text style={[TYPE.sub, { color: t.text, flex: 1 }]}>{m.content}</Text>
            <Text style={[TYPE.sub, { color: t.accent, fontWeight: '600' }]}>Повторити</Text>
          </Pressable>
        ) : (
          <View style={s.him}>
            <Markdown text={m.content} />
            {m.actions?.length ? (
              <View style={{ gap: SP.xs + 2, marginTop: SP.m }}>
                {m.actions.map((a, i) => {
                  const k = actOf(a);
                  return (
                    <Pressable key={i} onPress={() => openAction(a)} style={({ pressed }) => [s.act, { backgroundColor: ASPHALT, borderColor: INK.line }, pressed && { opacity: 0.6 }]}>
                      <View style={[s.actIcon, { backgroundColor: k.color }]}><SymbolView name={k.icon} size={13} tintColor="#fff" weight="semibold" /></View>
                      <View style={{ flex: 1 }}>
                        <Text style={[TYPE.cap, { color: INK.dim, fontWeight: '600' }]}>{k.label.toUpperCase()}</Text>
                        <Text style={[TYPE.sub, { color: INK.text }]} numberOfLines={2}>{a.text.replace(/^(Задача|Змінено задачу):\s*/, '')}</Text>
                      </View>
                      {a.href ? <SymbolView name="chevron.right" size={12} tintColor={INK.dim} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        )}
        ListFooterComponent={sending ? (
          <View style={[s.him, { flexDirection: 'row', alignItems: 'center', gap: SP.s }]}><ActivityIndicator /><Text style={[TYPE.sub, { color: t.dim }]}>Джері працює…</Text></View>
        ) : undefined}
      />

      <View style={[s.inputBar, { borderTopColor: t.line, backgroundColor: t.bg, paddingBottom: kb ? SP.s : insets.bottom + 54 }]}>
        <TextInput value={text} onChangeText={setText} placeholder={client ? `Про ${client.name}…` : 'Напиши Джері…'} placeholderTextColor={t.dim} multiline
          style={[TYPE.body, s.input, { color: t.text, backgroundColor: t.field, borderColor: t.line }]} selectionColor={t.accent} />
        <Pressable onPress={() => send()} disabled={!text.trim() || sending} accessibilityLabel="Надіслати" style={[s.send, { backgroundColor: t.accent, opacity: text.trim() && !sending ? 1 : 0.35 }]}>
          <SymbolView name="arrow.up" size={18} tintColor="#fff" weight="bold" />
        </Pressable>
      </View>

      {/* Вибір контексту */}
      <Modal visible={picker} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setPicker(false)}>
        <View style={{ flex: 1, backgroundColor: t.bg }}>
          <SheetBar title="Про що говоримо" onClose={() => setPicker(false)} />
          <ScrollView contentContainerStyle={{ padding: SP.screen }}>
            <Card>
              <Row first icon="sparkles" title="Загальний" sub="уся робота" value={!clientId ? '✓' : undefined} valueColor={INK.ok} onPress={() => { setClientId(null); setPicker(false); }} chevron={false} />
              {active.map((c) => <Row key={c.id} left={<Logo name={c.name} kind={c.kind} logo={c.logo} size={28} />} title={c.name} value={clientId === c.id ? '✓' : undefined} valueColor={INK.ok} chevron={false}
                onPress={() => { setClientId(c.id); setPicker(false); }} />)}
            </Card>
          </ScrollView>
        </View>
      </Modal>

      {/* Історія діалогів */}
      <Modal visible={history !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setHistory(null)}>
        <View style={{ flex: 1, backgroundColor: t.bg }}>
          <SheetBar title="Діалоги" onClose={() => setHistory(null)} />
          <ScrollView contentContainerStyle={{ padding: SP.screen }}>
            {!history?.length ? <ActivityIndicator style={{ marginTop: 30 }} /> : (
              <Card>
                {history.map((h, i) => (
                  <Row key={String(h.clientId)} first={i === 0} numberOfLines={1}
                    left={h.clientId ? <Logo name={h.name} kind={h.kind} logo={h.logo} size={28} /> : <View style={[s.ctxIcon, { backgroundColor: INK.fill, width: 28, height: 28 }]}><SymbolView name="sparkles" size={13} tintColor={INK.text} /></View>}
                    title={h.name} sub={h.last} value={h.at.slice(8, 10) + '.' + h.at.slice(5, 7)}
                    onPress={() => { setClientId(h.clientId); setHistory(null); }} />
                ))}
              </Card>
            )}
          </ScrollView>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function SheetBar({ title, onClose }: { title: string; onClose: () => void }) {
  const t = useTheme();
  return (
    <View style={s.sheetBar}>
      <Text style={[TYPE.headline, { color: t.text }]}>{title}</Text>
      <Pressable onPress={onClose} hitSlop={12} style={{ marginLeft: 'auto', minHeight: 44, justifyContent: 'center' }}><Text style={[TYPE.headline, { color: t.accent }]}>Готово</Text></Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SP.screen, paddingBottom: SP.s, borderBottomWidth: StyleSheet.hairlineWidth },
  ctx: { flexDirection: 'row', alignItems: 'center', gap: SP.s + 2, flexShrink: 1, minHeight: 44 },
  ctxIcon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  hb: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: SP.screen, paddingTop: SP.l, paddingBottom: SP.l, gap: SP.l },
  me: { alignSelf: 'flex-end', maxWidth: '85%', borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 9, borderCurve: 'continuous' },
  him: { alignSelf: 'stretch' },
  err: { flexDirection: 'row', alignItems: 'center', gap: SP.s, padding: SP.m, borderRadius: R.item },
  act: { flexDirection: 'row', alignItems: 'center', gap: SP.m, paddingHorizontal: SP.m, paddingVertical: SP.s + 2, borderRadius: R.item + 2, borderWidth: StyleSheet.hairlineWidth, minHeight: 48 },
  actIcon: { width: 26, height: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  suggest: { alignSelf: 'center', paddingHorizontal: SP.l, paddingVertical: SP.m, borderRadius: R.card, minWidth: 240, alignItems: 'center' },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: SP.s, paddingHorizontal: SP.m, paddingTop: SP.s, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, maxHeight: 160, minHeight: 40, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 9 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  sheetBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SP.screen + 2, paddingTop: SP.s },
});
