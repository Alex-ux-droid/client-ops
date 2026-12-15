// Джері — той самий помічник, що у вебі (/api/chat): загальний чат або чат клієнта. Пиши або диктуй мікрофоном клавіатури.
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { useTheme, type Theme } from '@/lib/theme';

type Action = { kind: string; text: string; href?: string };
type Msg = { id: number | string; role: 'user' | 'assistant'; content: string; actions: Action[] };
type Client = { id: number; name: string; status: string };

// Мінімальний markdown: заголовки, списки, **жирне**.
function Rich({ text, color, t }: { text: string; color: string; t: Theme }) {
  return (
    <View style={{ gap: 4 }}>
      {text.split('\n').map((line, i) => {
        const h = /^#{1,4}\s+/.test(line), li = /^\s*([-*•]|\d+\.)\s+/.test(line);
        const body = line.replace(/^#{1,4}\s+/, '').replace(/^\s*[-*•]\s+/, '• ');
        if (!body.trim()) return <View key={i} style={{ height: 4 }} />;
        return (
          <Text key={i} selectable style={{ color, fontSize: 16, lineHeight: 22, fontWeight: h ? '700' : '400', paddingLeft: li ? 6 : 0 }}>
            {body.split(/(\*\*[^*]+\*\*)/g).map((p, j) => p.startsWith('**') && p.endsWith('**') ? <Text key={j} style={{ fontWeight: '700' }}>{p.slice(2, -2)}</Text> : p.replace(/`/g, ''))}
          </Text>
        );
      })}
    </View>
  );
}

export default function Jerry() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ client?: string; task?: string; title?: string }>();
  const [clientId, setClientId] = useState<number | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [text, setText] = useState('');
  const [taskId, setTaskId] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [kb, setKb] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => { api<{ clients: Client[] }>('/api/mobile/clients').then((r) => setClients(r.clients)).catch(() => {}); }, []);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardWillShow', () => setKb(true)), b = Keyboard.addListener('keyboardWillHide', () => setKb(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  // Прийшли з картки клієнта чи задачі — перемикаємо контекст.
  useEffect(() => {
    if (p.client !== undefined) setClientId(Number(p.client) > 0 ? Number(p.client) : null);
    if (p.task) { setTaskId(Number(p.task)); setText(`По задачі «${p.title ?? ''}»: `); }
  }, [p.client, p.task, p.title]);
  useEffect(() => {
    setMsgs(null);
    api<{ messages: Msg[] }>(`/api/chat${clientId ? `?clientId=${clientId}` : ''}`).then((r) => setMsgs(r.messages)).catch((e) => { setMsgs([]); Alert.alert('Не вийшло', String(e.message)); });
  }, [clientId]);
  useEffect(() => { setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50); }, [msgs, sending, kb]);

  const client = clients.find((c) => c.id === clientId);
  const pick = () => {
    const list = clients.filter((c) => c.status === 'active' || c.status === 'lead');
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Про кого говоримо', options: ['Загальний чат', ...list.map((c) => c.name), 'Скасувати'], cancelButtonIndex: list.length + 1 },
      (i) => { if (i === 0) setClientId(null); else if (i <= list.length) setClientId(list[i - 1].id); },
    );
  };

  const send = async () => {
    const message = text.trim();
    if (!message || sending) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setText('');
    setSending(true);
    setMsgs((m) => [...(m ?? []), { id: `u${Date.now()}`, role: 'user', content: message, actions: [] }]);
    try {
      const r = await api<{ reply: string; actions: Action[] }>('/api/chat', { method: 'POST', body: { message, clientId, taskId, page: 'iPhone-додаток: Джері', screen: client ? `Клієнт: ${client.name}` : '' } });
      setMsgs((m) => [...(m ?? []), { id: `a${Date.now()}`, role: 'assistant', content: r.reply, actions: r.actions ?? [] }]);
      setTaskId(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setMsgs((m) => [...(m ?? []), { id: `e${Date.now()}`, role: 'assistant', content: `⚠️ ${e instanceof Error ? e.message : 'Немає звʼязку'}`, actions: [] }]);
    } finally { setSending(false); }
  };

  const clear = () => Alert.alert('Почати чат заново?', 'Історія цього чату зникне з екрана. Памʼять Джері лишиться.', [
    { text: 'Скасувати', style: 'cancel' },
    { text: 'Очистити', style: 'destructive', onPress: () => api('/api/chat', { method: 'POST', body: { clear: true, clientId } }).then(() => setMsgs([])).catch(() => {}) },
  ]);

  const openAction = (a: Action) => {
    const m = a.href?.match(/\/clients\/(\d+)/);
    if (m) router.navigate(`/clients/${m[1]}`);
    else if (a.href?.startsWith('/tasks')) router.navigate('/tasks');
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={[s.top, { paddingTop: insets.top + 8, borderBottomColor: t.line, backgroundColor: t.bg }]}>
        <Text style={[s.h1, { color: t.text }]}>Джері</Text>
        <Pressable onPress={pick} style={[s.ctx, { backgroundColor: t.accentSoft }]}>
          <Text numberOfLines={1} style={{ color: t.accent, fontSize: 15, fontWeight: '600', maxWidth: 180 }}>{client ? client.name : 'Загальний'}</Text>
          <SymbolView name="chevron.down" size={12} tintColor={t.accent} />
        </Pressable>
        <Pressable onPress={clear} hitSlop={10} style={{ marginLeft: 'auto' }}><SymbolView name="square.and.pencil" size={22} tintColor={t.text} /></Pressable>
      </View>
      <ScrollView ref={scroll} contentContainerStyle={s.list} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
        {msgs === null ? <ActivityIndicator style={{ marginTop: 40 }} /> : !msgs.length ? (
          <Text style={{ color: t.dim, fontSize: 16, textAlign: 'center', marginTop: 40, lineHeight: 23 }}>
            {client ? `Пиши про ${client.name}: що сталося, що зробити, що з рекламою.` : 'Пиши або диктуй: «що горить сьогодні», «створи задачу…», «як реклама у ProVector».'}
          </Text>
        ) : msgs.map((m) => (
          <View key={m.id} style={[s.bubble, m.role === 'user' ? [s.me, { backgroundColor: t.accent }] : [s.him, { backgroundColor: t.card }]]}>
            <Rich text={m.content} color={m.role === 'user' ? t.onAccent : t.text} t={t} />
            {m.actions?.length ? (
              <View style={s.acts}>
                {m.actions.map((a, i) => (
                  <Pressable key={i} onPress={() => openAction(a)}><Text style={[s.act, { backgroundColor: t.chip, color: t.dim }]}>{a.text}</Text></Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ))}
        {sending ? <View style={[s.bubble, s.him, { backgroundColor: t.card, borderColor: t.line, flexDirection: 'row', gap: 8 }]}><ActivityIndicator /><Text style={{ color: t.dim }}>Джері думає…</Text></View> : null}
      </ScrollView>
      <View style={[s.inputBar, { borderTopColor: t.line, backgroundColor: t.bg, paddingBottom: kb ? 8 : insets.bottom + 6 }]}>
        <TextInput value={text} onChangeText={setText} placeholder="Напиши Джері…" placeholderTextColor={t.dim} multiline
          style={[s.input, { color: t.text, backgroundColor: t.card, borderColor: t.line }]} selectionColor={t.accent} />
        <Pressable onPress={send} disabled={!text.trim() || sending} style={[s.send, { backgroundColor: t.accent, opacity: text.trim() && !sending ? 1 : 0.35 }]}>
          <SymbolView name="arrow.up" size={18} tintColor={t.onAccent} weight="bold" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  h1: { fontSize: 34, fontWeight: '800', letterSpacing: -0.8 },
  ctx: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  list: { padding: 14, gap: 10, paddingBottom: 20 },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, maxWidth: '88%', borderCurve: 'continuous' },
  me: { alignSelf: 'flex-end' },
  him: { alignSelf: 'flex-start', borderWidth: StyleSheet.hairlineWidth },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  act: { fontSize: 13, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, fontSize: 16, maxHeight: 140, minHeight: 40, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
