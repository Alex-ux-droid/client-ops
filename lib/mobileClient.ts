// Клієнти для iPhone-додатку: список (/api/mobile/clients) і картка (/api/mobile/clients/[id]).
// Ті самі джерела, що й веб-хаб клієнта: прапорці, ★ метрика, Meta, CRM, гроші, задачі, історія, памʼять.
import { crmStats, STATUS_UA as CRM_STATUS_UA, SOURCE_UA } from "./crm";
import { money } from "./config";
import { ymd } from "./dates";
import { taskJson } from "./mobileDash";
import { getClientMemory } from "./repo/clientMemory";
import { clientIncidents } from "./incidentTasks";
import { clientFlags, earnText, getClientRow, listClients, type ClientRow, type Flag } from "./repo/clients";
import { crmLeadByMeta, crmLeads, getCrmLink } from "./repo/crm";
import { clientLeads, leadStats } from "./repo/leads";
import { accountsForClient, adsForClient, badAdsForClient, campaignsWithStats, dailySeries, kyivDay, totals as metaTotals } from "./repo/meta";
import { mainMetricBrief } from "./repo/metrics";
import { listPayments, moneyByClient } from "./repo/payments";
import { clientProgress, listTasks } from "./repo/tasks";
import { listWork } from "./repo/worklog";
import { listChat } from "./repo/chat";
import { logoSrc } from "./repo/logos";

const STATUS_UA: Record<string, string> = { active: "активний", lead: "лід", paused: "пауза", archived: "архів" };
const delta = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

function ads(id: number) {
  const accs = accountsForClient(id);
  if (!accs.length) return null;
  const td = metaTotals(id, kyivDay(0), kyivDay(0)), w = metaTotals(id, kyivDay(6), kyivDay(0)), p = metaTotals(id, kyivDay(13), kyivDay(7));
  const cpl = w.leads ? w.spend / w.leads : null, cplP = p.leads ? p.spend / p.leads : null;
  const leadsD = delta(w.leads, p.leads), cplD = cpl != null && cplP != null ? delta(cpl, cplP) : null;
  return {
    today: td.leads, leads7: w.leads, leadsD, leadsTone: leadsD != null && leadsD <= -20 ? "bad" : leadsD != null && leadsD >= 20 ? "ok" : "",
    cpl: cpl != null ? money(cpl) : null, cplD, cplTone: cplD != null && cplD >= 20 ? "bad" : cplD != null && cplD <= -15 ? "ok" : "",
    spend7: money(w.spend), clicks7: w.clicks, synced: accs.map((a) => a.last_sync_at).filter(Boolean).sort()[0] ?? null,
  };
}

// Вкладка «Реклама» (картка на телефоні, 19.12): 7 днів проти попередніх 7, ліди по днях за 14 днів,
// активні кампанії за 7 днів, оголошення за 30 днів (картинка, ціна ліда, проблема від Meta).
function adsTab(id: number) {
  const accs = accountsForClient(id);
  if (!accs.length) return null;
  const w = metaTotals(id, kyivDay(6), kyivDay(0)), p = metaTotals(id, kyivDay(13), kyivDay(7));
  const cpl = w.leads ? w.spend / w.leads : null, cplP = p.leads ? p.spend / p.leads : null;
  const series = new Map(dailySeries(id, kyivDay(13)).map((d) => [d.date, d]));
  const days = Array.from({ length: 14 }, (_, i) => kyivDay(13 - i)).map((d) => ({ d, leads: series.get(d)?.leads ?? 0, spend: Math.round(series.get(d)?.spend ?? 0) }));
  const bad = new Map(badAdsForClient(id).map((b) => [b.id, b.why]));
  const camps = campaignsWithStats(id, kyivDay(6)).filter((c) => c.status === "ACTIVE" || c.spend > 0).slice(0, 12);
  const ads = adsForClient(id).filter((a) => a.spend_30d > 0 || a.status === "ACTIVE" || bad.has(a.ad_id)).slice(0, 20);
  const cplText = (s: number, l: number) => (l ? money(s / l) : null);
  return {
    spend7: money(w.spend), spendD: delta(w.spend, p.spend), leads7: w.leads, leadsD: delta(w.leads, p.leads),
    cpl: cpl != null ? money(cpl) : null, cplD: cpl != null && cplP != null ? delta(cpl, cplP) : null,
    clicks7: w.clicks, ctr: w.impressions ? Math.round((w.clicks / w.impressions) * 1000) / 10 : null,
    days,
    campaigns: camps.map((c) => ({ id: c.campaign_id, name: c.name, on: c.status === "ACTIVE", spend: money(c.spend), leads: c.leads, cpl: cplText(c.spend, c.leads),
      budget: c.daily_budget ? `${money(c.daily_budget)}/день` : c.lifetime_budget ? `${money(c.lifetime_budget)} всього` : null })),
    ads: ads.map((a) => ({ id: a.ad_id, name: a.name || "Оголошення", on: a.status === "ACTIVE", img: a.image_url || a.thumbnail_url || null,
      spend: money(a.spend_30d), leads: a.leads_30d, cpl: cplText(a.spend_30d, a.leads_30d), problem: bad.get(a.ad_id) ?? null })),
    synced: accs.map((a) => a.last_sync_at).filter(Boolean).sort()[0] ?? null,
    accountIssue: accs.find((a) => a.last_error)?.last_error ?? null,
  };
}

