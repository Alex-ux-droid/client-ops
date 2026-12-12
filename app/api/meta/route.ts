// Реклама Meta для Claude (ключ доступу) і сторінок: GET — кабінети, кампанії, цифри 7/30 днів; POST — дії.
// Що витрачає гроші (activate, підняти budget) — тільки запит ✓ Саші в Telegram, саме нічого не вмикає.
import { NextResponse, type NextRequest } from "next/server";
import { capOn } from "@/lib/agent/caps";
import { logError } from "@/lib/log";
import { isAuthed, SESSION_COOKIE } from "@/lib/session";

export async function GET(req: NextRequest) {
  if (!isAuthed(req.cookies.get(SESSION_COOKIE)?.value, req.headers.get("authorization"))) return NextResponse.json({ error: "Потрібен вхід" }, { status: 401 });
  const { metaSummary } = await import("@/lib/metaPush");
  const { lastSync } = await import("@/lib/meta");
  return NextResponse.json({ last_sync: lastSync(), accounts: metaSummary() });
}

export async function POST(req: NextRequest) {
  if (!isAuthed(req.cookies.get(SESSION_COOKIE)?.value, req.headers.get("authorization"))) return NextResponse.json({ error: "Потрібен вхід" }, { status: 401 });
  if (!capOn("meta_manage")) return NextResponse.json({ error: "Вимкнено: Налаштування → Можливості → «Керування рекламою Meta»" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { action?: string; id?: string; amount?: number; name?: string; campaign_id?: number; page_id?: string };
  const source = req.headers.get("authorization") ? "claude" : "ui";
  const mp = await import("@/lib/metaPush");
  try {
    const id = String(b.id ?? "");
    switch (b.action) {
      case "pause": return NextResponse.json({ ok: true, result: await mp.pauseObject(id, source === "claude" ? "Claude" : "") });
      case "activate": return NextResponse.json({ ok: true, result: await mp.requestActivate(id, source) });
      case "budget": return NextResponse.json({ ok: true, result: await mp.setBudget(id, Number(b.amount), source) });
      case "rename": return NextResponse.json({ ok: true, result: await mp.renameObject(id, String(b.name ?? "")) });
      case "push": return NextResponse.json({ ok: true, ...(await mp.pushCampaign(Number(b.campaign_id))) });
      case "forms": return NextResponse.json({ ok: true, forms: await mp.refreshForms(String(b.page_id ?? "")) });
      default: return NextResponse.json({ error: "action: pause | activate | budget | rename | push | forms" }, { status: 400 });
    }
  } catch (e) {
    logError(`api-meta ${b.action}`, e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "помилка" }, { status: 400 });
  }
}
