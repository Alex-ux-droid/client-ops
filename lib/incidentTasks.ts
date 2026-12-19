// Помилки програм → задачі (рішення Саші 15.12): що треба зробити йому — задача в потрібному проєкті;
// що Claude/система лагодить сама — нічого не показуємо, тільки журнал (Меню в iPhone-додатку).
import { db } from "./db";
import { plainError } from "./appErrorText";
import { stageOf } from "./autoFix";
import { autoOn } from "./agent/caps";
import { listIncidents, type Incident } from "./repo/incidents";
import { getSetting, setSetting } from "./repo/settings";
import { createTask, getTask, setTaskStatus } from "./repo/tasks";
import { kyivDay } from "./repo/meta";

const key = (id: number) => `inc.task.${id}`;

/** Перший клієнт/проєкт, до якого привʼязана програма (product_clients). */
export function clientOfProduct(productId: number): number | null {
  const r = db().prepare("SELECT client_id FROM product_clients WHERE product_id = ? ORDER BY rowid LIMIT 1").get(productId) as { client_id: number } | undefined;
  return r?.client_id ?? null;
}

export const incidentText = (i: Incident) => plainError(i.summary)?.title ?? i.summary.replace(/\s+/g, " ").slice(0, 90);

export function incidentTaskTick(): void {
  if (!autoOn("inc_tasks")) return;
  // Головний вимикач автозадач: нових не ставимо, але привʼязані старі нижче так само закриваються.
  if (autoOn("auto_tasks")) for (const i of listIncidents()) {
    const tid = Number(getSetting(key(i.id)) || 0);
    const st = stageOf(i);
    if (st === "you" && !tid) {
      const p = plainError(i.summary);
      // Одна технічна проблема — одна задача: та сама система і причина вже мають відкриту задачу → привʼязуємо до неї.
      const title = `${i.product_name}: ${incidentText(i)}`.slice(0, 160);
      const same = db().prepare("SELECT id FROM tasks WHERE title = ? AND status != 'done' LIMIT 1").get(title) as { id: number } | undefined;
      if (same) { setSetting(key(i.id), String(same.id)); continue; }
      const id = createTask({
        title,
        client_id: clientOfProduct(i.product_id),
        details: [p?.impact, p?.action ? `Що зробити: ${p.action}` : "", i.fix_note ? `Нотатка: ${i.fix_note}` : "", `Помилка: ${i.summary.slice(0, 400)}`].filter(Boolean).join("\n\n"),
        priority: "high", due_date: kyivDay(0), auto: true,
      });
      setSetting(key(i.id), String(id));
    }
  }
  // Помилка пішла (виправили / минула сама) → задача теж закрита.
  const linked = db().prepare("SELECT key, value FROM settings WHERE key LIKE 'inc.task.%'").all() as { key: string; value: string }[];
  const stillOpen = new Set<string>();
  for (const r of linked) {
    const inc = db().prepare("SELECT status FROM incidents WHERE id = ?").get(Number(r.key.slice(9))) as { status: string } | undefined;
    if (inc && inc.status !== "fixed") stillOpen.add(r.value);
  }
  for (const r of linked) {
    const t = getTask(Number(r.value));
    if (t && t.status !== "done" && !stillOpen.has(r.value)) setTaskStatus(t.id, "done");
  }
}

/** Помилки по проєкту (для картки): відкриті, з тим, хто їх робить. */
export function clientIncidents(clientId: number) {
  const pids = new Set((db().prepare("SELECT product_id FROM product_clients WHERE client_id = ?").all(clientId) as { product_id: number }[]).map((r) => r.product_id));
  return listIncidents().filter((i) => pids.has(i.product_id) && i.status !== "fixed")
    .map((i) => ({ id: i.id, text: incidentText(i), app: i.product_name, who: stageOf(i) === "you" ? "you" : "auto" }));
}
