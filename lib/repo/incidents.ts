// Інциденти: помилки програм (app.error), згруповані за причиною. Статуси: open → working → fixed; повтор після fixed — знову open.
import { db } from "../db";
import { errSig } from "../appErrorText";
import { getSetting, setSetting } from "./settings";

export type IncStatus = "open" | "working" | "fixed";
export type Incident = {
  id: number; product_id: number; product_name: string; sig: string; summary: string; status: IncStatus;
  hits: number; events: number; first_at: string; last_at: string; status_at: string; fixed_at: string | null; reopened: number;
  read_at: string | null; issue_url: string | null; issue_at: string | null; fix_note: string | null; needs_owner: number;
  cost_usd: number | null; cost_tokens: number | null; cost_min: number | null; big: number;
};
export const INC_STATUS: Record<IncStatus, string> = { open: "Нова", working: "Claude лагодить", fixed: "Виправлено" };

const now = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const clean = (s: string) => s.replace(/\s*—\s*×\d+\s*$/, "").slice(0, 300);
const timesOf = (s: string) => Math.max(1, Number(s.match(/×(\d+)\s*$/)?.[1] ?? 1));

// Записати подію помилки. new — вперше, back — повернулась після «виправлено», repeat — вже відома відкрита
export function recordIncident(productId: number, summary: string, at = now()): { kind: "new" | "back" | "repeat"; inc: Incident } {
  const sig = errSig(summary), n = timesOf(summary);
  const ex = db().prepare("SELECT * FROM incidents WHERE product_id = ? AND sig = ?").get(productId, sig) as Incident | undefined;
  let kind: "new" | "back" | "repeat" = "repeat";
  if (!ex) {
    db().prepare("INSERT INTO incidents (product_id, sig, summary, hits, events, first_at, last_at, status_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)").run(productId, sig, clean(summary), n, at, at, at);
    kind = "new";
  } else if (ex.status === "fixed" && at > (ex.fixed_at ?? "")) {
    db().prepare("UPDATE incidents SET status = 'open', status_at = ?, reopened = reopened + 1, read_at = NULL, issue_url = NULL, issue_at = NULL, fix_note = NULL, needs_owner = 0, hits = hits + ?, events = events + 1, last_at = max(last_at, ?), summary = ? WHERE id = ?").run(at, n, at, clean(summary), ex.id);
    kind = "back";
  } else {
    db().prepare("UPDATE incidents SET hits = hits + ?, events = events + 1, last_at = max(last_at, ?), summary = ? WHERE id = ?").run(n, at, clean(summary), ex.id);
  }
  return { kind, inc: getIncident(productId, sig)! };
}
const SELECT = "SELECT i.*, p.name product_name FROM incidents i JOIN products p ON p.id = i.product_id";
const getIncident = (productId: number, sig: string) => db().prepare(`${SELECT} WHERE i.product_id = ? AND i.sig = ?`).get(productId, sig) as Incident | undefined;

// На екрані — усе непрочитане; архів — прочитане за N днів
export function listIncidents(): Incident[] {
  return db().prepare(`${SELECT} WHERE i.read_at IS NULL ORDER BY i.status = 'fixed', i.last_at DESC`).all() as Incident[];
}
export function archivedIncidents(days = 30): Incident[] {
  return db().prepare(`${SELECT} WHERE i.read_at >= datetime('now', ?) ORDER BY i.read_at DESC LIMIT 200`).all(`-${days} days`) as Incident[];
}
// «Прочитав»: картка в архів; якщо ще не виправлено — вважаємо розібраним (повтор відкриє знову)
export function readIncident(id: number): void {
  db().prepare("UPDATE incidents SET read_at = ?, fixed_at = CASE WHEN status != 'fixed' THEN ? ELSE fixed_at END, status_at = CASE WHEN status != 'fixed' THEN ? ELSE status_at END, status = 'fixed' WHERE id = ?").run(now(), now(), now(), id);
}
export function readAllFixed(productId: number): void {
  db().prepare("UPDATE incidents SET read_at = ? WHERE product_id = ? AND status = 'fixed' AND read_at IS NULL").run(now(), productId);
}
// Автолагодження: задачу на GitHub створено → «Claude лагодить»
export function setIncidentIssue(ids: number[], url: string): void {
  const st = db().prepare("UPDATE incidents SET status = 'working', status_at = ?, issue_url = ?, issue_at = ? WHERE id = ? AND status != 'fixed'");
  db().transaction(() => { for (const id of ids) st.run(now(), url, now(), id); })();
}
export const pendingIncidents = () => db().prepare(`${SELECT} WHERE i.status IN ('open', 'working') AND i.issue_url IS NULL AND i.read_at IS NULL`).all() as Incident[];
export const workingIncidents = () => db().prepare(`${SELECT} WHERE i.status = 'working' AND i.issue_url IS NOT NULL`).all() as Incident[];
// Тиждень по програмі: усі, що спрацьовували за 7 днів, і в якому вони стані
export function weekIncidents(): Incident[] {
  return db().prepare(`${SELECT} WHERE i.last_at >= datetime('now', '-7 days') OR i.status != 'fixed'`).all() as Incident[];
}

