// «План» в iPhone-додатку (19.12, Саша): тиждень / місяць / квартал → проєкти → цілі на період → задачі цілі.
// Задачі без цілі, що припадають на період (дата в межах; для поточного — ще й прострочене і без дати), — «Без цілі».
import { db } from "./db";
import { ymd } from "./dates";
import { taskJson } from "./mobileDash";
import { listClients } from "./repo/clients";
import { logoSrc } from "./repo/logos";
import { listGoals, periodEnd, periodLabel, periodShift, periodStart, type Goal, type GoalPeriod } from "./repo/planGoals";
import { visibleSql, type TaskRow } from "./repo/tasks";

const SELECT = `SELECT t.*, c.name AS client_name, c.kind AS client_kind,
  (SELECT COUNT(*) FROM task_items i WHERE i.task_id = t.id) AS items_total,
  (SELECT COUNT(*) FROM task_items i WHERE i.task_id = t.id AND i.done = 1) AS items_done,
  (SELECT COUNT(*) FROM task_links l WHERE l.task_id = t.id) AS links_count
  FROM tasks t LEFT JOIN clients c ON c.id = t.client_id`;
const ORDER = "ORDER BY t.status = 'done', t.status != 'doing', t.rank IS NULL, t.rank, t.due_date IS NULL, t.due_date, CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.id";
const rows = (sql: string, ...a: unknown[]) => db().prepare(sql).all(...a) as TaskRow[];

/** Менші цілі всередині періоду теж видно: у місяці — тижневі, у кварталі — місячні й тижневі. */
const INNER: Record<GoalPeriod, GoalPeriod[]> = { week: ["week"], month: ["month", "week"], quarter: ["quarter", "month", "week"] };

const goalJson = (g: Goal, view: GoalPeriod, tasks: TaskRow[]) => ({
  id: g.id, title: g.title, done: g.status === "done", period: g.period, start: g.period_start,
  // Для меншої цілі в більшому періоді — підпис, коли вона: «тиждень 15–21 груд», «Січень 2027».
  when: g.period === view ? null : `${g.period === "week" ? "тиждень " : ""}${periodLabel(g.period, g.period_start)}`,
  total: tasks.length, closed: tasks.filter((t) => t.status === "done").length,
  tasks: tasks.map(taskJson),
});

export function mobilePlan(period: GoalPeriod, at?: string) {
  const today = ymd();
  const start = periodStart(period, at ?? today), end = periodEnd(period, start);
  const current = start <= today && today <= end;

  const goals = listGoals(start, end, INNER[period]);
  const goalTasks = goals.length
    ? rows(`${SELECT} WHERE t.goal_id IN (${goals.map(() => "?").join(",")}) ${ORDER}`, ...goals.map((g) => g.id)) : [];
  // Без цілі: відкриті з датою в періоді (поточний — плюс прострочені і без дати) + закриті в цьому періоді.
  const loose = rows(`${SELECT} WHERE t.goal_id IS NULL AND ${visibleSql()} AND (
      (t.status != 'done' AND (t.due_date BETWEEN @start AND @end ${current ? "OR t.due_date < @start OR t.due_date IS NULL" : ""}))
      OR (t.status = 'done' AND date(t.done_at, 'localtime') BETWEEN @start AND @end)
    ) ${ORDER} LIMIT 600`, { start, end });

  const clients = listClients().filter((c) => !c.deleted_at);
  const byId = new Map(clients.map((c) => [c.id, c]));
  type P = { id: number | null; name: string; kind: string; logo: string | null; goals: ReturnType<typeof goalJson>[]; loose: ReturnType<typeof taskJson>[] };
  const projects = new Map<string, P>();
  const proj = (cid: number | null) => {
    const k = String(cid ?? 0);
    if (!projects.has(k)) {
      const c = cid ? byId.get(cid) : null;
      projects.set(k, { id: cid, name: c?.name ?? "Особисте", kind: cid ? c?.kind || "client" : "personal", logo: cid ? logoSrc("client", cid) || null : null, goals: [], loose: [] });
    }
    return projects.get(k)!;
  };
  for (const g of goals) proj(g.client_id).goals.push(goalJson(g, period, goalTasks.filter((t) => t.goal_id === g.id)));
  for (const t of loose) proj(t.client_id).loose.push(taskJson(t));

  // Порядок: спершу ті, де є цілі, далі за категорією (клієнти, партнери, свої, особисте) і назвою.
  const KIND = ["client", "partner", "own_product", "personal"];
  const list = [...projects.values()].sort((a, b) =>
    Number(!a.goals.length) - Number(!b.goals.length) || KIND.indexOf(a.kind) - KIND.indexOf(b.kind) || a.name.localeCompare(b.name, "uk"));

  const allGoals = list.flatMap((p) => p.goals);
  return {
    period, start, end, today, current, label: periodLabel(period, start),
    prev: periodShift(period, start, -1), next: periodShift(period, start, 1),
    stats: { goals: allGoals.length, goalsDone: allGoals.filter((g) => g.done).length,
      open: list.reduce((n, p) => n + p.loose.filter((t) => t.status !== "done").length + p.goals.reduce((m, g) => m + g.total - g.closed, 0), 0) },
    projects: list,
    // Для вибору проєкту при новій цілі.
    all: [{ id: null, name: "Особисте", kind: "personal" }, ...clients.filter((c) => c.status !== "archived").map((c) => ({ id: c.id, name: c.name, kind: c.kind || "client" }))],
  };
}
