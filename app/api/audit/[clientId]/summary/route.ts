// «Підсумок від Джері» (≈2–5 центів). POST → summary; POST { tasks: string[] } у /summary?make=tasks → задачі клієнту.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { auditSummary } from "@/lib/auditSummary";
import { LlmJsonError, llmErrorText } from "@/lib/llmJson";
import { latestAudit } from "@/lib/repo/audits";
import { createTask } from "@/lib/repo/tasks";
import { logError } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function POST(req: NextRequest, { params }: { params: Promise<{ clientId: string }> }) {
  if (!mobileAuthed(req)) return noAuth();
  const cid = Number((await params).clientId);
  const a = latestAudit(cid);
  if (!a) return NextResponse.json({ error: "Спершу заповни аудит" }, { status: 400 });
  if (req.nextUrl.searchParams.get("make") === "tasks") {
    const b = (await req.json().catch(() => ({}))) as { tasks?: unknown };
    const titles = (Array.isArray(b.tasks) ? b.tasks : a.summary?.tasks ?? []).map((t) => String(t).trim()).filter(Boolean).slice(0, 15);
    const ids = titles.map((title) => createTask({ title: title.slice(0, 200), client_id: cid, details: "З аудиту клієнта" }));
    return NextResponse.json({ ok: true, created: ids.length });
  }
  try {
    return NextResponse.json({ ok: true, summary: await auditSummary(a.id) });
  } catch (e) {
    const plain = e instanceof LlmJsonError || (e instanceof Error && /порожній|нема/i.test(e.message));
    if (!plain) logError("audit summary", e);
    return NextResponse.json({ error: plain ? (e as Error).message : llmErrorText(e) }, { status: 400 });
  }
}
