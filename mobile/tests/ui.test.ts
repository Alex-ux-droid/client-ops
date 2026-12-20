// Кнопки-вибори (UI-RULES 1.3).
import ts from 'typescript';
import { at, runChecks, tagName, visit, type Check, type F } from './scan.ts';

const each = (fs: F[], fn: (f: F, n: ts.Node, out: string[]) => void) => { const out: string[] = []; for (const f of fs) visit(f.sf, (n) => fn(f, n, out)); return out; };

/** Імена стилів StyleSheet.create у файлі, де є flexWrap: 'wrap'. */
function wrapStyles(f: F) {
  const out = new Set<string>();
  visit(f.sf, (n) => { if (ts.isPropertyAssignment(n) && ts.isObjectLiteralExpression(n.initializer) && /flexWrap:\s*'wrap'/.test(n.initializer.getText())) out.add(n.name.getText()); });
  return out;
}

const CHECKS: Check[] = [
  { name: 'Chip не в рядку з переносом — лише в горизонтальній стрічці', bad: `const s = StyleSheet.create({ w: { flexDirection: 'row', flexWrap: 'wrap' } }); const a = <View style={s.w}><Chip text="a" /></View>; const b = <View style={{ flexWrap: 'wrap' }}><Chip text="b" /></View>;`,
    run: (fs) => each(fs, (f, n, o) => {
      if (!ts.isJsxElement(n)) return;
      const style = n.openingElement.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === 'style');
      const st = style?.getText() ?? '';
      const wraps = /flexWrap:\s*'wrap'/.test(st) || [...wrapStyles(f)].some((k) => new RegExp(`\\bs\\.${k}\\b`).test(st));
      if (!wraps) return;
      const kids = n.children.map((c) => c.getText()).join('\n');
      if (/<Chip\b/.test(kids)) o.push(at(f, n));
    }) },
  { name: 'без adjustsFontSizeToFit (різний кегль у сусідніх кнопках)', bad: `const a = <Text adjustsFontSizeToFit>x</Text>;`,
    run: (fs) => each(fs, (f, n, o) => { if (ts.isJsxAttribute(n) && n.name.getText() === 'adjustsFontSizeToFit') o.push(at(f, n)); }) },
  { name: 'Segmented — не більше 5 варіантів', bad: `const a = <Segmented items={[{k:'a'},{k:'b'},{k:'c'},{k:'d'},{k:'e'},{k:'f'}]} />;`,
    run: (fs) => each(fs, (f, n, o) => {
      if (!(ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) || tagName(n) !== 'Segmented') return;
      const it = n.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === 'items') as ts.JsxAttribute | undefined;
      let e = it?.initializer && ts.isJsxExpression(it.initializer) ? it.initializer.expression : undefined;
      if (e && ts.isIdentifier(e)) { // const PERIODS = [...] у тому ж файлі
        const name = e.text; let found: ts.Expression | undefined;
        visit(f.sf, (x) => { if (ts.isVariableDeclaration(x) && x.name.getText() === name && x.initializer) found = x.initializer; });
        e = found;
      }
      if (e && ts.isArrayLiteralExpression(e) && e.elements.length > 5) o.push(at(f, n));
    }) },
];

runChecks(CHECKS);
