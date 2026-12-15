// Картка клієнта для iPhone: те саме, що Огляд у вебі, одним JSON.
// PATCH {kind?, status?} — перенести в іншу категорію (клієнт / партнерство / своє) або змінити статус.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { mobileClient } from "@/lib/mobileClient";
import { CLIENT_KINDS, CLIENT_STATUSES, getClientRow, updateClient, type ClientInput } from "@/lib/repo/clients";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!mobileAuthed(req)) return noAuth();
  const c = mobileClient(Number((await params).id));
  return c ? NextResponse.json({ client: c }) : NextResponse.json({ error: "Нема такого клієнта" }, { status: 404 });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!mobileAuthed(req)) return noAuth();
  const id = Number((await params).id);
  if (!getClientRow(id)) return NextResponse.json({ error: "Нема такого клієнта" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { kind?: unknown; status?: unknown };
  const patch: Partial<ClientInput> = {};
  if (typeof b.kind === "string" && b.kind in CLIENT_KINDS) patch.kind = b.kind as ClientInput["kind"];
  if (typeof b.status === "string" && (CLIENT_STATUSES as readonly string[]).includes(b.status)) patch.status = b.status as ClientInput["status"];
  updateClient(id, patch);
  return NextResponse.json({ client: mobileClient(id) });
}
