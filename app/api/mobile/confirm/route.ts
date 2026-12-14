// «Підтверди» з iPhone: POST { id, op: "ok" | "skip" } — те саме, що кнопки на дашборді.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { getConfirm, setConfirmStatus } from "@/lib/repo/confirm";
import { applyConfirm } from "@/lib/taskLog";

export async function POST(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const b = (await req.json().catch(() => ({}))) as { id?: number; op?: string };
  const q = getConfirm(Number(b.id) || 0);
  if (!q || q.status !== "new") return NextResponse.json({ ok: true });
  if (b.op === "ok") applyConfirm(q);
  setConfirmStatus(q.id, b.op === "ok" ? "ok" : "skip");
  return NextResponse.json({ ok: true });
}
