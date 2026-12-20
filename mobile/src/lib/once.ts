// Захист від подвійних тапів і повторів (UI-RULES 2.2, 2.4, 2.10). Без імпортів — тестується в Node (tests/).
/** Ворота: пропускає перший виклик, наступні ms мілісекунд — ні. */
export function makeTapGate(ms = 600, now: () => number = Date.now) {
  let last = -Infinity;
  return () => { const t = now(); if (t - last < ms) return false; last = t; return true; };
}

/** Кнопка: гасить подвійний тап; якщо дія повертає Promise — кнопка «зайнята» до її кінця. */
export function makePressGuard(ms = 450, now: () => number = Date.now) {
  const gate = makeTapGate(ms, now);
  let busy = false;
  return (fn: () => unknown) => {
    if (busy || !gate()) return;
    const r = fn();
    if (r && typeof (r as Promise<unknown>).then === 'function') {
      busy = true;
      (r as Promise<unknown>).then(() => { busy = false; }, () => { busy = false; });
    }
  };
}

/** Один запуск за раз: поки перший іде, повторний одразу повертає idle (друге вікно поверх першого підвішує iOS). */
export function singleFlight<A extends unknown[], R, I>(fn: (...a: A) => Promise<R>, idle: I) {
  let busy = false;
  return async (...a: A): Promise<R | I> => {
    if (busy) return idle;
    busy = true;
    try { return await fn(...a); } finally { busy = false; }
  };
}

/** Та сама дія з тим самим ключем повторно за ms — повертає результат першої (не шле вдруге). */
export function makeRepeatGuard<R>(ms = 10_000, now: () => number = Date.now) {
  const seen = new Map<string, { at: number; r: R }>();
  const run = (key: string, fn: () => R): R => {
    const t = now();
    for (const [k, v] of seen) if (t - v.at >= ms) seen.delete(k);
    const hit = seen.get(key);
    if (hit) return hit.r;
    const r = fn();
    seen.set(key, { at: t, r });
    return r;
  };
  /** Не вийшло (мережа) — дозволити повтор одразу. */
  const forget = (key: string) => { seen.delete(key); };
  return Object.assign(run, { forget });
}