// Час для телефону: «YYYY-MM-DD HH:MM» за Києвом (заявки з Meta/CRM приходять в UTC).
const kyivAt = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? iso : d.toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 16); };

// Вкладка «Ліди»: хто прийшов (заявки з форм Meta, а якщо їх нема — ліди з CRM) і чи з ними звʼязались.
function leadsTab(id: number) {
  const since30 = new Date(Date.now() - 30 * 86400_000).toISOString();
  const crm = getCrmLink(id) ? crmStats(id, since30) : null;
  const meta = clientLeads(id, 30, 40);
  const st7 = leadStats(id, 7), st30 = leadStats(id, 30);
  type Item = { id: string; name: string; phone: string; at: string; from: string; status: string; tone: "ok" | "bad" | "" };
  const items: Item[] = meta.map((l) => {
    const c = crmLeadByMeta(l.lead_id);
    const status = c ? CRM_STATUS_UA[c.status] ?? c.status : l.quality === "bad" ? "погана заявка" : l.taken_at ? "взяли в роботу" : l.quality === "good" ? "якісна" : "нова";
    const tone: Item["tone"] = c ? (c.status === "won" || c.status === "paid" ? "ok" : c.status === "lost" || c.status === "junk" ? "bad" : "")
      : l.quality === "bad" ? "bad" : l.taken_at || l.quality === "good" ? "ok" : "";
    return { id: "m" + l.id, name: l.name || "Без імені", phone: l.phone, at: kyivAt(l.created_time), from: l.form_name || l.ad_name || l.campaign_name || "форма Meta", status, tone };
  });
  if (!items.length && crm) {
    for (const l of crmLeads(id).filter((x) => x.created_at >= since30).slice(0, 40)) {
      const tone: Item["tone"] = l.status === "won" || l.status === "paid" ? "ok" : l.status === "lost" || l.status === "junk" || (!l.first_contact_at && !l.call_attempts) ? "bad" : "";
      items.push({ id: "c" + l.crm_id, name: l.name || "Без імені", phone: l.phone, at: kyivAt(l.created_at), from: SOURCE_UA[l.source] ?? (l.ad_name || "CRM"), status: CRM_STATUS_UA[l.status] ?? l.status, tone });
    }
  }
  if (!items.length && !crm && !st30.total) return null;
  return {
    week: st7.total, month: st30.total, taken: st30.taken, bad: st30.bad,
    crm: crm ? { leads: crm.leads, sales: crm.sales, speedMin: crm.speedMin, noContactPct: crm.noContactPct, conv: crm.conv != null ? Math.round(crm.conv) : null,
      byStatus: crm.byStatus.slice(0, 6).map((s) => ({ l: CRM_STATUS_UA[s.key] ?? s.key, n: s.n })) } : null,
    items,
  };
}

// Стан проєкту одним рядком (21.12, Саша: «зайти і побачити стан компанії, а не цю фігню»).
// light: ok/warn/bad (світлофор), now — що відбувається простими словами, why — що горить. Борг сюди НЕ йде (він у Профіль → Фінанси).
function projectState(c: ClientRow, flags: Flag[]) {
  const a = ads(c.id);
  const issues = flags.filter((f) => f.kind !== "money");
  const bad = issues.find((f) => f.level === "bad"), warn = issues.find((f) => f.level === "warn");
  const adsWhy = a ? (a.leadsTone === "bad" && a.leadsD != null ? `ліди впали на ${Math.abs(a.leadsD)}%` : a.cplTone === "bad" && a.cplD != null ? `ліди подорожчали на ${a.cplD}%` : null) : null;
  const light: "ok" | "warn" | "bad" = bad || adsWhy ? "bad" : warn || c.status !== "active" ? "warn" : "ok";
  const facts: string[] = [];
  if (a) {
    facts.push(a.today ? `сьогодні ${a.today} лід.` : "сьогодні лідів нема");
    facts.push(`тиждень ${a.leads7}`);
    if (a.cpl) facts.push(`по ${a.cpl}`);
  }
  const now = facts.length ? facts.join(" · ")
    : c.status === "lead" ? (c.next_step ? `лід · ${c.next_step}` : "лід, ще не клієнт")
    : c.status === "paused" ? "на паузі" : c.next_step || c.niche || "";
  return { light, now, why: bad?.text ?? adsWhy ?? warn?.text ?? null };
}

