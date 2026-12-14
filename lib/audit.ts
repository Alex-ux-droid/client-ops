// Аудит клієнта: шаблон (поля картки, напрямки, питання-підказки) і нормалізація даних.
// Шаблон віддається і вебу, і iPhone-додатку (GET /api/audit/[clientId]) — міняти тут, не в UI.

export const PROFILE_FIELDS = [
  { k: "niche", label: "Що продають", ph: "дизайнерська сантехніка, преміум" },
  { k: "years", label: "Років на ринку", ph: "5" },
  { k: "employees", label: "Працівників", ph: "12" },
  { k: "sku", label: "Позицій товару", ph: "≈ 3000" },
  { k: "locations", label: "Шоуруми / точки", ph: "1 шоурум, Київ" },
  { k: "avg_check", label: "Середній чек", ph: "45 000 грн" },
  { k: "orders", label: "Замовлень / заявок на місяць", ph: "60" },
  { k: "clients_from", label: "Звідки зараз клієнти", ph: "дизайнери, сарафан, Instagram" },
  { k: "audience", label: "Хто клієнт", ph: "дизайнери інтерʼєру, власники квартир" },
  { k: "decision", label: "Хто приймає рішення", ph: "власник, Ірина" },
  { k: "budget", label: "Бюджет на розвиток", ph: "сайт + реклама, до …" },
  { k: "contact", label: "Контакт і як звʼязатись", ph: "Ім'я, телефон, Telegram" },
] as const;

export const APP_SUGGEST = ["Excel", "Google Таблиці", "1С / BAS", "KeyCRM", "Bitrix24", "Viber", "Telegram", "WhatsApp", "Instagram", "Facebook", "Prom", "Rozetka", "Нова пошта", "Binotel", "Ringostat", "Monobank", "ПриватБанк", "Google Диск"];

export const BUCKETS = [
  { k: "have", label: "Є", hint: "що вже працює" },
  { k: "add", label: "Додати", hint: "чого нема" },
  { k: "improve", label: "Покращити", hint: "є, але слабко" },
  { k: "replace", label: "Замінити", hint: "треба прибрати/поміняти" },
] as const;
export type Bucket = (typeof BUCKETS)[number]["k"];

export const AREAS = [
  { k: "site", label: "Сайт", ico: "globe", q: ["Є домен / старий сайт?", "Що має вміти сайт: каталог, ціни, кошик, оплата?", "Сайти, які подобаються (конкуренти, приклади)?", "Хто наповнюватиме товари і як часто міняються ціни?", "Є фото товарів і інтерʼєрів?"] },
  { k: "ads", label: "Реклама", ico: "megaphone", q: ["Запускали рекламу? Де, хто вів, що вийшло?", "Скільки готові витрачати на місяць?", "Який товар / напрямок рекламувати першим?", "Є рекламний кабінет і бізнес-менеджер?"] },
  { k: "social", label: "Соцмережі", ico: "sparkles", q: ["Instagram / Facebook: скільки підписників, хто веде?", "Як часто постять, є контент-план?", "Хто знімає фото/відео?"] },
  { k: "sales", label: "Продажі і CRM", ico: "wallet", q: ["Де зараз ведуть клієнтів і заявки?", "Хто продає і скільки менеджерів?", "Скільки заявок доходить до покупки?", "Чи повертаються клієнти, чи працюють з базою?", "Як працюють з дизайнерами / партнерами?"] },
  { k: "phone", label: "Телефонія і месенджери", ico: "phone", q: ["Як приходять дзвінки, є пропущені?", "Записуються розмови?", "У яких месенджерах пишуть клієнти, хто відповідає?"] },
  { k: "stock", label: "Облік і склад", ico: "box", q: ["Де облік товарів і залишків (1С, Excel)?", "Скільки постачальників, як оновлюються ціни?", "Товар у наявності чи під замовлення, які терміни?"] },
  { k: "team", label: "Команда і процеси", ico: "users", q: ["Хто що робить, де вузьке місце?", "Є регламенти / скрипти / навчання?", "Що власник робить сам, а хотів би віддати?"] },
  { k: "goals", label: "Цілі", ico: "flag", q: ["Що має змінитись за 3–6 місяців?", "Яка головна біль зараз?", "Як зрозуміємо, що все вдалось (цифра)?"] },
] as const;
export type AreaKey = (typeof AREAS)[number]["k"];

export type AuditArea = Record<Bucket, string[]> & { qa: Record<string, string>; note: string };
export type AuditProposal = { text: string; price: string; area: string };
export type AuditData = {
  profile: Record<string, string>;
  apps: string[];
  areas: Record<string, AuditArea>;
  wishes: { site: string; system: string; other: string };
  proposals: AuditProposal[];
};
export type AuditSummary = { summary: string; weak: string[]; quick: string[]; proposal: string[]; tasks: string[]; at: string };

