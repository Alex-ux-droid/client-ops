// Вхід iPhone-додатку: POST { password } → { wait } (чекаємо ✅ у Telegram) або { token } (Telegram недоступний).
// GET ?id=... — додаток питає раз на 2 с; після ✅ віддаємо ключ пристрою (180 днів).
import { NextResponse, type NextRequest } from "next/server";
import { confirmState, finishConfirm, startConfirm } from "@/lib/loginConfirm";
import { createDeviceToken, passwordMatches } from "@/lib/session";

const g = globalThis as unknown as { __loginFails?: Map<string, { n: number; until: number }> };

export async function POST(req: NextRequest) {
  const fails = (g.__loginFails ??= new Map());
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (fails.size > 5000) fails.clear();
  const f = fails.get(ip) ?? { n: 0, until: 0 };
  fails.set(ip, f);
  if (Date.now() < f.until) return NextResponse.json({ error: "Забагато спроб. Спробуй через 15 хвилин." }, { status: 429 });
  if (!process.env.APP_PASSWORD || !createDeviceToken()) return NextResponse.json({ error: "Вхід не налаштовано на сервері." }, { status: 500 });
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  if (!passwordMatches(String(body.password ?? ""))) {
    f.n += 1;
    if (f.n >= 5) { f.n = 0; f.until = Date.now() + 15 * 60_000; }
    await new Promise((r) => setTimeout(r, 800));
    return NextResponse.json({ error: "Невірний пароль." }, { status: 401 });
  }
  f.n = 0;
  const wait = await startConfirm({ remember: true, device: true, ip, ua: req.headers.get("user-agent") ?? "iPhone" });
  if (wait) return NextResponse.json({ wait });
  return NextResponse.json({ token: createDeviceToken() });
}

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const p = confirmState(id);
  if (!p || !p.device) return NextResponse.json({ state: "gone" });
  if (p.status === "ok") { finishConfirm(id); return NextResponse.json({ state: "ok", token: createDeviceToken() }); }
  if (p.status === "no") { finishConfirm(id); return NextResponse.json({ state: "no" }); }
  return NextResponse.json({ state: "wait" });
}
