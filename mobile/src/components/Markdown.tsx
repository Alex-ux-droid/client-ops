// Markdown для відповідей Джері без бібліотек: заголовки, списки (• і 1.), **жирне**, *курсив*, `код`, блоки коду,
// таблиці (гортаються вбік), цитати, лінії, посилання. Текст виділяється (копіювати).
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SP, TYPE, useTheme, type Theme } from '@/lib/theme';

type Block =
  | { k: 'p'; text: string } | { k: 'h'; level: number; text: string } | { k: 'li'; ordered: string | null; depth: number; text: string }
  | { k: 'code'; text: string } | { k: 'table'; rows: string[][] } | { k: 'quote'; text: string } | { k: 'hr' };

function parse(src: string): Block[] {
  const lines = src.replace(/\r/g, '').split('\n');
  const out: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      const buf: string[] = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) buf.push(lines[i]);
      out.push({ k: 'code', text: buf.join('\n') });
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) {
        if (/^\s*\|[\s:|-]+\|\s*$/.test(lines[i])) continue; // рядок |---|---|
        rows.push(lines[i].trim().slice(1, -1).split('|').map((c) => c.trim()));
      }
      i--;
      out.push({ k: 'table', rows });
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { out.push({ k: 'h', level: h[1].length, text: h[2] }); continue; }
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) { out.push({ k: 'hr' }); continue; }
    const li = line.match(/^(\s*)([-*•]|\d+[.)])\s+(.*)$/);
    if (li) { out.push({ k: 'li', ordered: /\d/.test(li[2]) ? li[2].replace(')', '.') : null, depth: Math.min(2, Math.floor(li[1].length / 2)), text: li[3] }); continue; }
    const q = line.match(/^>\s?(.*)$/);
    if (q) { out.push({ k: 'quote', text: q[1] }); continue; }
    if (!line.trim()) { out.push({ k: 'p', text: '' }); continue; }
    const last = out[out.length - 1];
    if (last && last.k === 'p' && last.text) last.text += '\n' + line; else out.push({ k: 'p', text: line });
  }
  return out.filter((b, i, a) => !(b.k === 'p' && !b.text && (i === 0 || i === a.length - 1 || (a[i - 1].k === 'p' && !(a[i - 1] as { text: string }).text))));
}

function Inline({ text, t, color, base }: { text: string; t: Theme; color: string; base?: object }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|\*[^*\s][^*\n]*\*)/g);
  return (
    <Text selectable style={[TYPE.body, { color, lineHeight: 24 }, base]}>
      {parts.map((p, j) => {
        if (!p) return null;
        if (p.startsWith('**') && p.endsWith('**')) return <Text key={j} style={{ fontWeight: '700' }}>{p.slice(2, -2)}</Text>;
        if (p.startsWith('`') && p.endsWith('`')) return <Text key={j} style={{ fontFamily: 'Menlo', fontSize: 15, backgroundColor: t.fill }}>{` ${p.slice(1, -1)} `}</Text>;
        const link = p.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (link) return <Text key={j} style={{ color: t.accent, textDecorationLine: 'underline' }} onPress={() => Linking.openURL(link[2]).catch(() => {})}>{link[1]}</Text>;
        if (p.length > 2 && p.startsWith('*') && p.endsWith('*')) return <Text key={j} style={{ fontStyle: 'italic' }}>{p.slice(1, -1)}</Text>;
        return p;
      })}
    </Text>
  );
}

export function Markdown({ text, color }: { text: string; color?: string }) {
  const t = useTheme();
  const c = color ?? t.text;
  return (
    <View style={{ gap: SP.s }}>
      {parse(text).map((b, i) => {
        switch (b.k) {
          case 'h': return <Inline key={i} text={b.text} t={t} color={c} base={{ fontSize: b.level <= 2 ? 20 : 17, fontWeight: '700', lineHeight: b.level <= 2 ? 26 : 23, marginTop: i ? SP.xs : 0 }} />;
          case 'li': return (
            <View key={i} style={{ flexDirection: 'row', gap: SP.s, paddingLeft: b.depth * 16, marginTop: -4 }}>
              <Text style={[TYPE.body, { color: b.ordered ? t.dim : c, lineHeight: 24, minWidth: b.ordered ? 22 : 10, fontVariant: ['tabular-nums'] }]}>{b.ordered ?? '•'}</Text>
              <View style={{ flex: 1 }}><Inline text={b.text} t={t} color={c} /></View>
            </View>
          );
          case 'code': return (
            <ScrollView key={i} horizontal style={[s.code, { backgroundColor: t.fill }]} contentContainerStyle={{ padding: SP.m }}>
              <Text selectable style={{ fontFamily: 'Menlo', fontSize: 13, color: c, lineHeight: 19 }}>{b.text}</Text>
            </ScrollView>
          );
          case 'table': return (
            <ScrollView key={i} horizontal showsHorizontalScrollIndicator={false} style={[s.table, { borderColor: t.line }]}>
              <View>
                {b.rows.map((r, ri) => (
                  <View key={ri} style={[{ flexDirection: 'row' }, ri > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }, ri === 0 && { backgroundColor: t.fill }]}>
                    {r.map((cell, ci) => (
                      <View key={ci} style={[s.cell, ci > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: t.line }]}>
                        <Inline text={cell} t={t} color={c} base={{ fontSize: 15, lineHeight: 20, fontWeight: ri === 0 ? '600' : '400' }} />
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>
          );
          case 'quote': return <View key={i} style={{ borderLeftWidth: 3, borderLeftColor: t.line, paddingLeft: SP.m }}><Inline text={b.text} t={t} color={t.text2} /></View>;
          case 'hr': return <View key={i} style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.line, marginVertical: SP.xs }} />;
          default: return b.text ? <Inline key={i} text={b.text} t={t} color={c} /> : null;
        }
      })}
    </View>
  );
}

const s = StyleSheet.create({
  code: { borderRadius: 8 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, flexGrow: 0 },
  cell: { width: 150, paddingHorizontal: SP.s + 2, paddingVertical: SP.s },
});
