// Короткий список клієнтів для iPhone (вибір клієнта в задачі).
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { listClients } from "@/lib/repo/clients";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  return NextResponse.json({ clients: listClients().filter((c) => c.status === "active" || c.status === "lead").map((c) => ({ id: c.id, name: c.name, status: c.status })) });
}
