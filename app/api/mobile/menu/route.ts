// «Ще» iPhone-додатку: без tool — зміст каталогу; ?tool=confirm|errors|monitor|finance|progress|history|archive|backups|version|updates|system — дані екрана.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { menuIndex, menuTool } from "@/lib/mobileMenu";
import { legacyMenu } from "@/lib/mobileLegacy";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const tool = req.nextUrl.searchParams.get("tool");
  // Без tool — старий формат (стара вкладка «Меню»); новий додаток просить ?tool=index.
  if (!tool) return NextResponse.json(legacyMenu());
  if (tool === "index") return NextResponse.json(menuIndex());
  const data = menuTool(tool);
  return data ? NextResponse.json(data) : NextResponse.json({ error: "Невідомий інструмент" }, { status: 404 });
}
