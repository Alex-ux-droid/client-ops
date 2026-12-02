// Автолагодження помилок (тумблер auto.auto_fix): нові проблеми програми → 10 хв тиші (збираємо пачку) → одна задача на GitHub
// з міткою client-ops-fix у репозиторії програми → її підхоплює Claude (GitHub Action) і робить PR. Задачу закрили → «Виправлено».
// Гроші, ключі, кабінети сервісів (plainError.who = "you") Claude не віддаємо — це картка «Потрібно від тебе».
import { autoOn } from "./agent/caps";
import { plainError } from "./appErrorText";
import { createIssue, ensureLabel, githubToken, issueState, repoOf } from "./github";
import { logError } from "./log";
import { getProduct } from "./repo/products";
import { pendingIncidents, setIncidentIssue, setIncidentStatus, workingIncidents, type Incident } from "./repo/incidents";
import { getSetting, setSetting } from "./repo/settings";

export const FIX_LABEL = "client-ops-fix";
const QUIET_MIN = 10;          // стільки чекаємо після останньої нової помилки, щоб узяти пачку
const RETRY_MS = 3600_000;     // після невдалої спроби — через годину
const toMs = (utc: string) => Date.parse(utc.replace(" ", "T") + "Z");

// Claude — лише те, що схоже на баг у коді: не гроші/ключі (you) і не тимчасові збої, що минають самі (nobody)
export const forClaude = (i: Incident) => { const w = plainError(i.summary)?.who; return w !== "you" && w !== "nobody"; };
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
- Якщо помилка не з коду (гроші на балансі, ключ, ліміт, кабінет стороннього сервісу) — код не чіпай, напиши в коментарі, що треба зробити власнику.
- Якщо одна причина сипле сотні однакових подій — виправ і саму причину, і групування (одна подія на причину за 10 хв з count).
- Відкрий PR з «Fixes #<номер цієї задачі>», у описі простими словами: що було, що виправив, як перевірив.
- Міграції бази, що можуть зачепити дані, — тільки окремим PR з поясненням.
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
  const { url } = await createIssue(repo, title.slice(0, 120), issueBody(p.name, list), [FIX_LABEL]);
  setIncidentIssue(list.map((i) => i.id), url);
  setSetting(`autofix.err.${productId}`, "");
  return url;
}

export async function autoFixTick(): Promise<void> {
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
  // Раз на 30 хв: чи закрили задачі на GitHub
  if (now - Number(getSetting("autofix.poll_at") ?? 0) < 30 * 60_000) return;
  setSetting("autofix.poll_at", String(now));
  const urls = new Map<string, number[]>();
  for (const i of workingIncidents()) urls.set(i.issue_url!, [...(urls.get(i.issue_url!) ?? []), i.id]);
  for (const [url, ids] of urls) {
    const st = await issueState(url).catch(() => null);
    if (st === "closed") for (const id of ids) setIncidentStatus(id, "fixed");
  }
}
