// Спільне для статичних тестів (UI-RULES розділ 3): парсимо всі .ts/.tsx з src/ через TypeScript AST.
// Принцип: кожна перевірка СПЕРШУ ловить навмисно поганий приклад, ПОТІМ вимагає 0 знахідок по всій апці.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

export type F = { path: string; text: string; sf: ts.SourceFile };
export type Check = { name: string; bad: string; badPath?: string; run: (fs: F[]) => string[] };

export const parse = (path: string, text: string): F => ({
  path, text,
  sf: ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS),
});

const ROOT = join(import.meta.dirname, '..', 'src');
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}
/** Усі файли апки, шляхи відносно src/ (напр. components/ui.tsx). */
export const APP: F[] = walk(ROOT).map((p) => parse(relative(ROOT, p).split('\\').join('/'), readFileSync(p, 'utf8')));

export function visit(n: ts.Node, fn: (n: ts.Node) => void) { fn(n); n.forEachChild((c) => visit(c, fn)); }
export const line = (f: F, n: ts.Node) => f.sf.getLineAndCharacterOfPosition(n.getStart(f.sf)).line + 1;
export const at = (f: F, n: ts.Node) => `${f.path}:${line(f, n)}`;
export const tagName = (n: ts.JsxOpeningLikeElement) => n.tagName.getText();

export function runChecks(checks: Check[]) {
  for (const c of checks) {
    test(`ловить поганий приклад: ${c.name}`, () => assert.notDeepEqual(c.run([parse(c.badPath ?? 'x.tsx', c.bad)]), []));
    test(`вся апка: ${c.name}`, () => assert.deepEqual(c.run(APP), []));
  }
}
