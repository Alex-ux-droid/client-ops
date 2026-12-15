// Клієнти для iPhone: список (усі, крім архіву) з прапорцями, ★ метрикою, задачами і боргом.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { mobileClients } from "@/lib/mobileClient";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  return NextResponse.json({ clients: mobileClients() });
}
