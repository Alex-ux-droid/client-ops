"use server";
import Anthropic from "@anthropic-ai/sdk";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { agentConfig, MEMORY_MAX, saveAgentConfig, setAgentMemory } from "@/lib/agent/config";
import { requireUser } from "@/lib/auth";
import { disconnectGoogle, saveGoogleClient } from "@/lib/google";
import { CURRENCIES } from "@/lib/config";
import { setSetting } from "@/lib/repo/settings";
import { listVoices, saveVoiceChoice, saveVoiceKey } from "@/lib/voice";
import { hasExpoToken, runOta, saveExpoToken } from "@/lib/ota";
import { connectBot, disconnectBot, sendAvatars, syncChatFiles } from "@/lib/telegram";
import { sendDigest } from "@/lib/digest";
import { backupToDrive } from "@/lib/backup";
import { linkChat } from "@/lib/repo/telegram";
import { connectMeta, disconnectMeta, linkAndSync, syncAll } from "@/lib/meta";
import { createAgentToken, createMcpToken, getApiKey, revokeAgentToken, revokeMcpToken, saveApiKey, setEnvVar } from "@/lib/secrets";

const back = (msg: string, ok = false, tab = "") => redirect(`/settings?${tab ? `tab=${tab}&` : ""}msg=${encodeURIComponent(msg)}${ok ? "&ok=1" : ""}`);

export async function saveKeyAction(fd: FormData) {
  await requireUser();
  const key = String(fd.get("key") ?? "").trim();
  if (!/^sk-ant-[\w-]{20,}$/.test(key)) back("Це не схоже на ключ Anthropic (має починатися з sk-ant-).", false, "access");
  saveApiKey(key);
  back("Ключ збережено. Натисни «Перевірити ключ».", true, "access");
}

export async function testKeyAction() {
  await requireUser();
  const key = getApiKey();
  if (!key) back("Ключа нема.", false, "access");
  const model = agentConfig().model;
  let msg = "";
  let ok = false;
  try {
    // Безкоштовна перевірка: інфо про модель
    const m = await new Anthropic({ apiKey: key! }).models.retrieve(model);
    msg = `Ключ працює. Модель: ${m.display_name}.`;
    ok = true;
  } catch (e) {
    msg = e instanceof Anthropic.AuthenticationError ? "Ключ не підходить." :
      e instanceof Anthropic.NotFoundError ? `Модель ${model} недоступна для цього ключа.` :
      e instanceof Anthropic.APIError ? `Помилка API: ${e.message}` : "Нема зв'язку з API.";
  }
  back(msg, ok, "access");
}

export async function saveAgentAction(fd: FormData) {
  await requireUser();
  saveAgentConfig({
    model: String(fd.get("model") ?? ""),
    effort: String(fd.get("effort") ?? ""),
    instructions: String(fd.get("instructions") ?? ""),
  });
  back("Налаштування помічника збережено.", true, "agent");
}

// Ключ доступу для Claude показується один раз — повертаємо його у форму, не в URL
export async function createAgentTokenAction(): Promise<string> {
  await requireUser();
  return createAgentToken();
}

export async function revokeAgentTokenAction() {
  await requireUser();
  revokeAgentToken();
  back("Доступ Claude вимкнено.", true, "access");
}

// Ключ Claude-конектора (MCP) — теж показується один раз
export async function createMcpTokenAction(): Promise<string> {
  await requireUser();
  return createMcpToken();
}

export async function revokeMcpTokenAction() {
  await requireUser();
  revokeMcpToken();
  back("Конектор для Claude вимкнено.", true, "access");
}

export async function saveGeneralAction(fd: FormData) {
  await requireUser();
  const cur = String(fd.get("currency") ?? "");
  if ((CURRENCIES as readonly string[]).includes(cur)) setSetting("currency", cur);
  back("Збережено.", true, "general");
}

export async function saveGoogleClientAction(fd: FormData) {
  await requireUser();
  const id = String(fd.get("client_id") ?? "").trim();
  const secret = String(fd.get("client_secret") ?? "").trim();
  if (!/\.apps\.googleusercontent\.com$/.test(id)) back("Client ID має закінчуватись на .apps.googleusercontent.com", false, "google");
  if (!secret && !process.env.GOOGLE_CLIENT_SECRET) back("Встав Client secret.", false, "google");
  saveGoogleClient(id, secret);
  back("Ключі Google збережено. Тепер натисни «Підключити Google».", true, "google");
}

export async function disconnectGoogleAction() {
  await requireUser();
  await disconnectGoogle();
  back("Google відключено.", true, "google");
}

export async function saveMemoryAction(fd: FormData) {
  await requireUser();
  const text = String(fd.get("memory") ?? "");
  if (text.length > MEMORY_MAX) back(`Задовго: ${text.length} символів, максимум ${MEMORY_MAX}. Скороти і збережи ще раз.`, false, "agent");
  setAgentMemory(text);
  back("Пам'ять помічника збережено.", true, "agent");
}

