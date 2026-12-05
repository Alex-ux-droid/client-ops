// Витрати клієнта за період (05.12): реклама Meta з кабінету + сервіси з «Сервіси й доступи».
// Сервіс: оплати з журналу (сума в періоді) — «заплачено»; якщо в період припала дата оплати, а в журналі нічого — «за планом».
import { db } from "../db";
import { addMonths, listAccess, nextPayOf, type Access } from "./access";

const dmy = (d: string) => d.split("-").reverse().join(".");
export const SPEND_CAT = { ads: "Реклама", hosting: "Сервери й база", connectors: "Звʼязок і месенджери", software: "Софт і сервіси", other: "Інше" } as const;
export type SpendCat = keyof typeof SPEND_CAT;
export type SpendRow = { key: string; cat: SpendCat; name: string; amount: number; currency: string; kind: "paid" | "plan" | "meta"; note: string; items?: { label: string; amount: number; extra: string }[] };

export function guessCat(a: Pick<Access, "service" | "purpose"> & { category?: string }): SpendCat {
  if (a.category && a.category in SPEND_CAT) return a.category as SpendCat;
  const t = `${a.service} ${a.purpose}`;
  if (/meta|facebook|instagram|google ads|tiktok|реклам/i.test(t)) return "ads";
  if (/supabase|hetzner|vercel|cloudflare|сервер|хостинг|домен|domain|aws|digitalocean|база/i.test(t)) return "hosting";
  if (/e-?chat|zadarma|binotel|телефон|viber|whatsapp|telegram|sms|месендж/i.test(t)) return "connectors";
  return "software";
}

const MONTHS: Record<string, number> = { month: 1, quarter: 3, year: 12 };

// Дати оплат сервісу, що потрапляють у [from, to] (від next_pay крокуємо назад/вперед на період)
function dueDates(a: Access, from: string, to: string): string[] {
  const step = MONTHS[a.period];
  const np = nextPayOf(a);
  if (!step || !np || a.cost == null || a.status === "off") return [];
  let d = np;
  for (let i = 0; i < 240 && d > from; i++) d = addMonths(d, -step);
  const out: string[] = [];
  for (let i = 0; i < 240 && d <= to; i++) { if (d >= from && (!a.connected_at || d >= a.connected_at)) out.push(d); d = addMonths(d, step); }
  return out;
}

export function clientSpend(clientId: number, from: string, to: string, only?: string[]): SpendRow[] {
  const rows: SpendRow[] = [];
  const meta = db().prepare(`SELECT a.name, a.currency, SUM(d.spend) v FROM meta_daily d JOIN meta_accounts a ON a.account_id = d.account_id
    WHERE a.client_id = ? AND d.date BETWEEN ? AND ? GROUP BY a.account_id HAVING v > 0`).all(clientId, from, to) as { name: string; currency: string; v: number }[];
  for (const m of meta) rows.push({ key: "meta", cat: "ads", name: `Meta Ads${meta.length > 1 && m.name ? ` · ${m.name}` : ""}`, amount: Math.round(m.v * 100) / 100, currency: m.currency || "USD", kind: "meta", note: "з рекламного кабінету",
    items: metaCampaigns(clientId, from, to).filter((c) => c.currency === (m.currency || "USD")).map((c) => ({ label: c.name, amount: c.spend, extra: c.leads ? `${c.leads} заявок · ${Math.round((c.spend / c.leads) * 100) / 100} ${c.currency} за заявку` : "" })) });
  for (const a of listAccess(clientId)) {
    const cat = guessCat(a);
    const logs = db().prepare("SELECT day, text, amount, currency, months, discount FROM client_access_log WHERE access_id = ? AND amount IS NOT NULL AND amount > 0 AND day BETWEEN ? AND ?").all(a.id, from, to) as { day: string; text: string; amount: number; currency: string; months: number | null; discount: number | null }[];
    if (logs.length) {
      for (const l of logs) {
        const card = l.text.includes(" · ") ? l.text.split(" · ").slice(1).join(" · ") : "";
        const bits = [`оплачено ${dmy(l.day)}`, l.months ? `за ${l.months} міс.` : "", l.discount ? `знижка ${l.discount.toLocaleString("uk-UA")} ${l.currency || a.currency}` : "", card].filter(Boolean);
        if (a.payer === "mine" && !card) bits.push("з моєї карти");
        rows.push({ key: `a${a.id}`, cat, name: a.service, amount: Math.round(l.amount * 100) / 100, currency: l.currency || a.currency, kind: "paid", note: bits.join(", ") });
      }
      continue;
    }
    // Сплачено наперед раніше (напр. за 3 міс.) і період ще не скінчився — у цьому періоді платити нічого
    const np = nextPayOf(a);
    if (np && np > to) continue;
    const due = a.period === "once" ? (a.connected_at && a.connected_at >= from && a.connected_at <= to && a.cost ? [a.connected_at] : []) : dueDates(a, from, to);
    if (due.length && a.cost) rows.push({ key: `a${a.id}`, cat, name: a.service, amount: Math.round(a.cost * due.length * 100) / 100, currency: a.currency, kind: "plan", note: [a.period === "quarter" ? "раз на 3 міс." : due.length > 1 ? `${due.length} × ${a.cost}` : "", a.payer === "mine" ? "з моєї карти" : ""].filter(Boolean).join(", ") });
  }
  const order = Object.keys(SPEND_CAT);
  return rows.filter((r) => !only?.length || only.includes(r.key)).sort((x, y) => order.indexOf(x.cat) - order.indexOf(y.cat) || y.amount - x.amount);
}