/** Зведення «компанія сьогодні» для верху Проєктів: ліди сьогодні/тиждень (± до минулого), реклама за тиждень, світлофор. */
export function mobilePulse(list: { light: string }[], ids: number[]) {
  let today = 0, w = 0, p = 0, spend = 0, withAds = 0;
  for (const id of ids) {
    if (!accountsForClient(id).length) continue;
    withAds++;
    today += metaTotals(id, kyivDay(0), kyivDay(0)).leads;
    const cur = metaTotals(id, kyivDay(6), kyivDay(0));
    w += cur.leads; spend += cur.spend;
    p += metaTotals(id, kyivDay(13), kyivDay(7)).leads;
  }
  return {
    leadsToday: today, leads7: w, leadsD: delta(w, p), spend7: withAds ? money(spend) : null, cpl: w ? money(spend / w) : null,
    ok: list.filter((x) => x.light === "ok").length, warn: list.filter((x) => x.light === "warn").length, bad: list.filter((x) => x.light === "bad").length,
  };
}

const brief = (c: ClientRow) => {
  const flags = clientFlags(c);
  return {
    state: projectState(c, flags),
    id: c.id, name: c.name, niche: c.niche, kind: c.kind || "client", logo: logoSrc("client", c.id) || null, status: c.status, statusUa: STATUS_UA[c.status] ?? c.status,
    openTasks: c.open_tasks, overdue: c.overdue_tasks, debt: c.debt ? money(c.debt) : null,
    bad: flags.filter((f) => f.level === "bad").length, flags: flags.slice(0, 2).map((f) => ({ text: f.text, level: f.level })),
    main: mainMetricBrief(c.id), nextStep: c.next_step || null,
  };
};

export function mobileClients() {
  return listClients().filter((c) => c.status !== "archived" && !c.deleted_at).map(brief);
}

export function mobileClient(id: number) {
  const c = getClientRow(id);
  if (!c || c.deleted_at) return null;
  const month = ymd().slice(0, 7);
  const cm = moneyByClient(month).get(id);
  const since30 = new Date(Date.now() - 30 * 86400_000).toISOString();
  const crm = getCrmLink(id) ? crmStats(id, since30) : null;
  const mem = getClientMemory(id);
  return {
    ...brief(c),
    flags: clientFlags(c).map((f) => ({ text: f.text, level: f.level, reason: f.reason ?? "" })),
    errors: clientIncidents(id),
    earn: earnText(c, money), owner: c.owner_name, city: c.city, phone: c.phone, email: c.email,
    nextStepAt: c.next_step_at, needs: c.needs, myVision: c.my_vision, clientVision: c.client_vision, notes: c.notes,
    memory: mem?.text ?? "",
    ads: ads(id),
    crm: crm ? { leads: crm.leads, sales: crm.sales } : null,
    money: { received: money(cm?.received ?? 0), debt: cm?.debt ? money(cm.debt) : null },
    payments: listPayments({ clientId: id, open: true }).slice(0, 10).map((p) => ({ id: p.id, amount: money(p.amount), due: p.due_date, note: p.note })),
    // Нові поля для картки 19.12 (старі вище не чіпаємо — стара версія апки на телефоні їх читає)
    adsTab: adsTab(id),
    leadsTab: leadsTab(id),
    paid: listPayments({ clientId: id }).filter((p) => p.paid_at).sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? "")).slice(0, 8)
      .map((p) => ({ id: p.id, amount: money(p.amount), at: (p.paid_at ?? "").slice(0, 10), note: p.note })),
    progress: clientProgress(id),
    tasks: listTasks("all", id).map(taskJson),
    done: listTasks("done", id).slice(0, 8).map(taskJson),
    chat: listChat(id, 6).map((m) => ({ id: m.id, role: m.role, text: m.content.replace(/\s+/g, " ").slice(0, 220), at: m.created_at })),
    work: listWork(id, 15).map((w) => ({ id: w.id, at: w.done_at.slice(0, 10), what: w.what, result: w.result })),
  };
}
