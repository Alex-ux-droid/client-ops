// Вкладка «Меню» в iPhone-додатку: все другорядне — здоровʼя системи, «Підтверди», помилки, журнал (що полагоджено само), оновлення.
import { db } from "./db";
import { stageOf } from "./autoFix";
import { incidentText } from "./incidentTasks";
import { systemInfo } from "./system";
import { listChangelog } from "./repo/changelog";
import { CONFIRM_UA, pendingConfirms } from "./repo/confirm";
import { listIncidents, type Incident } from "./repo/incidents";

const WHO = { you: "треба тобі — є задача", claude: "Claude лагодить", new: "Claude візьме", self: "мине само", fixed: "виправлено" } as const;

export function mobileMenu() {
  const sys = systemInfo();
  const open = listIncidents().filter((i) => i.status !== "fixed");
  const fixed = db().prepare(`SELECT i.*, p.name AS product_name FROM incidents i JOIN products p ON p.id = i.product_id
    WHERE i.status = 'fixed' AND i.fixed_at >= datetime('now', '-14 days') ORDER BY i.fixed_at DESC LIMIT 30`).all() as Incident[];
  const confirms = pendingConfirms();
  const backup = sys.backups[0]?.name.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
  return {
    health: {
      ok: !open.some((i) => stageOf(i) === "you"),
      version: sys.commit, updated: sys.commitDate, backup, errorsOpen: open.length,
      agent: sys.agent.hasKey,
    },
    confirms: confirms.map((q) => ({ id: q.id, client: q.client_name, kind: CONFIRM_UA[q.kind] ?? q.kind, title: q.title, evidence: q.evidence.slice(0, 400) })),
    errors: open.map((i) => ({ id: i.id, text: incidentText(i), app: i.product_name, who: WHO[stageOf(i)] })),
    journal: fixed.map((i) => ({ id: i.id, text: incidentText(i), app: i.product_name, note: i.fix_note ?? "", at: i.fixed_at })),
    updates: listChangelog(10).map((c) => ({ id: c.id, title: c.title, body: c.body, at: c.created_at })),
  };
}
