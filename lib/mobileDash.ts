// Дані для iPhone-додатку (/api/mobile/dashboard): той самий Центр, що app/page.tsx, але JSON і під телефон.
// Логіку «Зараз важливо», пульсу бізнесів і грошей тримати в парі з app/page.tsx.
import { crmStats } from "./crm";
import { ownerCounts } from "./autoFix";
import { currency, money } from "./config";
import { ymd } from "./dates";
import { expensesByCurrency } from "./repo/expenses";
import { CONFIRM_UA, pendingConfirms } from "./repo/confirm";
import { getCrmLink } from "./repo/crm";
import { accountsForClient, kyivDay, totals as metaTotals } from "./repo/meta";
import { listProducts } from "./repo/products";
import { clientFlags, listClients, type Flag } from "./repo/clients";
import { mainMetricBrief } from "./repo/metrics";
import { listPayments, moneyByClient, moneySummary } from "./repo/payments";
import { listTasks, taskCounts, type TaskRow } from "./repo/tasks";
import { logoSrc } from "./repo/logos";
import { mobileWork } from "./mobileWork";

export const taskJson = (t: TaskRow) => ({
  id: t.id, title: t.title, client_id: t.client_id, client: t.client_name, status: t.status, priority: t.priority,
  // Категорія: тип клієнта (client / partner / own_product) або personal — задача без клієнта.
  kind: t.client_id ? (t.client_kind || "client") : "personal",
  due: t.due_date, time: t.due_time, items: t.items_total ? `${t.items_done}/${t.items_total}` : null, details: t.details ? t.details.slice(0, 2000) : "",
});

const score = (fs: Flag[]) => fs.filter((f) => f.level === "bad").length * 10 + (fs.some((f) => f.kind === "money" || f.kind === "sales") ? 5 : 0);
const delta = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

const kyivDate = (utc: string | null) => (utc ? new Date(utc.replace(" ", "T") + "Z").toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10) : "");

/** Центр v2 (Саша 15.12): тільки сьогоднішній день — над чим працюю, що зробив, що далі, що покращити. */
export function mobileToday() {
  const now = new Date();
  const todayK = now.toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
  const hourK = Number(now.toLocaleString("en-GB", { timeZone: "Europe/Kyiv", hour: "2-digit", hour12: false }));
  const w = mobileWork();
  const clients = listClients();
  const byId = new Map(clients.map((c) => [c.id, c]));
  const proj = (id: number | null) => {
    const c = id ? byId.get(id) : null;
    return c ? { id: c.id, name: c.name, kind: c.kind || "client", logo: logoSrc("client", c.id) || null, nextStep: c.next_step || "" }
      : { id: null, name: "Особисте", kind: "personal", logo: null, nextStep: "" };
  };

  // 1. Над чим працюю: проєкт першої задачі «в роботі» (або першої в черзі) + його задачі в роботі.
  const lead = w.doing[0] ?? w.queue[0] ?? null;
  const nowP = lead ? { ...proj(lead.client_id), tasks: [...w.doing, ...(w.doing.length ? [] : [lead])].filter((x) => x.client_id === lead.client_id).slice(0, 3), doing: w.doing.length > 0 } : null;
  const shown = new Set((nowP?.tasks ?? []).map((x) => x.id));

  // 2. Що сьогодні зробив.
  const done = w.done.filter((x) => kyivDate(x.doneAt) === todayK);

  // 3. Далі: інші «в роботі» + черга в моєму порядку.
  const next = [...w.doing, ...w.queue].filter((x) => !shown.has(x.id)).slice(0, 5);

  // 4. Що покращити: прапорці проєктів (червоні першими) + прострочка + «Підтверди». Щодня інша частина списку.
  type Imp = { key: string; text: string; why: string; bad: boolean; to: string; logo: string | null; kind: string };
  const flags: Imp[] = clients.filter((c) => (c.status === "active" || c.status === "lead") && !c.deleted_at)
    .flatMap((c) => clientFlags(c).filter((f) => !/наступного кроку/i.test(f.text)).slice(0, 2).map((f) => ({
      key: `${c.id}:${f.text}`, text: `${c.name}: ${f.text}`, why: f.reason ?? "", bad: f.level === "bad", to: `client:${c.id}`, logo: logoSrc("client", c.id) || null, kind: c.kind || "client",
    })));
  const t = taskCounts();
  const confirms = pendingConfirms();
  const extra: Imp[] = [
    ...(t.overdue ? [{ key: "overdue", text: `Прострочено задач: ${t.overdue}`, why: "", bad: false, to: "tasks", logo: null, kind: "personal" }] : []),
    ...(confirms.length ? [{ key: "confirm", text: `Підтверди записи Джері: ${confirms.length}`, why: "", bad: false, to: "menu", logo: null, kind: "personal" }] : []),
  ];
  const bad = flags.filter((f) => f.bad), rest = [...extra, ...flags.filter((f) => !f.bad)];
  const day = Math.floor(Date.parse(todayK) / 86400_000);
  const rot = <T,>(a: T[]) => (a.length ? [...a.slice(day % a.length), ...a.slice(0, day % a.length)] : a);
  const improve = [...rot(bad).slice(0, 2), ...rot(rest)].slice(0, 3);

  return {
    date: now.toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv", weekday: "long", day: "numeric", month: "long" }),
    greeting: hourK < 5 ? "Доброї ночі" : hourK < 12 ? "Доброго ранку" : hourK < 18 ? "Доброго дня" : "Доброго вечора",
    now: nowP, done, next, improve,
    counts: { done: done.length, open: w.doing.length + w.queue.length },
  };
}

