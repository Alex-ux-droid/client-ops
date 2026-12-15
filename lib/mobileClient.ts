// Клієнти для iPhone-додатку: список (/api/mobile/clients) і картка (/api/mobile/clients/[id]).
// Ті самі джерела, що й веб-хаб клієнта: прапорці, ★ метрика, Meta, CRM, гроші, задачі, історія, памʼять.
import { crmStats } from "./crm";
import { money } from "./config";
import { ymd } from "./dates";
import { taskJson } from "./mobileDash";
import { getClientMemory } from "./repo/clientMemory";
import { clientIncidents } from "./incidentTasks";
import { clientFlags, earnText, getClientRow, listClients, type ClientRow } from "./repo/clients";
import { getCrmLink } from "./repo/crm";
import { accountsForClient, kyivDay, totals as metaTotals } from "./repo/meta";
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

const brief = (c: ClientRow) => {
  const flags = clientFlags(c);
  return {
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
    progress: clientProgress(id),
    tasks: listTasks("all", id).map(taskJson),
    done: listTasks("done", id).slice(0, 8).map(taskJson),
    chat: listChat(id, 6).map((m) => ({ id: m.id, role: m.role, text: m.content.replace(/\s+/g, " ").slice(0, 220), at: m.created_at })),
    work: listWork(id, 15).map((w) => ({ id: w.id, at: w.done_at.slice(0, 10), what: w.what, result: w.result })),
  };
}
