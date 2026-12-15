// Меню iPhone-додатку: здоровʼя, «Підтверди», помилки, журнал, оновлення.
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { mobileMenu } from "@/lib/mobileMenu";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  return NextResponse.json(mobileMenu());
}