const txt = (v: unknown, max = 4000) => (typeof v === "string" ? v : v == null ? "" : String(v)).slice(0, max);
const list = (v: unknown, max = 200) => (Array.isArray(v) ? v.map((x) => txt(x, 1000).trim()).filter(Boolean).slice(0, max) : []);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export const emptyArea = (): AuditArea => ({ have: [], add: [], improve: [], replace: [], qa: {}, note: "" });

// Будь-що з UI / iPhone / Джері → чистий AuditData (зайве відкидається, поля обрізаються)
export function normAudit(raw: unknown): AuditData {
  const r = rec(raw);
  const prof = rec(r.profile), areasIn = rec(r.areas), w = rec(r.wishes);
  const profile: Record<string, string> = {};
  for (const [k, v] of Object.entries(prof)) { const t = txt(v, 1000).trim(); if (t && /^[a-z_]{1,30}$/.test(k)) profile[k] = t; }
  const areas: Record<string, AuditArea> = {};
  for (const a of AREAS) {
    const x = rec(areasIn[a.k]);
    const qa: Record<string, string> = {};
    for (const [q, v] of Object.entries(rec(x.qa))) { const t = txt(v, 2000).trim(); if (t) qa[q.slice(0, 300)] = t; }
    areas[a.k] = { have: list(x.have), add: list(x.add), improve: list(x.improve), replace: list(x.replace), qa, note: txt(x.note) };
  }
  const proposals = (Array.isArray(r.proposals) ? r.proposals : []).map((p) => { const o = rec(p); return { text: txt(o.text, 1000).trim(), price: txt(o.price, 100).trim(), area: txt(o.area, 30) }; }).filter((p) => p.text).slice(0, 100);
  const apps = [...new Set(list(r.apps, 60).map((a) => a.slice(0, 60)))];
  return { profile, apps, areas, wishes: { site: txt(w.site, 8000), system: txt(w.system, 8000), other: txt(w.other, 8000) }, proposals };
}

export function parseSummary(s: string): AuditSummary | null {
  if (!s) return null;
  try { const o = JSON.parse(s); return { summary: txt(o.summary, 8000), weak: list(o.weak), quick: list(o.quick), proposal: list(o.proposal), tasks: list(o.tasks), at: txt(o.at, 40) }; } catch { return null; }
}

// Скільки заповнено — для бейджа і Джері
export function auditFill(d: AuditData): { profile: number; items: number; photos?: number; areasTouched: number } {
  let items = 0, touched = 0;
  for (const a of Object.values(d.areas)) {
    const n = a.have.length + a.add.length + a.improve.length + a.replace.length + Object.keys(a.qa).length + (a.note.trim() ? 1 : 0);
    items += n; if (n) touched++;
  }
  return { profile: Object.keys(d.profile).length, items, areasTouched: touched };
}

// Текстом — для Джері і для підсумку
export function auditText(d: AuditData, opts: { photos?: { caption: string; area: string }[] } = {}): string {
  const out: string[] = [];
  const pf = PROFILE_FIELDS.filter((f) => d.profile[f.k]).map((f) => `- ${f.label}: ${d.profile[f.k]}`);
  if (pf.length) out.push("КАРТКА БІЗНЕСУ:\n" + pf.join("\n"));
  if (d.apps.length) out.push("ПРОГРАМИ: " + d.apps.join(", "));
  for (const a of AREAS) {
    const x = d.areas[a.k]; if (!x) continue;
    const lines: string[] = [];
    for (const b of BUCKETS) if (x[b.k].length) lines.push(`  ${b.label}: ${x[b.k].join("; ")}`);
    for (const [q, v] of Object.entries(x.qa)) lines.push(`  ${q} — ${v}`);
    if (x.note.trim()) lines.push(`  Нотатки: ${x.note.trim()}`);
    if (lines.length) out.push(`${a.label.toUpperCase()}:\n${lines.join("\n")}`);
  }
  const w = [d.wishes.site && `Сайт: ${d.wishes.site}`, d.wishes.system && `Система: ${d.wishes.system}`, d.wishes.other && `Інше: ${d.wishes.other}`].filter(Boolean);
  if (w.length) out.push("ПОБАЖАННЯ КЛІЄНТА:\n" + w.join("\n"));
  if (d.proposals.length) out.push("МОЇ ПРОПОЗИЦІЇ:\n" + d.proposals.map((p) => `- ${p.text}${p.price ? ` (${p.price})` : ""}`).join("\n"));
  if (opts.photos?.length) out.push(`ФОТО: ${opts.photos.length} шт.` + (opts.photos.some((p) => p.caption) ? " — " + opts.photos.filter((p) => p.caption).map((p) => p.caption).join("; ") : ""));
  return out.join("\n\n");
}

// Шаблон цілком — для iPhone-додатку (екран будується з нього)
export const AUDIT_TEMPLATE = { profile: PROFILE_FIELDS, apps: APP_SUGGEST, buckets: BUCKETS, areas: AREAS };
