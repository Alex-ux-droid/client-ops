// «Сьогодні» для нового iPhone-додатку (редизайн PR 317).
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { mobileToday } from "@/lib/mobileDash";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  return NextResponse.json(mobileToday());
}
