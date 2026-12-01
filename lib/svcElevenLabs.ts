// Сервіси → ElevenLabs: тариф і кредити (/v1/user/subscription), хто скільки зʼїв (/v1/usage/character-stats),
// наш облік по функціях (service_usage) і поради «що врізати». Кеш 15 хв у settings, щоб сторінка не смикала API щоразу.
// Розбивка: ElevenLabs документує breakdown_type не однозначно (і позначив старий звіт застарілим) — пробуємо варіанти по черзі,
// показуємо той, що спрацював, а сирі відповіді лежать у «технічне».
import { autoOn } from "./agent/caps";
import { logError } from "./log";
import { getSetting, setSetting } from "./repo/settings";
import { serviceUsage, type UsageRow } from "./repo/serviceUsage";
import { voiceConfig, voiceKey } from "./voice";

const BASE = () => process.env.ELEVENLABS_BASE_URL || "https://api.elevenlabs.io";
const CACHE = "svc.el.cache", TTL = 15 * 60_000;
// Ціни тарифів ElevenLabs (місяць, $) — для «скільки коштує кредит»; API ціну тарифу не віддає
export const EL_PLAN_USD: Record<string, number> = { free: 0, starter: 5, creator: 22, pro: 99, scale: 330, business: 1320 };

export type ElSub = { tier: string; used: number; limit: number; resetAt: number | null; status: string; overage: string };
export type ElBreak = { type: string; rows: { label: string; value: number }[] } | null;
export type ElDay = { day: string; value: number };
export type ElData = { at: number; sub: ElSub | null; breakdown: ElBreak; daily: { day: string; value: number }[]; error: string; raw: Record<string, string> };

async function get(path: string): Promise<{ ok: boolean; status: number; json: unknown; text: string }> {
  const key = voiceKey();
  if (!key) throw new Error("Ключ ElevenLabs не підключено (Налаштування → Конектори)");
  const r = await fetch(`${BASE()}${path}`, { headers: { "xi-api-key": key }, signal: AbortSignal.timeout(15000) });
  const text = await r.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* не json */ }
  return { ok: r.ok, status: r.status, json, text };
}
// {time:[...], usage:{label:[...]}} → сума по кожній мітці
// aggregation_interval=cumulative повертає НАРОСТАЮЧИЙ підсумок по днях — беремо останнє значення, а не суму
function sumUsage(j: unknown): { label: string; value: number }[] {
  const u = (j as { usage?: Record<string, number[]> })?.usage;
  if (!u || typeof u !== "object") return [];
  return Object.entries(u).map(([label, arr]) => { const a = Array.isArray(arr) ? arr.map((x) => Number(x) || 0) : []; return { label, value: Math.round(a.length ? Math.max(...a) : 0) }; })
    .filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
}

export function periodStart(resetAt: number | null): number {
  if (!resetAt) return Date.now() - 30 * 864e5;
  const d = new Date(resetAt); d.setMonth(d.getMonth() - 1);
  return d.getTime();
}

