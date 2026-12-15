// Центр для СТАРИХ версій iPhone-додатку (обидва старі формати разом). Новий додаток — /api/mobile/today.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { legacyDashboard } from "@/lib/mobileLegacy";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  return NextResponse.json(legacyDashboard());
}
