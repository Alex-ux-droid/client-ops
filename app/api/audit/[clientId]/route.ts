// Аудит клієнта — JSON API для вебу і iPhone-додатку (вхід: кука, ключ Claude або ключ пристрою).
// GET → { audit | null, photos, template }; PUT { data } → зберегти (автозбереження, весь документ цілком).
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { AUDIT_TEMPLATE } from "@/lib/audit";
import { latestAudit, listPhotos, saveAuditData, setAuditStatus } from "@/lib/repo/audits";
import { getClientRow } from "@/lib/repo/clients";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ clientId: string }> };
const photoJson = (p: { id: number; caption: string; area: string; created_at: string }) => ({ id: p.id, caption: p.caption, area: p.area, created_at: p.created_at, url: `/api/audit/photo/${p.id}` });


export async function GET(req: NextRequest, { params }: P) {
  if (!mobileAuthed(req)) return noAuth();
  const cid = Number((await params).clientId);
  const c = getClientRow(cid);
  if (!c) return NextResponse.json({ error: "Клієнта нема" }, { status: 404 });
  const a = latestAudit(cid);
  return NextResponse.json({ client: { id: c.id, name: c.name }, audit: a, photos: a ? listPhotos(a.id).map(photoJson) : [], template: AUDIT_TEMPLATE });
}

export async function PUT(req: NextRequest, { params }: P) {
  if (!mobileAuthed(req)) return noAuth();
  const cid = Number((await params).clientId);
  if (!getClientRow(cid)) return NextResponse.json({ error: "Клієнта нема" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { data?: unknown; status?: string } | null;
  if (!body || (body.data === undefined && !body.status)) return NextResponse.json({ error: "Нема даних" }, { status: 400 });
  let a = body.data !== undefined ? saveAuditData(cid, body.data) : latestAudit(cid);
  if (a && (body.status === "done" || body.status === "draft")) { setAuditStatus(a.id, body.status); a = latestAudit(cid); }
  return NextResponse.json({ ok: true, updated_at: a?.updated_at, status: a?.status });
}
