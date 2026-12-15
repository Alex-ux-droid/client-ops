// Історія діалогів з Джері для iPhone: загальний чат і чати проєктів, найсвіжіші зверху.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { chatThreads } from "@/lib/repo/chat";
import { logoSrc } from "@/lib/repo/logos";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  return NextResponse.json({ threads: chatThreads().map((t) => ({ ...t, logo: t.clientId ? logoSrc("client", t.clientId) || null : null })) });
}