// Результат від Claude: вирішено (fixed + текст) або потрібен власник (лишається, але йде у «Від тебе»)
export function setIncidentResult(id: number, r: { fixed: boolean; owner: boolean; note: string; big?: boolean; cost?: { usd: number; tokens: number; min: number } }): void {
  if (r.cost) db().prepare("UPDATE incidents SET cost_usd = ?, cost_tokens = ?, cost_min = ? WHERE id = ?").run(r.cost.usd, r.cost.tokens, r.cost.min, id);
  if (r.big) db().prepare("UPDATE incidents SET big = 1 WHERE id = ?").run(id);
  if (r.fixed) db().prepare("UPDATE incidents SET status = 'fixed', status_at = ?, fixed_at = ?, fix_note = ?, needs_owner = 0 WHERE id = ?").run(now(), now(), r.note || null, id);
  else db().prepare("UPDATE incidents SET needs_owner = ?, fix_note = COALESCE(?, fix_note) WHERE id = ?").run(r.owner ? 1 : 0, r.note || null, id);
}

export function setIncidentStatus(id: number, status: IncStatus): void {
  db().prepare("UPDATE incidents SET status = ?, status_at = ?, fixed_at = CASE WHEN ? = 'fixed' THEN ? ELSE fixed_at END WHERE id = ?").run(status, now(), status, now(), id);
}
// «Розібрано» по програмі: усе відкрите — виправлено
export function fixAllIncidents(productId: number): void {
  db().prepare("UPDATE incidents SET status = 'fixed', status_at = ?, fixed_at = ? WHERE product_id = ? AND status != 'fixed'").run(now(), now(), productId);
}
export const openIncidentCount = () => (db().prepare("SELECT COUNT(*) n FROM incidents WHERE status != 'fixed'").get() as { n: number }).n;
export function openIncidentsByProduct(): Map<number, number> {
  const rows = db().prepare("SELECT product_id, COUNT(*) n FROM incidents WHERE status != 'fixed' GROUP BY product_id").all() as { product_id: number; n: number }[];
  return new Map(rows.map((r) => [r.product_id, r.n]));
}
// Скільки спрацювань за останні N годин (з подій, а не з лічильника — лічильник за весь час)
export function recentHits(hours = 24): Map<string, number> {
  const rows = db().prepare("SELECT product_id, summary FROM product_events WHERE event = 'app.error' AND received_at >= datetime('now', ?)").all(`-${hours} hours`) as { product_id: number; summary: string }[];
  const m = new Map<string, number>();
  for (const r of rows) { const k = `${r.product_id}:${errSig(r.summary)}`; m.set(k, (m.get(k) ?? 0) + timesOf(r.summary)); }
  return m;
}

// Разовий перенос: помилки після останнього «Розібрано» (або за 7 днів) стають відкритими інцидентами, без Telegram
export function backfillIncidents(): void {
  if (getSetting("incidents.backfill") === "1") return;
  const ps = db().prepare("SELECT id FROM products").all() as { id: number }[];
  const tx = db().transaction(() => {
    for (const p of ps) {
      const since = getSetting(`app.fixed_at.${p.id}`) || new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19).replace("T", " ");
      const ev = db().prepare("SELECT summary, received_at FROM product_events WHERE product_id = ? AND event = 'app.error' AND received_at > ? ORDER BY received_at").all(p.id, since) as { summary: string; received_at: string }[];
      for (const e of ev) recordIncident(p.id, e.summary, e.received_at);
    }
    setSetting("incidents.backfill", "1");
  });
  tx();
}
// Відкриті проблеми в програмах клієнта (через «Проєкти» → клієнти програми)
export function openIncidentsByClient(): Map<number, number> {
  const rows = db().prepare("SELECT pc.client_id, COUNT(*) n FROM incidents i JOIN product_clients pc ON pc.product_id = i.product_id WHERE i.status != 'fixed' GROUP BY pc.client_id").all() as { client_id: number; n: number }[];
  return new Map(rows.map((r) => [r.client_id, r.n]));
}

// Датчик тиші: канал ожив → його відкрите «Канал мовчить» вирішено
export function closeSilence(productId: number, label: string): boolean {
  const r = db().prepare("UPDATE incidents SET status = 'fixed', status_at = ?, fixed_at = ?, fix_note = 'Канал ожив сам', needs_owner = 0 WHERE product_id = ? AND status != 'fixed' AND summary LIKE ?").run(now(), now(), productId, `%Канал мовчить: ${label} —%`);
  return r.changes > 0;
}