export async function elevenLabs(force = false): Promise<ElData> {
  const cached = (() => { try { return JSON.parse(getSetting(CACHE) ?? "null") as ElData | null; } catch { return null; } })();
  if (!force && cached && Date.now() - cached.at < TTL) return cached;
  const out: ElData = { at: Date.now(), sub: null, breakdown: null, daily: [], error: "", raw: {} };
  try {
    const s = await get("/v1/user/subscription");
    out.raw.subscription = s.text.slice(0, 1500);
    if (!s.ok) {
      const perm = s.text.match(/missing the permission (\w+)/)?.[1];
      throw new Error(perm ? `Ключу ElevenLabs бракує права «${perm === "user_read" ? "User → Read" : perm}». Кабінет ElevenLabs → Developers → API Keys → ключ Client Ops → Edit → увімкни ${perm === "user_read" ? "User: Read (і Usage/Workspace: Read, якщо є)" : perm} → Save. Потім тут «Оновити».` : `ElevenLabs ${s.status}: ${s.text.slice(0, 160)}`);
    }
    const j = s.json as Record<string, unknown>;
    out.sub = {
      tier: String(j.tier ?? ""), used: Number(j.character_count ?? 0), limit: Number(j.character_limit ?? 0),
      resetAt: j.next_character_count_reset_unix ? Number(j.next_character_count_reset_unix) * 1000 : null,
      status: String(j.status ?? ""), overage: JSON.stringify(j.current_overage ?? j.next_invoice ?? "").slice(0, 120),
    };
    const from = periodStart(out.sub.resetAt), to = Date.now();
    for (const bt of ["all_api_keys", "api_keys", "product_type", "product", "source"]) {
      // api_keys ElevenLabs віддає лише з include_workspace_metrics=true
      const r = await get(`/v1/usage/character-stats?start_unix=${from}&end_unix=${to}&breakdown_type=${bt}&aggregation_interval=cumulative${/api_keys/.test(bt) ? "&include_workspace_metrics=true" : ""}`).catch(() => null);
      if (!r) continue;
      out.raw[`breakdown_${bt}`] = `${r.status} ${r.text.slice(0, 600)}`;
      const rows = r.ok ? sumUsage(r.json) : [];
      if (rows.length > 1 || (rows.length === 1 && rows[0].label.toLowerCase() !== "all")) { out.breakdown = { type: bt, rows }; break; }
    }
    const d = await get(`/v1/usage/character-stats?start_unix=${to - 30 * 864e5}&end_unix=${to}&aggregation_interval=day`).catch(() => null);
    if (d) {
      out.raw.daily = `${d.status} ${d.text.slice(0, 400)}`;
      const t = (d.json as { time?: number[]; usage?: Record<string, number[]> }) ?? {};
      const series = Object.values(t.usage ?? {})[0] ?? [];
      out.daily = (t.time ?? []).map((ms, i) => ({ day: new Date(ms).toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10), value: Math.round(Number(series[i]) || 0) }));
    }
  } catch (e) { out.error = (e as Error).message; }
  setSetting(CACHE, JSON.stringify(out));
  return out;
}

// Мітка розбивки → проєкт (settings svc.map.elevenlabs.<мітка> = id проєкту або "self")
export const mapKey = (label: string) => `svc.map.elevenlabs.${label.slice(0, 80)}`;

