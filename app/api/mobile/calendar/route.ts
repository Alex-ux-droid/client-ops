// Календар для iPhone: GET ?from=YYYY-MM-DD&to=YYYY-MM-DD → задачі з датою в цьому проміжку (до 140 днів: Календар тягне 3 місяці одразу — для плавного гортання), з часом (time) або без.
// Перенести задачу — PATCH /api/mobile/tasks { id, due_date, due_time }.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { listTasksBetween } from "@/lib/repo/tasks";
import { taskJson } from "@/lib/mobileDash";

export const dynamic = "force-dynamic";
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const from = req.nextUrl.searchParams.get("from") ?? "";
  const to = req.nextUrl.searchParams.get("to") ?? "";
  if (!DAY.test(from) || !DAY.test(to) || to < from) return NextResponse.json({ error: "Потрібні from і to (YYYY-MM-DD)" }, { status: 400 });
  if ((Date.parse(to) - Date.parse(from)) / 86400_000 > 140) return NextResponse.json({ error: "Проміжок до 140 днів" }, { status: 400 });
  return NextResponse.json({ from, to, tasks: listTasksBetween(from, to).map(taskJson) });
}
