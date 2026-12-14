// Задачі для iPhone: GET ?view=focus|week|later|done; POST { title, client_id?, due_date? }; PATCH { id, status }.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { createTask, getTask, listTasks, setTaskStatus, type TaskStatus } from "@/lib/repo/tasks";
import { taskJson } from "@/lib/mobileDash";
import { autoLogDone } from "@/lib/taskLog";

export const dynamic = "force-dynamic";


export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const v = req.nextUrl.searchParams.get("view") ?? "focus";
  const rows = v === "week" ? listTasks("week") : v === "later" ? listTasks("later") : v === "done" ? listTasks("done") : [...listTasks("overdue"), ...listTasks("today")];
  return NextResponse.json({ tasks: rows.map(taskJson) });
}

export async function POST(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const b = (await req.json().catch(() => ({}))) as { title?: string; client_id?: number; due_date?: string };
  const title = String(b.title ?? "").trim().slice(0, 300);
  if (!title) return NextResponse.json({ error: "Порожня назва" }, { status: 400 });
  const due = /^\d{4}-\d{2}-\d{2}$/.test(String(b.due_date ?? "")) ? String(b.due_date) : null;
  const id = createTask({ title, client_id: Number(b.client_id) > 0 ? Number(b.client_id) : null, due_date: due });
  return NextResponse.json({ task: taskJson(getTask(id)!) });
}

export async function PATCH(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const b = (await req.json().catch(() => ({}))) as { id?: number; status?: string };
  const id = Number(b.id), status = String(b.status) as TaskStatus;
  if (!getTask(id) || !["todo", "doing", "done"].includes(status)) return NextResponse.json({ error: "Нема такої задачі" }, { status: 400 });
  if (status === "done") autoLogDone(id, "");
  setTaskStatus(id, status);
  return NextResponse.json({ task: taskJson(getTask(id)!) });
}