export type Tip = { title: string; why: string; save?: string };
// Поради з цифр: що врізати і скільки це дасть
export function elevenTips(d: ElData, ours: UsageRow[]): Tip[] {
  const tips: Tip[] = [];
  const s = d.sub;
  if (s && s.limit) {
    const pct = s.used / s.limit, start = periodStart(s.resetAt), days = Math.max(1, (Date.now() - start) / 864e5), perDay = s.used / days;
    const left = s.resetAt ? Math.max(0, (s.resetAt - Date.now()) / 864e5) : 0;
    if (pct >= 0.999 && left > 1) tips.push({ title: `Кредити закінчились — до оновлення ще ${Math.round(left)} дн.`, why: "Усе, що на ElevenLabs (голос, розпізнавання, розшифровка дзвінків), зараз стоїть. Варіанти: докупити кредити / підняти тариф, або врізати найбільшого споживача нижче." });
    else if (s.resetAt && s.used + perDay * left > s.limit) tips.push({ title: `З такою швидкістю кредитів не вистачить: закінчаться ~${new Date(start + (s.limit / perDay) * 864e5).toLocaleDateString("uk-UA")}`, why: `Їде ≈${Math.round(perDay).toLocaleString("uk-UA")} кредитів на день, а лишилось ${(s.limit - s.used).toLocaleString("uk-UA")}.` });
  }
  // День-стрибок: доба, що зʼїла понад 3× середнього (масова розшифровка, перерозбір)
  const days = d.daily.filter((x) => x.value > 0);
  if (days.length >= 5) {
    const avg = days.reduce((a, x) => a + x.value, 0) / days.length, peak = days.reduce((m, x) => (x.value > m.value ? x : m), days[0]);
    if (peak.value > avg * 3) tips.push({ title: `${peak.day.slice(8, 10)}.${peak.day.slice(5, 7)} за одну добу зʼїдено ${Math.round(peak.value).toLocaleString("uk-UA")} кредитів`, why: `Це ${Math.round(peak.value / avg)}× від звичайного дня. Схоже на масову розшифровку чи перерозбір дзвінків — такі речі запускай свідомо, або з лімітом.` });
  }
  const b = d.breakdown;
  if (b && b.rows.length) {
    const total = b.rows.reduce((a, r) => a + r.value, 0), top = b.rows[0];
    if (total && top.value / total > 0.5) tips.push({ title: `«${top.label}» зʼїдає ${Math.round((top.value / total) * 100)}% кредитів`, why: /api_keys/.test(b.type) ? "Дай цьому ключу ліміт кредитів у кабінеті ElevenLabs (API Keys → ключ → Credit quota), щоб він не забирав усе в інших проєктів." : "Це головний споживач — різати треба тут." });
  } else if (d.sub) tips.push({ title: "Не видно, який проєкт скільки їсть", why: "Зроби окремий ключ ElevenLabs на кожен проєкт (Client Ops, Oselya/Aqua Vita, ProVector) з лімітом кредитів — тоді тут буде розбивка, і один проєкт не зʼїсть ліміт інших." });
  const tts = ours.find((r) => r.product_id == null && r.unit === "chars");
  const model = voiceConfig().model;
  if (tts && !/flash|turbo/.test(model)) tips.push({ title: "Голос Джері — переключи на Flash", why: `Зараз модель ${model}: 1 кредит за символ. Flash — 0.5, звучить трохи простіше.`, save: `≈${Math.round(tts.units / 2).toLocaleString("uk-UA")} кредитів за 30 днів` });
  const live = ours.find((r) => r.product_id == null && /Живе диктування/.test(r.feature));
  if (live && live.units > 0 && getSetting("voice.live") !== "off") tips.push({ title: "Вимкни «Живий текст під час диктування»", why: `За 30 днів ${live.units} сеансів. Живе розпізнавання рахує весь час, поки відкритий мікрофон; без нього — тільки сказане після «стоп». Налаштування → Можливості.` });
  if (!ours.some((r) => r.product_id != null)) tips.push({ title: "Проєкти ще не звітують, на що витратили", why: "Детальний розбір (наприклад, розшифровка дзвінків в Oselya) зʼявиться, коли проєкт почне слати щоденний звіт app.usage з data.services — це вже в інструкції підключення (розділ 4г)." });
  return tips;
}

// Щогодини: 80% і 100% кредитів → Telegram, раз на період
export async function elevenAlertTick(): Promise<void> {
  if (!autoOn("svc_alerts") || !voiceKey()) return;
  if (Date.now() - Number(getSetting("svc.el.alert_check") ?? 0) < 3600_000) return;
  setSetting("svc.el.alert_check", String(Date.now()));
  const d = await elevenLabs(true);
  const s = d.sub;
  if (!s || !s.limit) return;
  const lvl = s.used >= s.limit ? 100 : s.used / s.limit >= 0.8 ? 80 : 0;
  const mark = `${s.resetAt}:${lvl}`;
  if (!lvl || getSetting("svc.el.alerted") === mark) return;
  setSetting("svc.el.alerted", mark);
  try {
    const { tg, tgOwner } = await import("./telegram");
    const owner = tgOwner();
    if (!owner) return;
    const reset = s.resetAt ? new Date(s.resetAt).toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv" }) : "?";
    await tg("sendMessage", { chat_id: owner, disable_web_page_preview: true, text: lvl === 100
      ? `🔴 ElevenLabs: кредити закінчились (${s.used.toLocaleString("uk-UA")} з ${s.limit.toLocaleString("uk-UA")}). Голос і розшифровка стоять до ${reset}. Хто зʼїв — ops.alexbentsa.com/services/elevenlabs`
      : `🟡 ElevenLabs: використано ${Math.round((s.used / s.limit) * 100)}% кредитів, оновлення ${reset}. Хто їсть — ops.alexbentsa.com/services/elevenlabs` });
  } catch (e) { logError("svc-alert", e); }
}
export { serviceUsage };
