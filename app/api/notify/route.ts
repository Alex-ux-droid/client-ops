// Claude → Саші в Telegram (тільки з ключем Claude): текст, картинка (base64 PNG/JPEG до 5 МБ)
// і, за потреби, одноразовий секрет вебхука CRM клієнта — його бере сервер, Claude значення не бачить.
import { NextResponse, type NextRequest } from "next/server";
import { agentTokenMatches } from "@/lib/session";
import { tg, tgOwner, tgSendPhoto } from "@/lib/telegram";
import { getSetting } from "@/lib/repo/settings";

export async function POST(req: NextRequest) {
  if (!agentTokenMatches(req.headers.get("authorization"))) return NextResponse.json({ error: "forbidden" }, { status: 401 });
  const owner = tgOwner();
  if (!owner) return NextResponse.json({ error: "бот не прив'язаний" }, { status: 409 });
  const b = (await req.json().catch(() => ({}))) as { text?: unknown; image?: unknown; crm_secret_client?: unknown };
  const text = typeof b.text === "string" ? b.text.slice(0, 3500) : "";
  try {
    if (typeof b.image === "string" && b.image) {
      const img = Buffer.from(b.image.replace(/^data:image\/\w+;base64,/, ""), "base64");
      if (img.length > 5 * 1024 * 1024) return NextResponse.json({ error: "картинка понад 5 МБ" }, { status: 413 });
      await tgSendPhoto(owner, img, "screen.png", text.slice(0, 1000));
    } else if (text) {
      await tg("sendMessage", { chat_id: owner, text, disable_web_page_preview: true });
    }
    const cid = Number(b.crm_secret_client);
    if (cid) {
      const secret = getSetting(`crm.secret_once.${cid}`) || "";
      if (!secret) return NextResponse.json({ ok: true, secret: "нема одноразового секрету — натисни «Новий секрет» у Продажах клієнта" });
      await tg("sendMessage", { chat_id: owner, text: `<code>${secret}</code>`, parse_mode: "HTML" });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "помилка" }, { status: 502 });
  }
}
