// Клієнти для iPhone: список (усі, крім архіву) з прапорцями, ★ метрикою, задачами і боргом.
// POST {name, kind} — новий проєкт/клієнт прямо з телефона (клієнт, партнерство, свій продукт).
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { mobileClients } from "@/lib/mobileClient";
import { ensureLogo } from "@/lib/autoLogo";
import { CLIENT_FIELDS, CLIENT_KINDS, createClient, type ClientInput, type ClientKind } from "@/lib/repo/clients";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  return NextResponse.json({ clients: mobileClients() });
}

export async function POST(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  const b = (await req.json().catch(() => ({}))) as { name?: unknown; kind?: unknown; niche?: unknown };
  const name = String(b.name ?? "").trim().slice(0, 120);
  if (!name) return NextResponse.json({ error: "Напиши назву" }, { status: 400 });
  const kind = (String(b.kind ?? "") in CLIENT_KINDS ? String(b.kind) : "client") as ClientKind;
  const base = Object.fromEntries(CLIENT_FIELDS.map((f) => [f, ""])) as unknown as ClientInput;
  const id = createClient({
    ...base, name, niche: String(b.niche ?? "").trim().slice(0, 120), kind,
    status: kind === "client" ? "lead" : "active", stage: "new", fee_monthly: 0, pay_day: 1, locations: 1, work_since: null,
  } as ClientInput);
  ensureLogo(id).catch(() => {}); // лого шукаємо у фоні, не чекаємо
  return NextResponse.json({ id });
}
