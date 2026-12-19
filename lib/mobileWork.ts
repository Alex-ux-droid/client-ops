// Екран «Робота» в iPhone-додатку: що в роботі, черга з моїм порядком, що далі, що зроблено.
import { db } from "./db";
import { endOfWeek, ymd } from "./dates";
import { taskJson } from "./mobileDash";
import { getTask, visibleSql, type TaskRow } from "./repo/tasks";

const SELECT = `SELECT t.*, c.name AS client_name, c.kind AS client_kind,
  (SELECT COUNT(*) FROM task_items i WHERE i.task_id = t.id) AS items_total,
  (SELECT COUNT(*) FROM task_items i WHERE i.task_id = t.id AND i.done = 1) AS items_done,
  (SELECT COUNT(*) FROM task_links l WHERE l.task_id = t.id) AS links_count
  FROM tasks t LEFT JOIN clients c ON c.id = t.client_id`;
const PRIO = "CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END";
// Приховані автозадачі (тумблер «Задачі ставляться самі» вимкнений) — геть зі списків.
const rows = (sql: string, ...a: unknown[]) => db().prepare(sql.replace("t.client_id WHERE ", `t.client_id WHERE ${visibleSql()} AND `)).all(...a) as TaskRow[];

export function mobileWork() {
  const today = ymd(), eow = endOfWeek();
  const doing = rows(`${SELECT} WHERE t.status = 'doing' ORDER BY t.rank IS NULL, t.rank, t.due_date IS NULL, t.due_date`);
  // Черга: усе відкрите до кінця тижня + те, що я сам поставив у порядок (rank), навіть без дати.
  const queue = rows(`${SELECT} WHERE t.status = 'todo' AND t.waiting = 0 AND ((t.due_date IS NOT NULL AND t.due_date <= ?) OR t.rank IS NOT NULL)
    ORDER BY t.rank IS NULL, t.rank, t.due_date IS NULL, t.due_date, ${PRIO}, t.id`, eow);
  const later = rows(`${SELECT} WHERE t.status = 'todo' AND t.waiting = 0 AND t.rank IS NULL AND (t.due_date IS NULL OR t.due_date > ?)
    ORDER BY t.due_date IS NULL, t.due_date, ${PRIO}, t.id`, eow);
  const waiting = rows(`${SELECT} WHERE t.status = 'todo' AND t.waiting = 1 ORDER BY t.due_date IS NULL, t.due_date, t.id`);
  const done = rows(`${SELECT} WHERE t.status = 'done' AND t.done_at >= date('now','localtime','-6 days') ORDER BY t.done_at DESC LIMIT 80`);
  const doneToday = done.filter((t) => (t.done_at ?? "").slice(0, 10) >= today).length;
  // Групи для екрана «Задачі» (кожна задача рівно в одній): у роботі · сьогодні (з простроченими) · заплановані · без терміну · очікування · виконані.
  const open = [...queue, ...later];
  const groups = {
    doing: doing.map(taskJson),
    today: open.filter((t) => t.due_date && t.due_date <= today).map(taskJson),
    planned: open.filter((t) => t.due_date && t.due_date > today).map(taskJson),
    nodate: open.filter((t) => !t.due_date).map(taskJson),
    waiting: waiting.map(taskJson),
  };
  return { doing: doing.map(taskJson), queue: queue.map(taskJson), later: later.map(taskJson), waiting: waiting.map(taskJson), done: done.map((t) => ({ ...taskJson(t), doneAt: t.done_at })), doneToday, groups, today };
}

// Новий порядок черги: ids згори вниз.
export function setWorkOrder(ids: number[]) {
  const st = db().prepare("UPDATE tasks SET rank = ? WHERE id = ?");
  db().transaction(() => ids.forEach((id, i) => { if (getTask(id)) st.run(i + 1, id); }))();
}
