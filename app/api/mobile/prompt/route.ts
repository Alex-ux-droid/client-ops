// Промпт для іншого чату: ?type=work — «Над чим я працюю», ?type=update&client=ID — «Що нового по проєкту».
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { updatePrompt, workPrompt } from "@/lib/workPrompt";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const sp = req.nextUrl.searchParams;
  if (sp.get("type") === "update") {
    const text = updatePrompt(Number(sp.get("client")));
    return text ? NextResponse.json({ text }) : NextResponse.json({ error: "Нема такого проєкту" }, { status: 404 });
  }
  return NextResponse.json({ text: workPrompt() });
}
