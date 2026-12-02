// Оновлення проєктів → Саші в Telegram простими словами (тумблер auto.release_notes).
// Проєкт шле app.release зі списком комітів (англійською, технічно) — Haiku переказує 1–4 рядками,
// без ключа Anthropic іде сам текст релізу. Саша, 02.12: «щоб CRM писала в наш чат про нові зміни».
import { ai } from "./ai";
import { logError } from "./log";
import { getApiKey } from "./secrets";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function sendReleaseNote(product: string, client: string, summary: string, data: Record<string, unknown>): Promise<void> {
  const { tg, tgOwner } = await import("./telegram");
  const owner = tgOwner();
  if (!owner) return;
  const raw = [summary, typeof data.notes === "string" ? data.notes : "", Array.isArray(data.commits) ? (data.commits as unknown[]).map((c) => (typeof c === "string" ? c : JSON.stringify(c))).join("\n") : ""]
    .filter(Boolean).join("\n").slice(0, 6000);
  let text = "";
  const key = getApiKey();
  if (key) {
    try {
      const r = await ai("оновлення проєкту", { apiKey: key, timeout: 60000, maxRetries: 1 }).messages.create({
        model: "claude-haiku-5-5",
        max_tokens: 400,
        system: "Ти пишеш власнику бізнесу, який не читає код. З опису релізу (коміти, часто англійською) зроби 1–4 короткі пункти українською, на «ти», простими словами: що змінилось для людей, які користуються системою. Без назв файлів, функцій і технічних термінів. Службові зміни (тести, рефакторинг, документація) — пропусти; якщо лише вони — напиши один рядок «Технічні правки, для користувачів нічого не змінилось». Лише пункти, кожен з «• ».",
        messages: [{ role: "user", content: raw }],
      });
      text = r.content.map((c) => (c.type === "text" ? c.text : "")).join("").trim();
    } catch (e) { logError("release-note", e); }
  }
  if (!text) text = raw.split("\n").slice(0, 4).map((l) => `• ${l.slice(0, 160)}`).join("\n");
  const head = `🆕 Оновлення · ${product}${client ? ` · ${client}` : ""}`;
  await tg("sendMessage", { chat_id: owner, text: `<b>${esc(head)}</b>\n${esc(text)}`, parse_mode: "HTML", disable_web_page_preview: true });
}
