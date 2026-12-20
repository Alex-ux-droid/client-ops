// Шторки, статус-бар (UI-RULES 1.1, 1.5, 1.7).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';
import { APP, at, runChecks, visit, type Check, type F } from './scan.ts';

const uses = (f: F) => /<SheetOverlay\b/.test(f.text);

const CHECKS: Check[] = [
  { name: 'без expo-status-bar (iOS його ігнорує)', bad: `import { StatusBar } from 'expo-status-bar';`,
    run: (fs) => fs.filter((f) => /from 'expo-status-bar'/.test(f.text)).map((f) => f.path) },
  { name: 'кожна шторка гортається (ScrollView/FlatList/SectionList)', bad: `const a = <SheetOverlay visible><View /></SheetOverlay>;`,
    run: (fs) => fs.filter((f) => uses(f) && !/<(ScrollView|FlatList|SectionList)\b/.test(f.text)).map((f) => f.path) },
  { name: 'у шторці висота не голим числом (maxHeight: 680)', bad: `const a = <SheetOverlay visible><ScrollView style={{ maxHeight: 380 }} /></SheetOverlay>;`,
    run: (fs) => { const out: string[] = []; for (const f of fs.filter(uses)) visit(f.sf, (n) => {
      if (ts.isPropertyAssignment(n) && /^(maxHeight|height)$/.test(n.name.getText()) && ts.isNumericLiteral(n.initializer) && +n.initializer.text > 200) out.push(at(f, n));
    }); return out; } },
];
runChecks(CHECKS);

const sheet = APP.find((f) => f.path === 'components/SheetOverlay.tsx');
test('SheetOverlay є і рахує відкриті шторки (useCountOverlay)', () => { assert.ok(sheet); assert.match(sheet.text, /useCountOverlay\(\)/); });
test('SheetOverlay: тінь на весь екран 40 %, без «перельоту», зняття через 60 мс після анімації', () => {
  assert.ok(sheet);
  assert.match(sheet.text, /rgba\(0, 0, 0, 0\.4\)/);
  assert.match(sheet.text, /overshootClamping: true/);
  assert.match(sheet.text, /SHUT_MS \+ 60/);
});
test('плаваюча «+» ховається, поки відкрита шторка (useAnyOverlay)', () => {
  const q = APP.find((f) => f.path === 'components/QuickAdd.tsx');
  assert.ok(q); assert.match(q.text, /useAnyOverlay\(\)/);
});
