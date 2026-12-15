// «Робота» для iPhone: GET — в роботі / черга / далі / зроблено за тиждень; POST { order: [id,…] } — мій порядок черги.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { mobileWork, setWorkOrder } from "@/lib/mobileWork";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  return NextResponse.json(mobileWork());
}
export async function POST(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const b = (await req.json().catch(() => ({}))) as { order?: unknown };
  const ids = Array.isArray(b.order) ? b.order.map(Number).filter((n) => n > 0).slice(0, 500) : [];
  setWorkOrder(ids);
  return NextResponse.json(mobileWork());
}
