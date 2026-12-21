// «Ще» в iPhone-додатку: каталог другорядних інструментів, кожен — окремий екран (/api/mobile/menu?tool=…).
// Без tool — короткий зміст каталогу (лічильники для рядків).
import { db } from "./db";
import { currency, money } from "./config";
import { ymd } from "./dates";
import { errorGroups } from "./incidentGroups";
import { backupInfo } from "./backup";
import { systemInfo } from "./system";
import { listChangelog } from "./repo/changelog";
import { listClients } from "./repo/clients";
import { CONFIRM_UA, pendingConfirms } from "./repo/confirm";
import { expensesByCurrency } from "./repo/expenses";
import { listPayments, moneyByClient, moneySummary } from "./repo/payments";
import { listProducts } from "./repo/products";
import { listWork } from "./repo/worklog";
import { openIncidentsByProduct } from "./repo/incidents";
import { logoSrc } from "./repo/logos";

const kyiv = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);

export function menuIndex() {
  const eg = (() => { try { return errorGroups(); } catch { return []; } })();
  const sys = systemInfo();
  return {
    confirms: pendingConfirms().length,
    errors: { critical: eg.filter((g) => g.level === "critical").length, action: eg.filter((g) => g.level === "action").length, watch: eg.filter((g) => g.level === "watch").length },
    debt: (() => { const m = moneySummary(ymd().slice(0, 7)); return m.overdue ? money(m.overdue) : null; })(),
    version: sys.commit, updated: sys.commitDate,
    backup: backupInfo().last || null, backupError: backupInfo().error || null,
    // Профіль: тиждень одним блоком (додано 19.12; старий додаток це поле ігнорує).
    // Профіль 21.12: «Мені винні» (дебіторка) одразу на екрані — сума, хто скільки і скільки днів; отримано за місяць. Лише додано.
    owed: (() => {
      const today = kyiv(), m = moneySummary(today.slice(0, 7));
      const debts = listPayments({ open: true }).filter((p) => p.due_date < today);
      const by = new Map<number, { clientId: number; client: string; sum: number; days: number }>();
      for (const p of debts) {
        const days = Math.round((Date.parse(today) - Date.parse(p.due_date)) / 86400_000);
        const x = by.get(p.client_id) ?? { clientId: p.client_id, client: p.client_name, sum: 0, days: 0 };
        x.sum += p.amount; x.days = Math.max(x.days, days); by.set(p.client_id, x);
      }
      const list = [...by.values()].sort((a, b) => b.sum - a.sum);
      const upcoming = listPayments({ open: true }).filter((p) => p.due_date >= today).reduce((a, p) => a + p.amount, 0);
      return {
        total: list.length ? money(list.reduce((a, x) => a + x.sum, 0)) : null,
        received: money(m.received), upcoming: upcoming ? money(upcoming) : null,
        list: list.slice(0, 6).map((x) => ({ clientId: x.clientId, client: x.client, amount: money(x.sum), days: x.days, logo: logoSrc("client", x.clientId) || null })),
      };
    })(),
    week: (() => { const p = menuTool("progress") as { days: { n: number }[]; week: number; prev: number; minutes: number }; return { done: p.week, prev: p.prev, minutes: p.minutes, days: p.days.slice(7).map((x) => x.n) }; })(),
  };
}

