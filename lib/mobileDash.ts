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
import { errorGroups } from "./incidentGroups";

export const taskJson = (t: TaskRow) => ({
  id: t.id, title: t.title, client_id: t.client_id, client: t.client_name, status: t.status, priority: t.priority,
  // Категорія: тип клієнта (client / partner / own_product) або personal — задача без клієнта.
  kind: t.client_id ? (t.client_kind || "client") : "personal",
  due: t.due_date, time: t.due_time, items: t.items_total ? `${t.items_done}/${t.items_total}` : null, details: t.details ? t.details.slice(0, 2000) : "",
  // Облік часу: хвилини всього (разом з поточним запуском) і коли запущено (UTC), «очікування».
  spent: (t.spent_min ?? 0) + (t.status === "doing" && t.started_at ? Math.max(0, Math.floor((Date.now() - Date.parse(t.started_at.replace(" ", "T") + "Z")) / 60000)) : 0),
  startedAt: t.status === "doing" ? t.started_at ?? null : null, waiting: !!t.waiting,
  goal: t.goal_id ?? null, // ціль «Плану», якщо задача в ній
});

const score = (fs: Flag[]) => fs.filter((f) => f.level === "bad").length * 10 + (fs.some((f) => f.kind === "money" || f.kind === "sales") ? 5 : 0);
const delta = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

const kyivDate = (utc: string | null) => (utc ? new Date(utc.replace(" ", "T") + "Z").toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10) : "");

