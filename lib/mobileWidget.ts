// Віджет iPhone на головному екрані (як у TickTick): зліва місяць, справа задачі на сьогодні.
// Віджет сам тягне це раз на ~15 хв ключем пристрою (GET /api/mobile/widget). Формат лише доповнювати — старі віджети читають ті самі поля.
import { db } from "./db";
import { visibleSql } from "./repo/tasks";

type Row = { id: number; title: string; status: string; priority: string; due_date: string | null; due_time: string | null; client_name: string | null };

const kyiv = (d = new Date()) => d.toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);

export function mobileWidget(monthArg?: string | null) {
  const today = kyiv();
  const month = /^\d{4}-\d{2}$/.test(monthArg ?? "") ? monthArg! : today.slice(0, 7);
  const q = (sql: string, ...a: unknown[]) => db().prepare(sql).all(...a) as Row[];
  const SELECT = `SELECT t.id, t.title, t.status, t.priority, t.due_date, t.due_time, c.name AS client_name FROM tasks t LEFT JOIN clients c ON c.id = t.client_id`;

  // Сьогодні: що в роботі + відкриті з терміном сьогодні або раніше (прострочені), без «очікування».
  const open = q(`${SELECT} WHERE t.status IN ('todo','doing') AND t.waiting = 0 AND ${visibleSql()} AND (t.status = 'doing' OR (t.due_date IS NOT NULL AND t.due_date <= ?))
    ORDER BY t.status = 'doing' DESC, t.due_date < ? DESC, t.due_time IS NULL, t.due_time, CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.rank IS NULL, t.rank, t.id`, today, today);
  // done_at — UTC (datetime('now')), день рахуємо за Києвом.
  const doneToday = (db().prepare(`SELECT done_at FROM tasks WHERE status = 'done' AND done_at >= datetime('now', '-2 days')`).all() as { done_at: string }[])
    .filter((r) => kyiv(new Date(r.done_at.replace(" ", "T") + "Z")) === today).length;

  // Мітки в календарі: скільки відкритих задач на кожен день місяця (минулі дні з відкритими = прострочено).
  const days: Record<string, { n: number; late: boolean }> = {};
  for (const r of db().prepare(`SELECT t.due_date AS d, COUNT(*) AS n FROM tasks t WHERE t.status IN ('todo','doing') AND ${visibleSql()} AND t.due_date LIKE ? GROUP BY t.due_date`).all(`${month}-%`) as { d: string; n: number }[]) {
    days[r.d.slice(8, 10).replace(/^0/, "")] = { n: r.n, late: r.d < today };
  }

  return {
    today, month,
    tasks: open.slice(0, 12).map((t) => ({
      id: t.id, title: t.title, time: t.due_time || null, client: t.client_name || null,
      doing: t.status === "doing", late: !!t.due_date && t.due_date < today, high: t.priority === "high",
    })),
    total: open.length, done: doneToday, days,
  };
}