export function menuTool(tool: string) {
  switch (tool) {
    case "confirm":
      return { items: pendingConfirms().map((q) => ({ id: q.id, client: q.client_name, kind: CONFIRM_UA[q.kind] ?? q.kind, title: q.title, evidence: q.evidence.slice(0, 400) })) };
    case "errors":
      return { groups: errorGroups() };
    case "monitor": {
      const sys = systemInfo();
      const inc = openIncidentsByProduct();
      const last = new Map((db().prepare("SELECT product_id, MAX(occurred_at) at FROM product_events GROUP BY product_id").all() as { product_id: number; at: string }[]).map((r) => [r.product_id, r.at]));
      return {
        server: { commit: sys.commit, message: sys.commitMessage, updated: sys.commitDate, uptimeMin: sys.uptimeMin, dbKb: sys.dbKb, aiKey: sys.agent.hasKey, model: sys.agent.model },
        systems: listProducts().map((p) => ({ id: p.id, name: p.name, status: p.status, errors: inc.get(p.id) ?? 0, lastEvent: last.get(p.id) ?? p.last_event_at ?? null, url: p.prod_url || "" })),
      };
    }
    case "finance": {
      const month = ymd().slice(0, 7), today = kyiv();
      const m = moneySummary(month);
      let spent = 0;
      try { spent = expensesByCurrency(month)[currency()] ?? 0; } catch { /* ще нема витрат */ }
      const byClient = moneyByClient(month);
      const names = new Map(listClients().map((c) => [c.id, c.name]));
      const open = listPayments({ open: true });
      return {
        month: new Date().toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv", month: "long", year: "numeric" }),
        received: money(m.received), spent: money(spent), net: money(m.received - spent), debt: m.overdue ? money(m.overdue) : null,
        debts: open.filter((p) => p.due_date < today).map((p) => ({ id: p.id, clientId: p.client_id, client: p.client_name, amount: money(p.amount), days: Math.round((Date.parse(today) - Date.parse(p.due_date)) / 86400_000), logo: logoSrc("client", p.client_id) || null })),
        upcoming: open.filter((p) => p.due_date >= today).sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 15).map((p) => ({ id: p.id, clientId: p.client_id, client: p.client_name, amount: money(p.amount), due: p.due_date })),
        clients: [...byClient.entries()].filter(([, v]) => v.received > 0).sort((a, b) => b[1].received - a[1].received).map(([id, v]) => ({ id, name: names.get(id) ?? "", received: money(v.received) })),
      };
    }
    case "progress": {
      const days = db().prepare(`SELECT date(done_at, 'localtime') d, COUNT(*) n, SUM(spent_min) m FROM tasks WHERE status = 'done' AND done_at >= date('now', '-13 days') GROUP BY d`).all() as { d: string; n: number; m: number | null }[];
      const map = new Map(days.map((r) => [r.d, r]));
      const list = Array.from({ length: 14 }, (_, i) => { const d = ymd(new Date(Date.now() - (13 - i) * 86400_000)); return { d, n: map.get(d)?.n ?? 0, m: map.get(d)?.m ?? 0 }; });
      const week = list.slice(7).reduce((a, x) => a + x.n, 0), prev = list.slice(0, 7).reduce((a, x) => a + x.n, 0);
      const projects = db().prepare(`SELECT c.id, c.name, COUNT(*) n FROM tasks t JOIN clients c ON c.id = t.client_id WHERE t.status = 'done' AND t.done_at >= date('now', '-6 days') GROUP BY c.id ORDER BY n DESC LIMIT 10`).all() as { id: number; name: string; n: number }[];
      return { days: list, week, prev, minutes: list.slice(7).reduce((a, x) => a + x.m, 0), projects: projects.map((p) => ({ ...p, logo: logoSrc("client", p.id) || null })) };
    }
    case "history":
      return { items: listWork(undefined, 60).map((w) => ({ id: w.id, clientId: w.client_id, client: w.client_name, at: w.done_at.slice(0, 10), what: w.what, result: w.result })) };
    case "archive": {
      const archived = listClients().filter((c) => c.status === "archived").map((c) => ({ id: c.id, name: c.name, kind: c.kind || "client", logo: logoSrc("client", c.id) || null }));
      const tasks = db().prepare(`SELECT t.id, t.title, t.done_at, c.name client FROM tasks t LEFT JOIN clients c ON c.id = t.client_id WHERE t.status = 'done' AND t.done_at < date('now', '-6 days') ORDER BY t.done_at DESC LIMIT 60`).all() as { id: number; title: string; done_at: string; client: string | null }[];
      return { clients: archived, tasks };
    }
    case "backups": {
      const sys = systemInfo(), b = backupInfo();
      return { local: sys.backups, drive: { last: b.last || null, error: b.error || null, size: b.size ? Math.round(Number(b.size) / 1024) : null } };
    }
    case "version": {
      const sys = systemInfo();
      return { commit: sys.commit, message: sys.commitMessage, updated: sys.commitDate, migrations: sys.migrations.length, node: sys.node };
    }
    case "system": {
      // Профіль → «Система»: усе технічне одним екраном (помилки, сервер, бекап, оновлення, версія).
      const sys = systemInfo(), b = backupInfo();
      const eg = (() => { try { return errorGroups(); } catch { return []; } })();
      const last = listChangelog(1)[0];
      return {
        errors: { critical: eg.filter((g) => g.level === "critical").length, action: eg.filter((g) => g.level === "action").length, watch: eg.filter((g) => g.level === "watch").length },
        server: { uptimeMin: sys.uptimeMin, aiKey: sys.agent.hasKey, commit: sys.commit, updated: sys.commitDate },
        backup: { last: b.last || null, error: b.error || null },
        update: last ? { title: last.title, at: last.created_at } : null,
        // 21.12: що саме зламано, людськими словами (лише те, що потребує Сашу) — список зверху екрана «Система».
        problems: eg.filter((g) => g.level === "critical" || g.level === "action").slice(0, 8).map((g) => ({ key: g.key, system: g.system, cause: g.cause, critical: g.level === "critical" })),
        apps: (() => { const inc = openIncidentsByProduct(); const ps = listProducts(); return { total: ps.length, broken: ps.filter((p) => (inc.get(p.id) ?? 0) > 0).length }; })(),
      };
    }
    case "updates":
      return { items: listChangelog(40).map((c) => ({ id: c.id, title: c.title, body: c.body, at: c.created_at })) };
    default:
      return null;
  }
}

/** Старий формат (вкладка «Меню» до редизайну) — лишаю для сумісності. */
export function mobileMenu() {
  return { ...menuIndex(), confirms: menuTool("confirm")?.items ?? [], updates: (menuTool("updates")?.items ?? []).slice(0, 10) };
}
