// Своє поле «введи назву» замість системного Alert.prompt (UI-RULES 1.9: «чуже айфонівське» вікно в потоці дії).
// Виклик з будь-якого місця: const name = await askText({ title: 'Новий проєкт' }); null — скасували.
import { useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SheetOverlay } from '@/components/SheetOverlay';
import { HIT, R, SP, TYPE, useTheme } from '@/lib/theme';

type Ask = { title: string; sub?: string; value?: string; placeholder?: string; ok?: string };
let cur: (Ask & { resolve: (v: string | null) => void }) | null = null;
let open = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function askText(a: Ask): Promise<string | null> {
  cur?.resolve(null);
  return new Promise((resolve) => { cur = { ...a, resolve }; open = true; emit(); });
}
function finish(v: string | null) {
  const c = cur;
  open = false; emit();
  c?.resolve(v);
}

export function AskTextHost() {
  const t = useTheme();
  const isOpen = useSyncExternalStore(subscribe, () => open);
  const ask = useSyncExternalStore(subscribe, () => cur);
  const [text, setText] = useState('');
  const [prev, setPrev] = useState<typeof ask>(null);
  if (prev !== ask) { setPrev(ask); setText(ask?.value ?? ''); }
  const ok = () => { const v = text.trim(); if (v) finish(v); };
  return (
    <SheetOverlay visible={isOpen} onClose={() => finish(null)} dirty={!!text.trim() && text.trim() !== (ask?.value ?? '')} head={
      <View style={s.head}>
        <Pressable hitSlop={12} onPress={() => finish(null)}><Text style={[TYPE.body, { color: t.dim }]}>Скасувати</Text></Pressable>
        <Text style={[TYPE.headline, { color: t.text, flexShrink: 1 }]} numberOfLines={1}>{ask?.title ?? ''}</Text>
        <Pressable hitSlop={12} disabled={!text.trim()} onPress={ok}>
          <Text style={[TYPE.headline, { color: text.trim() ? t.accent : t.dim }]}>{ask?.ok ?? 'Зберегти'}</Text>
        </Pressable>
      </View>}>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={false}>
        {ask?.sub ? <Text style={[TYPE.foot, { color: t.dim }]} numberOfLines={2}>{ask.sub}</Text> : null}
        <TextInput autoFocus value={text} onChangeText={setText} placeholder={ask?.placeholder ?? 'Назва'} placeholderTextColor={t.dim}
          returnKeyType="done" submitBehavior="submit" onSubmitEditing={ok} selectionColor={t.text}
          style={[TYPE.body, s.input, { color: t.text, backgroundColor: t.fill }]} />
      </ScrollView>
    </SheetOverlay>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SP.m, minHeight: HIT, paddingHorizontal: SP.l },
  body: { paddingHorizontal: SP.l, paddingTop: SP.s, paddingBottom: SP.l, gap: SP.s },
  input: { borderRadius: R.card, paddingHorizontal: SP.m, paddingVertical: SP.m },
});
