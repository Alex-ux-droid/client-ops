// Одне фото аудиту: GET — картинка (?w=400 — прев'ю), PATCH { caption, area }, DELETE.
import fs from "node:fs";
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { deletePhoto, getPhoto, photoPath, updatePhoto } from "@/lib/repo/audits";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ photoId: string }> };

export async function GET(req: NextRequest, { params }: P) {
  if (!mobileAuthed(req)) return noAuth();
  const p = getPhoto(Number((await params).photoId));
  if (!p || !p.file || !fs.existsSync(photoPath(p))) return new NextResponse("not found", { status: 404 });
  let buf: Buffer = fs.readFileSync(photoPath(p));
  const w = Number(req.nextUrl.searchParams.get("w") || 0);
  if (w > 0 && w < 2000) { const sharp = (await import("sharp")).default; buf = await sharp(buf).resize({ width: w, withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer(); }
  return new NextResponse(new Uint8Array(buf), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" } });
}

export async function PATCH(req: NextRequest, { params }: P) {
  if (!mobileAuthed(req)) return noAuth();
  const id = Number((await params).photoId);
  if (!getPhoto(id)) return NextResponse.json({ error: "Фото нема" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { caption?: string; area?: string };
  updatePhoto(id, { caption: typeof b.caption === "string" ? b.caption : undefined, area: typeof b.area === "string" ? b.area : undefined });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: P) {
  if (!mobileAuthed(req)) return noAuth();
  deletePhoto(Number((await params).photoId));
  return NextResponse.json({ ok: true });
}