// ---- iPhone: оновлення по повітрю з сервера
export async function saveExpoTokenAction(fd: FormData) {
  await requireUser();
  const key = String(fd.get("key") ?? "").trim();
  if (key.length < 20 || /\s/.test(key)) back("Токен Expo виглядає неправильно.", false, "access");
  saveExpoToken(key);
  runOta();
  back("Токен збережено. Запустив оновлення iPhone — результат за кілька хвилин тут.", true, "access");
}
export async function runOtaAction() {
  await requireUser();
  if (!hasExpoToken()) back("Спершу встав токен Expo.", false, "access");
  back(runOta() ? "Оновлення iPhone запущено — результат за кілька хвилин." : "Нема скрипта оновлення на сервері.", true, "access");
}

// ---- Голос (ElevenLabs)
export async function saveVoiceKeyAction(fd: FormData) {
  await requireUser();
  const key = String(fd.get("key") ?? "").trim();
  if (key.length < 20 || /\s/.test(key)) back("Ключ ElevenLabs виглядає неправильно.", false, "connectors&c=voice");
  saveVoiceKey(key);
  try {
    const voices = await listVoices();
    back(`Ключ працює: ${voices.length} голосів. Обери голос нижче.`, true, "connectors&c=voice");
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("NEXT_REDIRECT")) throw e;
    back(`Ключ збережено, але ElevenLabs відповів помилкою: ${e instanceof Error ? e.message : ""}`, false, "connectors&c=voice");
  }
}

export async function saveVoiceChoiceAction(fd: FormData) {
  await requireUser();
  const [id, ...name] = String(fd.get("voice") ?? "").split("|");
  if (!id) back("Обери голос.", false, "connectors&c=voice");
  saveVoiceChoice(id, name.join("|"), String(fd.get("model") ?? ""));
  back("Голос збережено. У чаті помічника увімкни кнопку «Голос».", true, "connectors&c=voice");
}

export async function disconnectVoiceAction() {
  await requireUser();
  saveVoiceKey(null);
  back("ElevenLabs відключено.", true, "connectors&c=voice");
}

// ---- Telegram
async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function connectTelegramAction(fd: FormData) {
  await requireUser();
  const token = String(fd.get("token") ?? "").trim();
  if (!/^\d+:[\w-]{30,}$/.test(token)) back("Токен має вигляд 123456789:AAE… — скопіюй його з @BotFather повністю.", false, "connectors&c=telegram");
  try {
    const me = await connectBot(token, await origin());
    back(`Бот @${me.username} підключений. Тепер прив'яжи свій Telegram кнопкою нижче.`, true, "connectors&c=telegram");
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("NEXT_REDIRECT")) throw e;
    back(e instanceof Error ? e.message : "Не вдалось підключити бота", false, "connectors&c=telegram");
  }
}

export async function disconnectTelegramAction() {
  await requireUser();
  await disconnectBot();
  back("Бота відключено.", true, "connectors&c=telegram");
}

export async function linkTelegramChatAction(fd: FormData) {
  await requireUser();
  const chatId = Number(fd.get("chat_id"));
  const clientId = Number(fd.get("client_id")) || null;
  if (chatId) linkChat(chatId, clientId);
  // фото/файли, що прийшли до прив'язки — у папку клієнта на Диску (у фоні)
  if (chatId && clientId) after(() => syncChatFiles(chatId));
  back(clientId ? "Групу прив'язано до клієнта — нові повідомлення підуть у його картку." : "Прив'язку знято.", true, "connectors&c=telegram");
}

// ---- Meta Ads (тільки читання)
export async function connectMetaAction(fd: FormData) {
  await requireUser();
  const token = String(fd.get("token") ?? "").trim();
  if (token.length < 50 || /\s/.test(token)) back("Токен виглядає неправильно — скопіюй його повністю.", false, "connectors&c=meta");
  try {
    const n = await connectMeta(token);
    (await import("@/lib/metaLeads")).resetLeadsPause();
    back(`Meta підключена: знайшов ${n} кабінет(ів). Привʼяжи їх до клієнтів нижче.`, true, "connectors&c=meta");
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("NEXT_REDIRECT")) throw e;
    back(e instanceof Error ? e.message : "Не вдалось підключити Meta", false, "connectors&c=meta");
  }
}

export async function disconnectMetaAction() {
  await requireUser();
  disconnectMeta();
  back("Meta відключено. Збережені цифри лишились.", true, "connectors&c=meta");
}

export async function linkMetaAccountAction(fd: FormData) {
  await requireUser();
  const acc = String(fd.get("account_id") ?? "");
  const clientId = Number(fd.get("client_id")) || null;
  const err = acc ? await linkAndSync(acc, clientId) : "";
  back(!clientId ? "Привʼязку знято." : err ? `Кабінет привʼязано, але цифри не підтягнулись: ${err}` : "Кабінет привʼязано, цифри вже в картці клієнта (вкладка Meta Ads).", !err, "connectors&c=meta");
}

