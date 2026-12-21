// Зависання й падіння (UI-RULES 2.1–2.5, 2.7, тіні 1.2).
import ts from 'typescript';
import { at, runChecks, tagName, visit, type Check, type F } from './scan.ts';

const each = (fs: F[], fn: (f: F, n: ts.Node, out: string[]) => void) => { const out: string[] = []; for (const f of fs) visit(f.sf, (n) => fn(f, n, out)); return out; };
const importsFrom = (n: ts.Node, mod: string, name: string) => ts.isImportDeclaration(n) && (n.moduleSpecifier as ts.StringLiteral).text === mod
  && !!n.importClause?.namedBindings && ts.isNamedImports(n.importClause.namedBindings) && n.importClause.namedBindings.elements.some((e) => e.name.text === name);

/** Стилі з тінню, де фон ставиться окремо (гарантовано), — файл#стиль. */
const SHADOW_OK = new Set(['components/Timeline.tsx#block']);

const CHECKS: Check[] = [
  { name: 'немає RN <Modal> (2.3)', bad: `import { Modal, View } from 'react-native';`,
    run: (fs) => each(fs, (f, n, o) => { if (importsFrom(n, 'react-native', 'Modal')) o.push(at(f, n)); }) },
  { name: 'немає KeyboardAvoidingView — лише KeyboardBox/SheetOverlay (2.7)', bad: `import { KeyboardAvoidingView } from 'react-native';`,
    run: (fs) => each(fs, (f, n, o) => { if (importsFrom(n, 'react-native', 'KeyboardAvoidingView')) o.push(at(f, n)); }) },
  { name: 'переходи лише через lib/nav (2.2)', bad: `import { router } from 'expo-router'; router.push('/x'); const r = useRouter(); r.navigate('/y');`,
    run: (fs) => each(fs.filter((f) => f.path !== 'lib/nav.ts'), (f, n, o) => {
      if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'router' && /^(push|navigate|replace)$/.test(n.name.text)) o.push(at(f, n));
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'useRouter') o.push(at(f, n));
    }) },
  { name: 'без entering/exiting/layout Reanimated (2.1)', bad: `const a = <Animated.View entering={FadeIn} exiting={FadeOut} layout={LinearTransition} />;`,
    run: (fs) => each(fs, (f, n, o) => { if (ts.isJsxAttribute(n) && /^(entering|exiting)$/.test(n.name.getText()) ) o.push(at(f, n));
      if (ts.isJsxAttribute(n) && n.name.getText() === 'layout' && /\b(Linear|Fading|Curved|Jumping|Sequenced|Entry|Layout|LAYOUT)/.test(n.initializer?.getText() ?? '')) o.push(at(f, n)); }) },
  { name: 'колбек анімації не залежить від finished (2.1)', bad: `x.value = withTiming(0, cfg, (ok) => { if (ok) runOnJS(done)(); });`,
    run: (fs) => each(fs, (f, n, o) => {
      if (!ts.isCallExpression(n) || !/^(withTiming|withSpring|withDecay)$/.test(n.expression.getText())) return;
      const cb = n.arguments.find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a));
      if (cb && /\bif\s*\(\s*!?\s*(ok|finished|done)\b/.test(cb.getText()) && /runOnJS|scheduleOnRN/.test(cb.getText())) o.push(at(f, n));
    }) },
  { name: 'кожен setInterval має clearInterval (2.5)', bad: `useEffect(() => { setInterval(tick, 1000); }, []);`,
    run: (fs) => fs.filter((f) => /\bsetInterval\(/.test(f.text) && !/\bclearInterval\(/.test(f.text)).map((f) => f.path) },
  { name: 'contentOffset лише сталий (2.5)', bad: `const a = <ScrollView contentOffset={{ x: 0, y: pos }} />;`,
    run: (fs) => each(fs, (f, n, o) => {
      if (!ts.isJsxAttribute(n) || n.name.getText() !== 'contentOffset') return;
      const v = n.initializer && ts.isJsxExpression(n.initializer) ? n.initializer.expression : undefined;
      const lit = v && ts.isObjectLiteralExpression(v) && v.properties.every((p) => ts.isPropertyAssignment(p) && ts.isNumericLiteral(p.initializer));
      if (!lit && !(v && /\.current$/.test(v.getText()))) o.push(at(f, n));
    }) },
  { name: 'камера/галерея лише через lib/picker (2.4)', bad: `await ImagePicker.launchCameraAsync();`,
    run: (fs) => fs.filter((f) => f.path !== 'lib/picker.ts' && /ImagePicker\.launch(Camera|ImageLibrary)Async/.test(f.text)).map((f) => f.path) },
  { name: 'без textShadow (1.2)', bad: `const s = StyleSheet.create({ t: { textShadowColor: '#000', textShadowRadius: 2 } });`,
    run: (fs) => each(fs, (f, n, o) => { if (ts.isPropertyAssignment(n) && /^textShadow/.test(n.name.getText())) o.push(at(f, n)); }) },
  { name: 'тінь лише разом з backgroundColor у тому ж стилі (1.2)', bad: `const s = StyleSheet.create({ seg: { shadowOpacity: 0.2, shadowRadius: 3 } }); const a = <View style={{ shadowOpacity: 0.1 }} />;`,
    run: (fs) => each(fs, (f, n, o) => {
      if (!ts.isObjectLiteralExpression(n)) return;
      const keys = n.properties.map((p) => p.name?.getText() ?? '');
      if (!keys.includes('shadowOpacity') || keys.includes('backgroundColor')) return;
      // лише стилі з StyleSheet.create і інлайн-стилі в JSX (useAnimatedStyle — окремо, там фон на тому ж View)
      const p = n.parent;
      const inSheet = ts.isPropertyAssignment(p) && ts.isObjectLiteralExpression(p.parent) && ts.isCallExpression(p.parent.parent) && /StyleSheet\.create/.test(p.parent.parent.expression.getText());
      let inJsx = false;
      for (let x: ts.Node | undefined = n.parent; x; x = x.parent) { if (ts.isJsxAttribute(x)) { inJsx = x.name.getText() === 'style'; break; } if (ts.isArrowFunction(x) || ts.isFunctionDeclaration(x)) break; }
      if (inSheet && SHADOW_OK.has(`${f.path}#${(p as ts.PropertyAssignment).name.getText()}`)) return;
      if (inSheet || inJsx) o.push(at(f, n));
    }) },
  { name: 'Modal-вікна з react-native не рендеряться як JSX (2.3)', bad: `const a = <Modal visible />;`,
    run: (fs) => each(fs, (f, n, o) => { if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && tagName(n) === 'Modal') o.push(at(f, n)); }) },
];

runChecks(CHECKS);
