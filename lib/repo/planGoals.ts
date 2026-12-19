// Цілі на період («План» в iPhone-додатку): проєкт (або особисте) × тиждень / місяць / квартал. Задачі прив'язуються tasks.goal_id.
import { db } from "../db";

export type GoalPeriod = "week" | "month" | "quarter";
export const GOAL_PERIODS: GoalPeriod[] = ["week", "month", "quarter"];
export type Goal = {
  id: number; client_id: number | null; period: GoalPeriod; period_start: string; title: string;
  status: "open" | "done"; position: number | null; created_at: string; done_at: string | null;
  client_name?: string | null; client_kind?: string | null; tasks_total?: number; tasks_done?: number;
};

const SELECT = `SELECT g.*, c.name AS client_name, c.kind AS client_kind,
  (SELECT COUNT(*) FROM tasks t WHERE t.goal_id = g.id) AS tasks_total,
  (SELECT COUNT(*) FROM tasks t WHERE t.goal_id = g.id AND t.status = 'done') AS tasks_done
  FROM plan_goals g LEFT JOIN clients c ON c.id = g.client_id`;
const ORDER = "ORDER BY g.position IS NULL, g.position, g.id";

// ---------- Дати періодів (YYYY-MM-DD, без часових поясів: рахуємо в UTC від рядка) ----------
const d = (s: string) => new Date(s + "T00:00:00Z");
const s = (x: Date) => x.toISOString().slice(0, 10);
const plusDays = (day: string, n: number) => { const x = d(day); x.setUTCDate(x.getUTCDate() + n); return s(x); };

/** Перший день періоду, у який потрапляє day. */
export function periodStart(period: GoalPeriod, day: string): string {
  const x = d(day);
  if (period === "week") return plusDays(day, -((x.getUTCDay() + 6) % 7));
  const m = period === "quarter" ? Math.floor(x.getUTCMonth() / 3) * 3 : x.getUTCMonth();
  return s(new Date(Date.UTC(x.getUTCFullYear(), m, 1)));
}
/** Останній день періоду. */
export function periodEnd(period: GoalPeriod, start: string): string {
  if (period === "week") return plusDays(start, 6);
  const x = d(start);
  return s(new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + (period === "quarter" ? 3 : 1), 0)));
}
/** Зсув на n періодів (n = 1 — наступний). */
export function periodShift(period: GoalPeriod, start: string, n: number): string {
  if (period === "week") return plusDays(start, 7 * n);
  const x = d(start);
  return s(new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + n * (period === "quarter" ? 3 : 1), 1)));
}
const MONTHS = ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"];
const MON = ["січ", "лют", "бер", "квіт", "трав", "черв", "лип", "серп", "вер", "жовт", "лист", "груд"];
/** Назва періоду: «15–21 груд», «Грудень 2026», «I квартал 2027». */
export function periodLabel(period: GoalPeriod, start: string): string {
  const x = d(start);
  if (period === "month") return `${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}`;
  if (period === "quarter") return `${["I", "II", "III", "IV"][Math.floor(x.getUTCMonth() / 3)]} квартал ${x.getUTCFullYear()}`;
  const e = d(periodEnd("week", start));
  return x.getUTCMonth() === e.getUTCMonth()
    ? `${x.getUTCDate()}–${e.getUTCDate()} ${MON[e.getUTCMonth()]}`
    : `${x.getUTCDate()} ${MON[x.getUTCMonth()]} – ${e.getUTCDate()} ${MON[e.getUTCMonth()]}`;
}
export const isPeriod = (p: unknown): p is GoalPeriod => GOAL_PERIODS.includes(p as GoalPeriod);
export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

// ---------- Доступ ----------
/** Цілі, чий період починається в [from, to]; periods — які типи брати. */
export function listGoals(from: string, to: string, periods: GoalPeriod[] = GOAL_PERIODS, clientId?: number | null): Goal[] {
  const where = [`g.period_start BETWEEN ? AND ?`, `g.period IN (${periods.map(() => "?").join(",")})`];
  const args: unknown[] = [from, to, ...periods];
  if (clientId !== undefined) { where.push(clientId === null ? "g.client_id IS NULL" : "g.client_id = ?"); if (clientId !== null) args.push(clientId); }
  return db().prepare(`${SELECT} WHERE ${where.join(" AND ")} ${ORDER}`).all(...args) as Goal[];
}
/** Відкриті цілі проєкту, які ще не скінчились (для «У ціль…»). */
export function activeGoals(clientId: number | null, today: string): Goal[] {
  return (db().prepare(`${SELECT} WHERE g.status = 'open' AND ${clientId === null ? "g.client_id IS NULL" : "g.client_id = ?"} ${ORDER}`)
    .all(...(clientId === null ? [] : [clientId])) as Goal[]).filter((g) => periodEnd(g.period, g.period_start) >= today);
}
export const getGoal = (id: number) => db().prepare(`${SELECT} WHERE g.id = ?`).get(id) as Goal | undefined;

export function addGoal(input: { client_id: number | null; period: GoalPeriod; period_start: string; title: string }): number {
  const start = periodStart(input.period, input.period_start);
  return Number(db().prepare("INSERT INTO plan_goals (client_id, period, period_start, title) VALUES (?, ?, ?, ?)")
    .run(input.client_id, input.period, start, input.title.trim().slice(0, 200)).lastInsertRowid);
}
export function updateGoal(id: number, input: { title?: string; status?: "open" | "done"; period?: GoalPeriod; period_start?: string; client_id?: number | null }) {
  const g = getGoal(id);
  if (!g) return;
  const period = input.period ?? g.period;
  const next = {
    title: input.title?.trim() ? input.title.trim().slice(0, 200) : g.title,
    status: input.status ?? g.status,
    period, period_start: periodStart(period, input.period_start ?? g.period_start),
    client_id: input.client_id !== undefined ? input.client_id : g.client_id,
  };
  db().prepare(`UPDATE plan_goals SET title = @title, status = @status, period = @period, period_start = @period_start, client_id = @client_id,
    done_at = CASE WHEN @status = 'done' THEN COALESCE(done_at, datetime('now')) ELSE NULL END WHERE id = @id`).run({ ...next, id });
}
/** Видалити ціль; її задачі лишаються (без цілі). */
export function deleteGoal(id: number) {
  db().transaction(() => {
    db().prepare("UPDATE tasks SET goal_id = NULL WHERE goal_id = ?").run(id);
    db().prepare("DELETE FROM plan_goals WHERE id = ?").run(id);
  })();
}
export function setTaskGoal(taskId: number, goalId: number | null) {
  db().prepare("UPDATE tasks SET goal_id = ? WHERE id = ?").run(goalId, taskId);
}