export async function syncMetaAction() {
  await requireUser();
  const r = await syncAll({ manual: true });
  back(r.failed ? `Оновлено ${r.ok}, з помилкою ${r.failed} — деталі біля кабінетів.` : `Оновлено кабінетів: ${r.ok}.`, !r.failed, "connectors&c=meta");
}

// ---- Ранкове зведення в Telegram
export async function saveDigestAction(fd: FormData) {
  await requireUser();
  const time = String(fd.get("time") ?? "");
  setSetting("tg.digest", fd.get("on") ? "on" : "off");
  if (/^\d{2}:\d{2}$/.test(time)) setSetting("tg.digest_time", time);
  back("Зведення збережено.", true, "connectors&c=telegram");
}

export async function sendDigestNowAction() {
  await requireUser();
  let err = "";
  try { await sendDigest(); } catch (e) { err = e instanceof Error ? e.message : "Не вдалось"; }
  back(err || "Надіслав зведення в Telegram.", !err, "connectors&c=telegram");
}

export async function sendAvatarsAction() {
  await requireUser();
  let err = "";
  try { await sendAvatars(); } catch (e) { err = e instanceof Error ? e.message : "Не вдалось"; }
  back(err || "Надіслав аватарки в Telegram.", !err, "connectors&c=telegram");
}

// ---- Бекап бази на Google Диск
export async function backupNowAction() {
  await requireUser();
  let err = "";
  try { await backupToDrive(); } catch (e) { err = e instanceof Error ? e.message : "Не вдалось"; }
  back(err ? `Бекап не вийшов: ${err}` : "Бекап бази лежить на Google Диску.", !err, "connectors&c=google");
}

// ---- Можливості: тумблери Джері і автоматики
export async function saveCapsAction(fd: FormData) {
  await requireUser();
  const { saveCaps } = await import("@/lib/agent/caps");
  saveCaps(new Set([...fd.keys()]));
  const every = Number(fd.get("tips.every"));
  if (fd.has("voice.vocab")) { const { setSetting } = await import("@/lib/repo/settings"); setSetting("voice.vocab", String(fd.get("voice.vocab") ?? "").slice(0, 4000)); }
  if (every >= 5 && every <= 600) { const { setSetting } = await import("@/lib/repo/settings"); setSetting("tips.every", String(every)); }
  back("Збережено.", true, "caps");
}

// ---- GitHub (тільки читання)
export async function connectGithubAction(fd: FormData) {
  await requireUser();
  const token = String(fd.get("token") ?? "").trim();
  if (token.length < 20 || /\s/.test(token)) back("Токен виглядає неправильно — скопіюй його повністю.", false, "connectors&c=github");
  let msg = "", ok = false;
  try {
    const { connectGithub } = await import("@/lib/github");
    msg = `GitHub підключено: ${await connectGithub(token)}. Джері тепер бачить твої репозиторії.`; ok = true;
  } catch (e) { msg = e instanceof Error ? e.message : "Не вдалось"; }
  back(msg, ok, "connectors&c=github");
}

export async function disconnectGithubAction() {
  await requireUser();
  const { disconnectGithub } = await import("@/lib/github");
  disconnectGithub();
  back("GitHub відключено.", true, "connectors&c=github");
}

// Повний доступ до Google Диску (scope drive) — вмикається тут, діє після перепідключення
export async function driveFullAction(fd: FormData) {
  await requireUser();
  const { setSetting } = await import("@/lib/repo/settings");
  const on = String(fd.get("on")) === "on";
  setSetting("google.drive_full", on ? "on" : "off");
  back(on ? "Увімкнено. Натисни «Перепідключити» — Google попросить дозвіл на повний доступ до Диску." : "Вимкнено. Щоб прибрати дозвіл у Google зовсім — перепідключи.", true, "connectors&c=google");
}

export async function saveUsageLimitAction(fd: FormData) {
  await requireUser();
  const v = Number(String(fd.get("limit") ?? "").replace(",", ".").replace(/[^\d.]/g, ""));
  setSetting("usage.limit_month", Number.isFinite(v) && v > 0 ? String(v) : "");
  revalidatePath("/settings");
}

// «Вийти всюди»: нова епоха підпису сесій — усі пристрої (і цей) виходять; цей одразу входить заново паролем
export async function logoutEverywhereAction() {
  await requireUser();
  const { randomBytes } = await import("node:crypto");
  setEnvVar("SESSION_EPOCH", randomBytes(12).toString("hex"));
  const { cookies } = await import("next/headers");
  const { SESSION_COOKIE } = await import("@/lib/session");
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

export async function tgConfirmToggleAction(fd: FormData) {
  await requireUser();
  setSetting("auth.tg_confirm", fd.get("on") === "1" ? "" : "off");
  back(fd.get("on") === "1" ? "Вхід тепер з підтвердженням у Telegram." : "Підтвердження в Telegram вимкнено — вхід лише паролем.", true, "access");
}