export function mobileDashboard() {
  const now = new Date();
  const today = ymd(now);
  const todayK = now.toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
  const hourK = Number(now.toLocaleString("en-GB", { timeZone: "Europe/Kyiv", hour: "2-digit", hour12: false }));
  const t = taskCounts();
  const clients = listClients();
  const active = clients.filter((c) => c.status === "active");
  const attention = clients.filter((c) => c.status === "active" || c.status === "lead")
    .map((c) => ({ c, flags: clientFlags(c) })).filter((x) => x.flags.length).sort((a, b) => score(b.flags) - score(a.flags));
  const confirms = pendingConfirms();
  let incP = new Map<number, number>(), incC = new Map<number, number>();
  try { const o = ownerCounts(); incP = o.byProduct; incC = o.byClient; } catch { /* до міграції 179 */ }
  const broken = listProducts().map((p) => ({ name: p.name, n: incP.get(p.id) ?? 0 })).filter((x) => x.n > 0);

  const important = [
    // Технічні помилки програм сюди не йдуть — це лагодить Claude; Саші тільки те, що горить по роботі.
    ...attention.flatMap((x) => x.flags.filter((f) => f.level === "bad" && f.kind !== "money").slice(0, 1).map((f) => ({ text: `${x.c.name}: ${f.text}`, bad: true, why: f.reason ?? f.text, to: `client:${x.c.id}` }))),
    ...(t.overdue ? [{ text: `Прострочено задач: ${t.overdue}`, bad: false, why: "Прострочені задачі", to: "tasks" }] : []),
    ...(confirms.length ? [{ text: `Підтверди: ${confirms.length}`, bad: false, why: "Джері знайшов у переписці — ✓ або ✕", to: "confirm" }] : []),
  ].slice(0, 3);

  const m = moneySummary(today.slice(0, 7));
  let spent = 0;
  try { spent = expensesByCurrency(today.slice(0, 7))[currency()] ?? 0; } catch { /* до міграції 180 */ }
  const cm = moneyByClient(today.slice(0, 7));
  const since30 = new Date(Date.now() - 30 * 86400_000).toISOString();
  const biz = active.map((c) => {
    const accs = accountsForClient(c.id), hasMeta = accs.length > 0;
    const td = hasMeta ? metaTotals(c.id, kyivDay(0), kyivDay(0)) : null;
    const w = hasMeta ? metaTotals(c.id, kyivDay(6), kyivDay(0)) : null, p = hasMeta ? metaTotals(c.id, kyivDay(13), kyivDay(7)) : null;
    const cpl = w && w.leads ? w.spend / w.leads : null, cplP = p && p.leads ? p.spend / p.leads : null;
    const leadsD = w && p ? delta(w.leads, p.leads) : null, cplD = cpl != null && cplP != null ? delta(cpl, cplP) : null;
    const st = getCrmLink(c.id) ? crmStats(c.id, since30) : null;
    const main = mainMetricBrief(c.id);
    return {
      id: c.id, name: c.name, hasMeta,
      today: td ? td.leads : null, leads7: w ? w.leads : null, leadsD, leadsTone: leadsD != null && leadsD <= -20 ? "bad" : leadsD != null && leadsD >= 20 ? "ok" : "",
      cpl: cpl != null ? money(cpl) : null, cplD, cplTone: cplD != null && cplD >= 20 ? "bad" : cplD != null && cplD <= -15 ? "ok" : "",
      spend7: w ? money(w.spend) : null, sales30: st ? st.sales : null,
      received: cm.get(c.id)?.received ? money(cm.get(c.id)!.received) : null, debt: cm.get(c.id)?.debt ? money(cm.get(c.id)!.debt) : null,
      inc: incC.get(c.id) ?? 0, main: main ? { text: main.text, tone: main.tone } : null,
      flags: clientFlags(c).slice(0, 3).map((f) => ({ text: f.text, level: f.level })),
      synced: accs.map((a) => a.last_sync_at).filter(Boolean).sort()[0] ?? null,
    };
  });
  const debts = listPayments({ open: true }).filter((p) => p.due_date < todayK)
    .map((p) => ({ id: p.id, client: p.client_name, amount: money(p.amount), days: Math.round((Date.parse(todayK) - Date.parse(p.due_date)) / 86400_000) }))
    .sort((a, b) => b.days - a.days);

  return {
    date: now.toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv", weekday: "long", day: "numeric", month: "long" }),
    greeting: hourK < 5 ? "Доброї ночі" : hourK < 12 ? "Доброго ранку" : hourK < 18 ? "Доброго дня" : "Доброго вечора",
    important,
    tasks: { overdue: t.overdue, today: t.today, doneToday: t.doneToday, week: t.week },
    money: { month: now.toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv", month: "long" }), received: money(m.received), spent: money(spent), net: money(m.received - spent), debt: m.overdue ? money(m.overdue) : null, spentKnown: spent > 0 },
    biz,
    focus: [...listTasks("overdue"), ...listTasks("today")].map(taskJson),
    confirms: confirms.map((q) => ({ id: q.id, client: q.client_name, kind: CONFIRM_UA[q.kind] ?? q.kind, title: q.title, evidence: q.evidence.slice(0, 400) })),
    debts,
  };
}
