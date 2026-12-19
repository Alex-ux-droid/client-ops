// Віджет iPhone (місяць + задачі на сьогодні). ?month=YYYY-MM — інший місяць.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { mobileWidget } from "@/lib/mobileWidget";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  return NextResponse.json(mobileWidget(req.nextUrl.searchParams.get("month")));
}
