// Автолагодження помилок (тумблер auto.auto_fix): нові проблеми програми → 10 хв тиші (збираємо пачку) → одна задача на GitHub
// з міткою client-ops-fix у репозиторії програми → її підхоплює Claude (GitHub Action) і робить PR. Задачу закрили → «Виправлено».
// Гроші, ключі, кабінети сервісів (plainError.who = "you") Claude не віддаємо — це картка «Потрібно від тебе».
import { autoOn } from "./agent/caps";
import { plainError } from "./appErrorText";
import { createIssue, ensureLabel, githubToken, issueResult, repoOf } from "./github";
import { logError } from "./log";
import { getProduct } from "./repo/products";
import { listIncidents, pendingIncidents, setIncidentIssue, setIncidentResult, setIncidentStatus, workingIncidents, type Incident } from "./repo/incidents";
import { db } from "./db";
import { getSetting, setSetting } from "./repo/settings";

export const FIX_LABEL = "client-ops-fix";
export const OWNER_LABEL = "client-ops-owner"; // Claude ставить, коли не може/не має права злити сам
const QUIET_MIN = 2;           // коротка пауза після останньої нової помилки, щоб узяти пачку (Саша: «одразу на починку»)
const RETRY_MS = 3600_000;     // після невдалої спроби — через годину
const toMs = (utc: string) => Date.parse(utc.replace(" ", "T") + "Z");

// Claude — лише те, що схоже на баг у коді: не гроші/ключі (you) і не тимчасові збої, що минають самі (nobody)
export const forClaude = (i: Incident) => { const w = plainError(i.summary)?.who; return w !== "you" && w !== "nobody"; };
export type Stage = "you" | "new" | "claude" | "self" | "fixed";
// Разова «твоя» помилка, що не повторилась добу, — це збій, що минув сам (не вішаємо на Сашу)
export const stageOf = (i: Incident): Stage => {
  if (i.status === "fixed") return "fixed";
  if (i.needs_owner) return "you";
  if (i.status === "working" && i.issue_url) return "claude";
  if (forClaude(i)) return "new";
  const who = plainError(i.summary)?.who;
  return who === "you" && !(i.hits <= 1 && ((Date.now() - Date.parse(i.last_at.replace(" ", "T") + "Z")) / 3600_000) > 24) ? "you" : "self";
};
export const autoFixError = (productId: number) => getSetting(`autofix.err.${productId}`) ?? "";

function issueBody(name: string, list: Incident[]): string {
  const rows = list.map((i, n) => {
    const p = plainError(i.summary);
    return `${n + 1}. ${p ? `**${p.title}** — ` : ""}\`${i.summary.slice(0, 300)}\`\n   ×${i.hits} · вперше ${i.first_at} UTC · востаннє ${i.last_at} UTC${i.reopened ? ` · повернулась ${i.reopened} раз(и) після виправлення` : ""}`;
  });
  return `Client Ops зафіксував нові помилки в «${name}». Знайди причину кожної в коді й виправ.

${rows.join("\n")}

Правила:
- Однакові помилки з різними цифрами — одна причина.
- Якщо помилка не з коду (гроші на балансі, ключ, ліміт, кабінет стороннього сервісу) — код не чіпай, постав мітку client-ops-owner і напиши в коментарі, що зробити власнику.
- Якщо одна причина сипле сотні однакових подій — виправ і саму причину, і групування (одна подія на причину за 10 хв з count).
- Відкрий PR з «Fixes #<номер цієї задачі>» і злий його сам, коли перевірки зелені. Власник нічого не погоджує.
- Міграції бази — лише вперед (додати, не видаляти дані).
- Якщо при цьому знайшов, чого бракує в підключенні до Client Ops, — надішли подію app.lesson (див. інструкцію Client Ops Connect).`;
}

// Віддати Claude пачку проблем програми (з тику або кнопкою «Віддати Claude»)
export async function sendToClaude(productId: number, list: Incident[]): Promise<string> {
  const p = getProduct(productId);
  const repo = repoOf(p?.repo_url);
  if (!p || !repo) throw new Error("У програми не вказано репозиторій GitHub (Проєкти → програма → Редагувати → Репозиторій)");
  if (!githubToken()) throw new Error("GitHub не підключено (Налаштування → Конектори → GitHub)");
  const title = `Client Ops: ${list.length === 1 ? (plainError(list[0].summary)?.title ?? list[0].summary.slice(0, 80)) : `${list.length} помилки в ${p.name}`}`;
  await ensureLabel(repo, FIX_LABEL).catch(() => {});
  await ensureLabel(repo, OWNER_LABEL).catch(() => {});
  const { url } = await createIssue(repo, title.slice(0, 120), issueBody(p.name, list), [FIX_LABEL]);
  setIncidentIssue(list.map((i) => i.id), url);
  setSetting(`autofix.err.${productId}`, "");
  return url;
}

// Що реально від Саші — по програмах і по клієнтах (Центр рахує так само, як сторінка «Помилки»)
export function ownerCounts(): { byProduct: Map<number, number>; byClient: Map<number, number> } {
  const mine = listIncidents().filter((i) => stageOf(i) === "you");
  const byProduct = new Map<number, number>(), byClient = new Map<number, number>();
  for (const i of mine) byProduct.set(i.product_id, (byProduct.get(i.product_id) ?? 0) + 1);
  const pc = db().prepare("SELECT product_id, client_id FROM product_clients").all() as { product_id: number; client_id: number }[];
  for (const r of pc) { const n = byProduct.get(r.product_id); if (n) byClient.set(r.client_id, (byClient.get(r.client_id) ?? 0) + n); }
  return { byProduct, byClient };
}