/** «Сьогодні» (ТЗ Саші 15.12): що від мене сьогодні. Кожна задача — рівно в одному блоці; порожні блоки клієнт ховає. */
export function mobileToday() {
  const now = new Date();
  const todayK = now.toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
  const hourK = Number(now.toLocaleString("en-GB", { timeZone: "Europe/Kyiv", hour: "2-digit", hour12: false }));
  const w = mobileWork();
  const clients = listClients();
  const byId = new Map(clients.map((c) => [c.id, c]));
  const logoOf = (id: number | null) => (id && byId.get(id) ? logoSrc("client", id) || null : null);
  const shown = new Set<number>();
  const take = <T extends { id: number }>(x: T) => { shown.add(x.id); return x; };

  // Поточна робота: задача «в роботі» (перша за моїм порядком).
  const cur = w.doing[0] ?? null;
  const current = cur ? { ...take(cur), logo: logoOf(cur.client_id), more: w.doing.length - 1 } : null;
  w.doing.slice(1).forEach((x) => shown.add(x.id));

  // Кандидати на сьогодні: відкриті, не «очікування», з дедлайном до сьогодні.
  const open = [...w.queue, ...w.later].filter((x) => x.due && x.due <= todayK);
  const daysLate = (d: string) => Math.round((Date.parse(todayK) - Date.parse(d)) / 86400_000);
  const score = (x: (typeof open)[number]) => (x.priority === "high" ? 50 : 0) + Math.min(daysLate(x.due!), 14) * 3 + (x.time ? 10 : 0) - w.queue.findIndex((q) => q.id === x.id) * 0.1;
  const best = [...open].sort((a, b) => score(b) - score(a))[0] ?? w.queue.find((x) => !shown.has(x.id)) ?? null;
  const why = (x: NonNullable<typeof best>) => {
    const r: string[] = [];
    if (x.due && x.due < todayK) r.push(`прострочена ${daysLate(x.due)} дн.`);
    else if (x.due === todayK) r.push(x.time ? `дедлайн сьогодні о ${x.time}` : "дедлайн сьогодні");
    if (x.priority === "high") r.push("позначена важливою");
    if (!r.length) r.push("перша у твоїй черзі");
    return r.join(", ");
  };
  const priority = best && !shown.has(best.id) ? { task: take(best), why: why(best), logo: logoOf(best.client_id) } : null;

  const today = open.filter((x) => x.due === todayK && !shown.has(x.id)).map(take);
  const overdue = open.filter((x) => x.due! < todayK && !shown.has(x.id)).map(take);

  // Проблеми, де потрібен я: червоні прапорці проєктів (не гроші й не прострочка — вони окремо), помилки «критичні/потрібна дія», «Підтверди».
  type Item = { key: string; text: string; sub: string; level: "critical" | "bad" | "warn"; to: string; logo: string | null };
  const problems: Item[] = [];
  for (const c of clients) {
    if ((c.status !== "active" && c.status !== "lead") || c.deleted_at) continue;
    for (const f of clientFlags(c)) {
      const urgent = (f.level === "bad" && f.kind !== "money" && f.kind !== "work") || f.text === "наступний крок прострочено";
      if (urgent) problems.push({ key: `f${c.id}:${f.text}`, text: `${c.name}: ${f.text}`, sub: f.reason ?? "", level: f.level === "bad" ? "bad" : "warn", to: `client:${c.id}`, logo: logoSrc("client", c.id) || null });
    }
  }
  try {
    const eg = errorGroups().filter((g) => g.level === "critical" || g.level === "action");
    for (const g of eg) problems.unshift({ key: `e${g.key}`, text: `${g.system}: ${g.cause}`, sub: g.todo || g.what, level: g.level === "critical" ? "critical" : "bad", to: "more:errors", logo: null });
  } catch { /* до міграцій інцидентів */ }
  const confirms = pendingConfirms();
  if (confirms.length) problems.push({ key: "confirm", text: `Підтверди записи Джері: ${confirms.length}`, sub: "Джері знайшов у переписці — ✓ або ✕", level: "warn", to: "more:confirm", logo: null });

  // Гроші й бізнес на сьогодні: неоплачені рахунки з датою до сьогодні.
  const money_ = listPayments({ open: true }).filter((p) => p.due_date <= todayK)
    .sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 6)
    .map((p) => ({ key: `p${p.id}`, text: `${p.client_name}: ${money(p.amount)}`, sub: p.due_date === todayK ? "оплата сьогодні" : `прострочено ${daysLate(p.due_date)} дн. — нагадати`, level: (p.due_date === todayK ? "warn" : "bad") as Item["level"], to: `client:${p.client_id}`, logo: logoSrc("client", p.client_id) || null }));

  const doneToday = w.done.filter((x) => kyivDate(x.doneAt) === todayK);
  const spentToday = doneToday.reduce((a, x) => a + (x.spent ?? 0), 0) + (cur?.spent ?? 0);

  // «Мій день» (19.12, Саша): що зробив і коли, скільки годин, оцінка дня. Час — з таймера «Почати» (spent_min).
  const hhmm = (utc: string) => new Date(utc.replace(" ", "T") + "Z").toLocaleTimeString("uk-UA", { timeZone: "Europe/Kyiv", hour: "2-digit", minute: "2-digit" });
  const planned = open.length + w.doing.length + doneToday.length;
  const timeline = [
    ...w.doing.map((x) => ({ id: x.id, title: x.title, client: x.client, kind: x.kind, status: "doing", from: x.startedAt ? hhmm(x.startedAt) : null, at: null as string | null, minutes: x.spent ?? 0 })),
    ...doneToday.map((x) => {
      const end = Date.parse(x.doneAt!.replace(" ", "T") + "Z");
      const from = x.spent ? new Date(end - x.spent * 60000).toISOString().slice(0, 19).replace("T", " ") : null;
      return { id: x.id, title: x.title, client: x.client, kind: x.kind, status: "done", from: from ? hhmm(from) : null, at: hhmm(x.doneAt!), minutes: x.spent ?? 0 };
    }),
  ];
  const dayMinutes = timeline.reduce((a, x) => a + x.minutes, 0);
  const TARGET_MIN = 6 * 60; // «повний» робочий день для оцінки
  const dayScore = planned || dayMinutes ? Math.round(100 * (0.6 * (planned ? doneToday.length / planned : 1) + 0.4 * Math.min(1, dayMinutes / TARGET_MIN))) : 0;
  const day = {
    planned, done: doneToday.length, late: open.filter((x) => x.due! < todayK).length,
    minutes: dayMinutes, targetMinutes: TARGET_MIN, score: dayScore,
    mood: dayScore >= 75 ? "good" : dayScore >= 40 ? "ok" : "low",
    timeline, // зараз у роботі — першими, далі зроблене від нового до старого
  };

  return {
    date: now.toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv", weekday: "long", day: "numeric", month: "long" }),
    greeting: hourK < 5 ? "Доброї ночі" : hourK < 12 ? "Доброго ранку" : hourK < 18 ? "Доброго дня" : "Доброго вечора",
    day,
    stats: { planned, done: doneToday.length, attention: problems.filter((p) => p.level !== "warn").length + open.filter((x) => x.due! < todayK).length + money_.filter((m) => m.level === "bad").length },
    current, priority, today, overdue, problems: problems.slice(0, 8), money: money_,
    done: { count: doneToday.length, minutes: spentToday, items: doneToday.slice(0, 5) },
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
