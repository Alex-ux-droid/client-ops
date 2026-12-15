// Картка клієнта для iPhone: те саме, що Огляд у вебі, одним JSON.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { mobileClient } from "@/lib/mobileClient";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!mobileAuthed(req)) return noAuth();
  const c = mobileClient(Number((await params).id));
  return c ? NextResponse.json({ client: c }) : NextResponse.json({ error: "Нема такого клієнта" }, { status: 404 });
}