// Збій, що минув сам (не код і не від Саші) і не повторювався добу, — закриваємо, щоб ніде не висів «проблемою»
function settleSelf(): void {
  for (const i of listIncidents()) if (stageOf(i) === "self" && Date.now() - Date.parse(i.last_at.replace(" ", "T") + "Z") > 24 * 3600_000) {
    setIncidentStatus(i.id, "fixed");
    setIncidentResult(i.id, { fixed: true, owner: false, note: "Тимчасовий збій, минув сам" });
  }
}

export async function autoFixTick(): Promise<void> {
  try { settleSelf(); } catch (e) { logError("auto-fix settle", e); }
  if (!autoOn("auto_fix") || !githubToken()) return;
  const now = Date.now();
  const byProduct = new Map<number, Incident[]>();
  for (const i of pendingIncidents().filter(forClaude)) byProduct.set(i.product_id, [...(byProduct.get(i.product_id) ?? []), i]);
  for (const [pid, list] of byProduct) {
    if (!repoOf(getProduct(pid)?.repo_url)) continue;
    const newest = Math.max(...list.map((i) => toMs(i.status_at)));
    if (now - newest < QUIET_MIN * 60_000) continue; // ще сиплеться — чекаємо пачку
    const tried = Number(getSetting(`autofix.try.${pid}`) ?? 0);
    if (now - tried < RETRY_MS) continue;
    setSetting(`autofix.try.${pid}`, String(now));
    try { await sendToClaude(pid, list.slice(0, 10)); }
    catch (e) { setSetting(`autofix.err.${pid}`, `${new Date().toISOString().slice(0, 16).replace("T", " ")} · ${(e as Error).message}`); logError("auto-fix", e); }
  }
  // Раз на 5 хв: що з задачами на GitHub — Claude злив (задача закрита) або просить власника (мітка client-ops-owner)
  if (now - Number(getSetting("autofix.poll_at") ?? 0) < 5 * 60_000) return;
  setSetting("autofix.poll_at", String(now));
  const urls = new Map<string, Incident[]>();
  for (const i of workingIncidents()) urls.set(i.issue_url!, [...(urls.get(i.issue_url!) ?? []), i]);
  for (const [url, list] of urls) {
    const r = await issueResult(url).catch(() => null);
    if (!r) continue;
    const fixed = r.state === "closed";
    if (!fixed && !(r.owner && !list[0].needs_owner)) continue; // ще працює або вже повідомили
    // витрати на одну задачу ділимо між її помилками, щоб сума за тиждень не множилась
    const cost = r.cost && { usd: r.cost.usd / list.length, tokens: Math.round(r.cost.tokens / list.length), min: r.cost.min / list.length };
    for (const i of list) setIncidentResult(i.id, { fixed, owner: r.owner, note: r.note, big: r.big, cost });
    if (r.big) { await tellBig(list, url, r.note).catch((e) => logError("auto-fix tg", e)); continue; }
    // зламаний робот — одне повідомлення на добу, а не на кожну задачу
    if (r.broken) { const day = new Date().toISOString().slice(0, 10); if (getSetting("autofix.broken_told") === day) continue; setSetting("autofix.broken_told", day); }
    await tellOwner(list, fixed, r.note).catch((e) => logError("auto-fix tg", e));
  }
}

// Велика поломка: робот не вклався в ліміт — готовий текст для чату Claude Code
async function tellBig(list: Incident[], url: string, note: string): Promise<void> {
  const { tg, tgOwner } = await import("./telegram");
  const owner = tgOwner();
  if (!owner) return;
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const titles = [...new Set(list.map((i) => plainError(i.summary)?.title ?? i.summary.slice(0, 90)))].slice(0, 3);
  const prompt = `Полагодь задачу ${url} до кінця: причина, виправлення, перевірки, злиття, викатка. Що вже спробував робот — у коментарях задачі.`;
  await tg("sendMessage", { chat_id: owner, parse_mode: "HTML", disable_web_page_preview: true,
    text: [`🧱 Велика поломка · ${esc(list[0].product_name ?? "")}`, ...titles.map((t) => `<b>${esc(t)}</b>`), note ? `\n${esc(note.slice(0, 400))}` : "", "\nРобот не вклався в ліміт. Встав у чат Claude Code:", `<code>${esc(prompt)}</code>`].filter(Boolean).join("\n") });
}

// Telegram: власник бачить лише «зʼявилась» (products.ts) і «вирішилась / потрібне твоє рішення» (тут)
async function tellOwner(list: Incident[], fixed: boolean, note: string): Promise<void> {
  const { tg, tgOwner } = await import("./telegram");
  const owner = tgOwner();
  if (!owner) return;
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const titles = [...new Set(list.map((i) => plainError(i.summary)?.title ?? i.summary.slice(0, 90)))].slice(0, 3);
  const head = fixed ? `✅ Вирішено · ${list[0].product_name ?? ""}` : `✋ Потрібне твоє рішення · ${list[0].product_name ?? ""}`;
  const text = [head, ...titles.map((t) => `<b>${esc(t)}</b>`), note ? `\n${esc(note)}` : fixed ? "\nClaude виправив і залив." : "", "\nhttps://ops.alexbentsa.com/errors"].filter(Boolean).join("\n");
  await tg("sendMessage", { chat_id: owner, text, parse_mode: "HTML", disable_web_page_preview: true });
}
