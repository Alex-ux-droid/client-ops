// Оновлення проєктів → Саші в Telegram простими словами (тумблер auto.release_notes).
// 03.12 (Саша: «спам»): кожен деплой кожного клієнта слав окреме повідомлення, а без Haiku — сирі
// коміти англійською. Тепер релізи складаються в чергу, і раз на день о 19:00 за Києвом іде ОДНЕ
// зведення по всіх проєктах: однакові релізи різних клієнтів склеєні, службові зміни мовчать,
// сирий англійський текст не шлеться ніколи (немає переказу — немає повідомлення).
import { ai } from "./ai";
import { logError } from "./log";
import { getApiKey } from "./secrets";
import { getSetting, setSetting } from "./repo/settings";

type Item = { product: string; client: string; raw: string; at: string };
const QUEUE = "release.queue";
const SENT_DAY = "release.digest_day";
const HOUR = 19;

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const kyivNow = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }); // "YYYY-MM-DD HH:MM:SS"

const readQueue = (): Item[] => {
  try { const v = JSON.parse(getSetting(QUEUE) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
};

/** Реліз проєкту — у чергу на вечірнє зведення (нічого не шле одразу) */
export async function sendReleaseNote(product: string, client: string, summary: string, data: Record<string, unknown>): Promise<void> {
  const raw = [summary, typeof data.notes === "string" ? data.notes : "", Array.isArray(data.commits) ? (data.commits as unknown[]).map((c) => (typeof c === "string" ? c : JSON.stringify(c))).join("\n") : ""]
    .filter(Boolean).join("\n").replace(/Нова версія [0-9a-f]{7,40}( · \S+)?/g, "").trim().slice(0, 3000);
  if (!raw) return;
  const q = readQueue();
  q.push({ product, client, raw, at: new Date().toISOString() });
  setSetting(QUEUE, JSON.stringify(q.slice(-60)));
}

/** Щохвилини: о 19:00 за Києвом — одне зведення за день, якщо було що */
export async function releaseDigestTick(): Promise<void> {
  const now = kyivNow();
  const day = now.slice(0, 10);
  if (Number(now.slice(11, 13)) < HOUR || getSetting(SENT_DAY) === day) return;
  setSetting(SENT_DAY, day);
  const q = readQueue();
  if (!q.length) return;
  setSetting(QUEUE, "[]");
  const key = getApiKey();
  if (!key) return; // без моделі сирих комітів не шлемо
  const { tg, tgOwner } = await import("./telegram");
  const owner = tgOwner();
  if (!owner) return;
  // один і той самий реліз на кількох клієнтах — одним блоком
  const groups = new Map<string, { product: string; clients: Set<string>; raw: string }>();
  for (const it of q) {
    const g = groups.get(it.raw) ?? { product: it.product, clients: new Set<string>(), raw: it.raw };
    if (it.client) g.clients.add(it.client);
    groups.set(it.raw, g);
  }
  const input = [...groups.values()].map((g) => `### ${g.product}${g.clients.size ? ` (${[...g.clients].join(", ")})` : ""}\n${g.raw}`).join("\n\n").slice(0, 12000);
  let text = "";
  try {
    const r = await ai("оновлення проєкту", { apiKey: key, timeout: 60000, maxRetries: 1 }).messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 600,
      system: "Ти пишеш власнику бізнесу, який не читає код. Нижче — усі оновлення його систем за день (коміти, часто англійською). Зроби коротке зведення українською, на «ти», простими словами: лише те, що помітять люди, які користуються системами. Групуй за системою: рядок «<b>Назва</b>», під ним 1–3 пункти з «• ». Однакові зміни для кількох клієнтів — один раз. Службове (тести, рефакторинг, документація, деплой, версії, технічні правки) — пропусти повністю. Якщо помітного для людей нічого нема — відповідай рівно словом SKIP. Без назв файлів, функцій, хешів, англійських слів.",
      messages: [{ role: "user", content: input }],
    });
    text = r.content.map((c) => (c.type === "text" ? c.text : "")).join("").trim();
  } catch (e) { logError("release-note", e); return; }
  if (!text || /^SKIP\b/.test(text)) return;
  // модель пише <b> — решту екрануємо
  const safe = esc(text).replace(/&lt;b&gt;/g, "<b>").replace(/&lt;\/b&gt;/g, "</b>");
  await tg("sendMessage", { chat_id: owner, text: `🆕 <b>Що змінилось сьогодні</b>\n\n${safe}`, parse_mode: "HTML", disable_web_page_preview: true });
}
