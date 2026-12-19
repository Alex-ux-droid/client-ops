// «План» для iPhone: GET ?period=week|month|quarter&at=YYYY-MM-DD — проєкти з цілями і задачами на період;
// GET ?goals_for=<client_id, 0 = особисте> — відкриті поточні/майбутні цілі проєкту (для «У ціль…»).
// POST { op }: goal_add { client_id, period, at, title } · goal_edit { id, title?, done?, move? (+1 — на наступний період) }
// · goal_del { id } · task_add { goal_id, title } · task_goal { task_id, goal_id | null }.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { mobilePlan } from "@/lib/mobilePlan";
import { ymd } from "@/lib/dates";
import { activeGoals, addGoal, deleteGoal, getGoal, isDay, isPeriod, periodLabel, periodShift, setTaskGoal, updateGoal } from "@/lib/repo/planGoals";
import { createTask, getTask } from "@/lib/repo/tasks";
import { getClientRow } from "@/lib/repo/clients";

export const dynamic = "force-dynamic";
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const q = req.nextUrl.searchParams;
  if (q.has("goals_for")) {
    const cid = Number(q.get("goals_for")) > 0 ? Number(q.get("goals_for")) : null;
    return NextResponse.json({ goals: activeGoals(cid, ymd()).map((g) => ({ id: g.id, title: g.title, when: periodLabel(g.period, g.period_start) })) });
  }
  const period = isPeriod(q.get("period")) ? q.get("period") as "week" : "month";
  const at = q.get("at");
  return NextResponse.json(mobilePlan(period, isDay(at) ? at : undefined));
}

export async function POST(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const title = String(b.title ?? "").trim();
  const goal = Number(b.id ?? b.goal_id) > 0 ? getGoal(Number(b.id ?? b.goal_id)) : undefined;
  switch (b.op) {
    case "goal_add": {
      if (!title) return bad("Порожня назва цілі");
      if (!isPeriod(b.period)) return bad("Невідомий період");
      const cid = Number(b.client_id) > 0 ? Number(b.client_id) : null;
      if (cid && !getClientRow(cid)) return bad("Нема такого проєкту");
      const id = addGoal({ client_id: cid, period: b.period, period_start: isDay(b.at) ? b.at : ymd(), title });
      return NextResponse.json({ ok: true, id });
    }
    case "goal_edit": {
      if (!goal) return bad("Нема такої цілі");
      updateGoal(goal.id, {
        title: title || undefined,
        status: typeof b.done === "boolean" ? (b.done ? "done" : "open") : undefined,
        period_start: Number(b.move) ? periodShift(goal.period, goal.period_start, Number(b.move) > 0 ? 1 : -1) : undefined,
      });
      return NextResponse.json({ ok: true });
    }
    case "goal_del": {
      if (!goal) return bad("Нема такої цілі");
      deleteGoal(goal.id);
      return NextResponse.json({ ok: true });
    }
    case "task_add": {
      if (!goal) return bad("Нема такої цілі");
      if (!title) return bad("Порожня назва задачі");
      const id = createTask({ title: title.slice(0, 300), client_id: goal.client_id });
      setTaskGoal(id, goal.id);
      return NextResponse.json({ ok: true, id });
    }
    case "task_goal": {
      const tid = Number(b.task_id);
      if (!getTask(tid)) return bad("Нема такої задачі");
      const g = b.goal_id === null ? null : getGoal(Number(b.goal_id));
      if (b.goal_id !== null && !g) return bad("Нема такої цілі");
      setTaskGoal(tid, g ? g.id : null);
      return NextResponse.json({ ok: true });
    }
  }
  return bad("Невідома дія");
}
