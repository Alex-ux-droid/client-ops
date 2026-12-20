// Реєстр скарг (UI-RULES 1.9, 2.10, 2.11): інструкції в UI, системні вікна, повтори, два хрестики.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';
import { APP, at, runChecks, visit, type Check } from './scan.ts';

const HOWTO = /^(натисни|натисніть|тапни|тапніть|тисни|свайпни|свайп вправо|свайп вліво|проведи пальцем|утримуй|затисни|щоб [^,]{2,30}, (натисни|тапни))/i;
const HOWTO_ANY = /(з[ʼ'’]?явиться|збереться|збережеться|буде) тут\b|(^|[^а-яіїєґ])(тапни|натисни|натисніть|тисни|свайпни|утримуй)([^а-яіїєґ]|$)/i;
/** Атрибути, де пояснення дозволені (їх не видно як текст інтерфейсу). */
const ALLOW = new Set(['placeholder', 'accessibilityHint', 'accessibilityLabel', 'testID', 'name', 'icon', 'style', 'key']);

function texts(n: ts.Node): { node: ts.Node; text: string }[] {
  const out: { node: ts.Node; text: string }[] = [];
  const inJsx = (x: ts.Node) => { for (let p: ts.Node | undefined = x.parent; p; p = p.parent) {
    if (ts.isJsxAttribute(p)) return !ALLOW.has(p.name.getText());
    if (ts.isJsxElement(p) || ts.isJsxSelfClosingElement(p) || ts.isJsxFragment(p)) return true;
  } return false; };
  visit(n, (x) => {
    if (ts.isJsxText(x) && x.text.trim()) out.push({ node: x, text: x.text.trim() });
    else if ((ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x)) && inJsx(x)) out.push({ node: x, text: x.text });
    else if (ts.isTemplateExpression(x) && inJsx(x)) out.push({ node: x, text: [x.head.text, ...x.templateSpans.map((s) => s.literal.text)].join(' ') });
  });
  return out;
}

const CHECKS: Check[] = [
  { name: 'в інтерфейсі нема інструкцій «натисни / тапни / утримуй / з’явиться тут»',
    bad: `const a = <View><Text>Тапни продукт, щоб відкрити</Text><Text>{ok ? 'Збереться тут' : ''}</Text><Row title="Утримуй і тягни" /></View>;`,
    run: (fs) => { const out: string[] = []; for (const f of fs) for (const x of texts(f.sf)) if (HOWTO.test(x.text) || HOWTO_ANY.test(x.text)) out.push(`${at(f, x.node)} «${x.text.slice(0, 40)}»`); return out; } },
  { name: 'без системного Alert.prompt — своє поле askText', bad: `Alert.prompt('Назва', '', (v) => save(v));`,
    run: (fs) => fs.filter((f) => /Alert\.prompt\(/.test(f.text)).map((f) => f.path) },
  { name: 'пошук без clearButtonMode (два хрестики)', bad: `const a = <TextInput clearButtonMode="while-editing" />;`,
    run: (fs) => fs.filter((f) => /clearButtonMode/.test(f.text)).map((f) => f.path) },
];
runChecks(CHECKS);

test('запис на сервер (POST) захищений від повтору за 10 с', () => {
  const api = APP.find((f) => f.path === 'lib/api.ts');
  assert.ok(api); assert.match(api.text, /makeRepeatGuard/);
});
