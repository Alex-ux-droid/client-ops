// Задачі для iPhone: GET ?view=focus|week|later|done або ?id= (деталі з кроками і посиланнями);
// POST { title, client_id?, due_date?, due_time? }; PATCH { id, status?, waiting?, title?, details?, due_date?, due_time? ("HH:MM" | null), priority?, client_id?, item?: { id, done } | { text } }.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { addTaskItems, createTask, getTask, listTasks, setTaskItem, setTaskStatus, setTaskWaiting, taskItems, taskLinks, updateTask, type TaskStatus } from "@/lib/repo/tasks";
import { taskJson } from "@/lib/mobileDash";
import { autoLogDone } from "@/lib/taskLog";
import { refreshTaskEvent } from "@/lib/taskCalendar";

export const dynamic = "force-dynamic";


export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (id > 0) {
    const t = getTask(id);
    if (!t) return NextResponse.json({ error: "Нема такої задачі" }, { status: 404 });
    return NextResponse.json({ task: detail(id) });
  }
  const v = req.nextUrl.searchParams.get("view") ?? "focus";
  const rows = v === "week" ? listTasks("week") : v === "later" ? listTasks("later") : v === "done" ? listTasks("done") : [...listTasks("overdue"), ...listTasks("today")];
  return NextResponse.json({ tasks: rows.map(taskJson) });
}

export async function POST(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const b = (await req.json().catch(() => ({}))) as { title?: string; client_id?: number; due_date?: string; due_time?: string; priority?: string };
  const title = String(b.title ?? "").trim().slice(0, 300);
  if (!title) return NextResponse.json({ error: "Порожня назва" }, { status: 400 });
  const due = /^\d{4}-\d{2}-\d{2}$/.test(String(b.due_date ?? "")) ? String(b.due_date) : null;
  const time = due && TIME.test(String(b.due_time ?? "")) ? String(b.due_time) : null;
  const id = createTask({ title, client_id: Number(b.client_id) > 0 ? Number(b.client_id) : null, due_date: due, due_time: time, priority: b.priority === "high" ? "high" : "normal" });
  return NextResponse.json({ task: taskJson(getTask(id)!) });
}

const detail = (id: number) => ({
  ...taskJson(getTask(id)!),
  steps: taskItems(id).map((x) => ({ id: x.id, text: x.text, done: !!x.done })),
  links: taskLinks(id).map((l) => ({ id: l.id, title: l.title || l.url, url: l.url })),
});
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function PATCH(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const b = (await req.json().catch(() => ({}))) as { id?: number; status?: string; title?: string; details?: string; due_date?: string | null; due_time?: string | null; priority?: string; client_id?: number | null; waiting?: boolean; item?: { id?: number; done?: boolean; text?: string } };
  const id = Number(b.id);
  if (!getTask(id)) return NextResponse.json({ error: "Нема такої задачі" }, { status: 400 });
  if (b.status !== undefined) {
    const status = String(b.status) as TaskStatus;
    if (!["todo", "doing", "done"].includes(status)) return NextResponse.json({ error: "Невідомий статус" }, { status: 400 });
    if (status === "done" && getTask(id)!.status !== "done") autoLogDone(id, "");
    setTaskStatus(id, status);
  }
  if (typeof b.waiting === "boolean") setTaskWaiting(id, b.waiting);
  const upd: Parameters<typeof updateTask>[1] = {};
  if (typeof b.title === "string" && b.title.trim()) upd.title = b.title.trim().slice(0, 300);
  if (typeof b.details === "string") upd.details = b.details.slice(0, 20000);
  if (b.due_date === null || (typeof b.due_date === "string" && DAY.test(b.due_date))) upd.due_date = b.due_date;
  if (b.due_time === null || (typeof b.due_time === "string" && TIME.test(b.due_time))) upd.due_time = b.due_time;
  if (b.priority && ["high", "normal", "low"].includes(b.priority)) upd.priority = b.priority as "high" | "normal" | "low";
  if (b.client_id === null || Number(b.client_id) > 0) upd.client_id = b.client_id === null ? null : Number(b.client_id);
  if (Object.keys(upd).length) updateTask(id, upd);
  if (upd.title || upd.due_date !== undefined || upd.due_time !== undefined || b.status !== undefined) await refreshTaskEvent(id, req.nextUrl.origin);
  if (b.item) {
    if (Number(b.item.id) > 0 && taskItems(id).some((x) => x.id === Number(b.item!.id))) setTaskItem(Number(b.item.id), { done: !!b.item.done });
    else if (b.item.text?.trim()) addTaskItems(id, [b.item.text.trim().slice(0, 300)]);
  }
  return NextResponse.json({ task: detail(id) });
}
