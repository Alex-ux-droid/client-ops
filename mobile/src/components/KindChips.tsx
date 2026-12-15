// Фільтр за категорією: Усе · Клієнти · Партнери · Свої (· Особисте). Порожні категорії ховаються.
import * as Haptics from 'expo-haptics';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { KINDS, type Kind } from '@/lib/kinds';
import { useTheme } from '@/lib/theme';

export function KindChips({ value, onChange, counts, total }: { value: Kind | 'all'; onChange: (k: Kind | 'all') => void; counts: Partial<Record<Kind, number>>; total: number }) {
  const t = useTheme();
  const items = [{ k: 'all' as const, many: 'Усе', color: '', n: total }, ...KINDS.filter((x) => counts[x.k] || value === x.k).map((x) => ({ ...x, n: counts[x.k] ?? 0 }))];
  if (items.length <= 2 && value === 'all') return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12, marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
      {items.map((x) => {
        const on = value === x.k;
        return (
          <Pressable key={x.k} onPress={() => { Haptics.selectionAsync(); onChange(x.k); }} style={[s.chip, { backgroundColor: on ? t.ink : t.chip }]}>
            {x.color ? <View style={[s.dot, { backgroundColor: x.color }]} /> : null}
            <Text style={{ color: on ? t.onInk : t.text, fontSize: 14, fontWeight: on ? '600' : '400' }}>{x.many}</Text>
            <Text style={{ color: on ? t.onInk : t.dim, fontSize: 13 }}>{x.n}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