export const totals = (rows: SpendRow[]) => {
  const t: Record<string, number> = {};
  for (const r of rows) t[r.currency] = Math.round(((t[r.currency] ?? 0) + r.amount) * 100) / 100;
  return t;
};

const fmt = (v: number, c: string) => `${v.toLocaleString("uk-UA", { maximumFractionDigits: 2 })} ${c}`;
// Готовий текст звіту клієнту (для месенджера): категорії → рядки → разом
export function reportText(client: string, from: string, to: string, rows: SpendRow[]): string {
  const out = [`Витрати ${client} за ${dmy(from)} – ${dmy(to)}`, ""];
  for (const cat of Object.keys(SPEND_CAT) as SpendCat[]) {
    const rs = rows.filter((r) => r.cat === cat);
    if (!rs.length) continue;
    out.push(`${SPEND_CAT[cat]}:`);
    for (const r of rs) {
      out.push(`• ${r.name} — ${fmt(r.amount, r.currency)}${r.note ? ` (${r.note})` : ""}${r.kind === "plan" ? " (за тарифом, оплату не відмічено)" : ""}`);
      for (const it of r.items ?? []) out.push(`   – ${it.label}: ${fmt(it.amount, r.currency)}${it.extra ? ` (${it.extra})` : ""}`);
    }
    out.push("");
  }
  const t = totals(rows);
  out.push(rows.length ? `Разом: ${Object.entries(t).map(([c, v]) => fmt(v, c)).join(" + ")}` : "За цей період витрат нема.");
  return out.join("\n");
}

// Період з адреси: ?pf=YYYY-MM-DD&pt=YYYY-MM-DD, за замовчуванням — цей місяць
export function spendPeriod(pf?: string, pt?: string): { from: string; to: string } {
  const today = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
  const ok = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (ok(pf) && ok(pt) && pf! <= pt!) return { from: pf!, to: pt! };
  return { from: `${today.slice(0, 7)}-01`, to: today };
}
export function spendPresets() {
  const today = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
  const [y, m] = today.split("-").map(Number);
  const prevFrom = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10), prevTo = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
  const week = new Date(Date.parse(`${today}T12:00:00Z`) - 6 * 864e5).toISOString().slice(0, 10);
  return [
    { label: "Цей місяць", from: `${today.slice(0, 7)}-01`, to: today },
    { label: "Минулий місяць", from: prevFrom, to: prevTo },
    { label: "7 днів", from: week, to: today },
  ];
}

// Рекламні кабінети Meta клієнта (рядок «Meta Ads» у таблиці сервісів)
export const metaAccounts = (clientId: number) => db().prepare("SELECT account_id, name, currency, account_status FROM meta_accounts WHERE client_id = ?").all(clientId) as { account_id: string; name: string; currency: string; account_status: number | null }[];

// Кампанії Meta з витратами за період (за що саме пішли гроші на рекламу)
export function metaCampaigns(clientId: number, from: string, to: string) {
  return (db().prepare(`SELECT COALESCE(NULLIF(c.name, ''), d.campaign_id) name, a.currency, SUM(d.spend) spend, SUM(d.leads) leads
    FROM meta_daily d JOIN meta_accounts a ON a.account_id = d.account_id LEFT JOIN meta_campaigns c ON c.campaign_id = d.campaign_id
    WHERE a.client_id = ? AND d.date BETWEEN ? AND ? GROUP BY d.campaign_id HAVING spend > 0 ORDER BY spend DESC`).all(clientId, from, to) as { name: string; currency: string; spend: number; leads: number }[])
    .map((r) => ({ ...r, currency: r.currency || "USD", spend: Math.round(r.spend * 100) / 100 }));
}
