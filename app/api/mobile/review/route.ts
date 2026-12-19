// «Закрити день» для iPhone: GET — зроблено / лишилось / на завтра; POST { move: true, ids? } — незакрите на завтра,
// POST { close: true } — день закрито (вечірній пуш більше не нагадує сьогодні).
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { closeDay, dayReview, moveLeftToTomorrow } from "@/lib/dayReview";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  return NextResponse.json(dayReview());
}
export async function POST(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const b = (await req.json().catch(() => ({}))) as { move?: boolean; ids?: unknown; close?: boolean };
  let moved = 0;
  if (b.move) moved = await moveLeftToTomorrow(req.nextUrl.origin, Array.isArray(b.ids) ? b.ids.map(Number).filter((n) => n > 0) : undefined);
  if (b.close) closeDay();
  return NextResponse.json({ moved, ...dayReview() });
}
