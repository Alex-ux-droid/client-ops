// Юніт-тести захисту від подвійних тапів і повторів (lib/once.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makePressGuard, makeRepeatGuard, makeTapGate, singleFlight } from '../src/lib/once.ts';

test('makeTapGate: другий тап за 600 мс — ні, потім — так', () => {
  let t = 1000; const g = makeTapGate(600, () => t);
  assert.equal(g(), true); t += 300; assert.equal(g(), false); t += 301; assert.equal(g(), true);
});
test('makePressGuard: Promise тримає кнопку зайнятою до кінця', async () => {
  let t = 0; const guard = makePressGuard(450, () => t); let n = 0; let done!: () => void;
  guard(() => { n++; return new Promise<void>((r) => { done = r; }); });
  t = 1000; guard(() => { n++; }); assert.equal(n, 1);
  done(); await new Promise((r) => setTimeout(r, 0));
  t = 2000; guard(() => { n++; }); assert.equal(n, 2);
});
test('singleFlight: поки перший іде — повтор повертає idle', async () => {
  let n = 0; const f = singleFlight(async () => { n++; await new Promise((r) => setTimeout(r, 5)); return 'ok'; }, 'busy');
  const [a, b] = await Promise.all([f(), f()]);
  assert.deepEqual([a, b, n], ['ok', 'busy', 1]);
});
test('makeRepeatGuard: той самий ключ за 10 с — перший результат; forget — дозволяє повтор', () => {
  let t = 0; const g = makeRepeatGuard<number>(10_000, () => t); let n = 0;
  assert.equal(g('a', () => ++n), 1); assert.equal(g('a', () => ++n), 1); assert.equal(g('b', () => ++n), 2);
  t = 10_000; assert.equal(g('a', () => ++n), 3);
  g.forget('a'); assert.equal(g('a', () => ++n), 4);
});
