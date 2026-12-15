// Пуші iPhone: POST {token} — записати пристрій; GET — які пуші ввімкнені; PATCH {key, on} — увімкнути/вимкнути.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { pushPrefs, savePushToken, setPushPref } from "@/lib/push";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  return NextResponse.json({ prefs: pushPrefs() });
}
export async function POST(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const b = (await req.json().catch(() => ({}))) as { token?: unknown };
  return savePushToken(String(b.token ?? "")) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Поганий токен" }, { status: 400 });
}
export async function PATCH(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const b = (await req.json().catch(() => ({}))) as { key?: unknown; on?: unknown };
  setPushPref(String(b.key ?? ""), b.on === true);
  return NextResponse.json({ prefs: pushPrefs() });
}
