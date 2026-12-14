// Фото до аудиту: multipart (file — одне або кілька, caption, area). Стискаємо до 2000px JPEG.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { addPhoto } from "@/lib/repo/audits";
import { getClientRow } from "@/lib/repo/clients";

export const dynamic = "force-dynamic";
export async function POST(req: NextRequest, { params }: { params: Promise<{ clientId: string }> }) {
  if (!mobileAuthed(req)) return noAuth();
  const cid = Number((await params).clientId);
  if (!getClientRow(cid)) return NextResponse.json({ error: "Клієнта нема" }, { status: 404 });
  const fd = await req.formData().catch(() => null);
  const files = (fd?.getAll("file") ?? []).filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (!files.length) return NextResponse.json({ error: "Нема файлу" }, { status: 400 });
  const caption = String(fd?.get("caption") ?? ""), area = String(fd?.get("area") ?? "");
  const out = [];
  for (const f of files.slice(0, 20)) {
    if (f.size > 25 * 1024 * 1024) return NextResponse.json({ error: `${f.name}: більше 25 МБ` }, { status: 400 });
    try {
      const p = await addPhoto(cid, Buffer.from(await f.arrayBuffer()), { caption, area });
      out.push({ id: p.id, caption: p.caption, area: p.area, created_at: p.created_at, url: `/api/audit/photo/${p.id}` });
    } catch {
      return NextResponse.json({ error: `${f.name}: не схоже на фото (HEIC з iPhone — зніми ще раз або збережи як JPEG)`, photos: out }, { status: 400 });
    }
  }
  return NextResponse.json({ ok: true, photos: out });
}
