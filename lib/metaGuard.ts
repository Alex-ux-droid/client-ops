// Щоденна перевірка реклами (тумблер auto.meta_guard): о 9:00 Київ дивимось кабінети клієнтів,
// дорогі оголошення в кампаніях на ліди ставимо на паузу і пишемо Саші в Telegram з кнопкою «Повернути».
// Тільки пауза. Нічого не вмикаємо і не піднімаємо: «Повернути» = звичайний запит ✓ (mt:), вмикає Саша.
import { autoOn } from "./agent/caps";
import { db } from "./db";
import { logError } from "./log";
import { metaPost } from "./meta";
import { listAccounts } from "./repo/meta";
import { getSetting, setSetting } from "./repo/settings";

const LEAD_OBJ = ["OUTCOME_LEADS", "LEAD_GENERATION"];
const MAX_PAUSE = 3; // не більше 3 пауз на кабінет за ранок
const kyiv = (d = new Date()) => d.toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" });
const day = (n: number) => kyiv(new Date(Date.now() - n * 86400_000)).slice(0, 10);
const r2 = (n: number) => Math.round(n * 100) / 100;

type AdRow = { ad_id: string; name: string; adset_id: string; campaign_id: string; spend3: number; leads3: number };
export type GuardPick = AdRow & { why: string };
export type GuardReport = { account: string; client: string; currency: string; spend7: number; leads7: number; cpl14: number | null; paused: GuardPick[]; weak: GuardPick[] };

// Що слабке: за 3 дні (з сьогодні) витратило ≥ 2 ціни ліда (мін. 5) і 0 лідів; або ліди в 2,5 раза дорожчі за звичні (витрати ≥ 10)
export function pickWeak(accountId: string): { picks: GuardPick[]; cpl14: number | null } {
  const base = db().prepare(`SELECT COALESCE(SUM(d.spend),0) s, COALESCE(SUM(d.leads),0) l FROM meta_ad_daily d
    JOIN meta_ads a ON a.ad_id = d.ad_id JOIN meta_campaigns c ON c.campaign_id = a.campaign_id
    WHERE d.account_id = ? AND d.date >= ? AND c.objective IN (${LEAD_OBJ.map(() => "?").join(",")})`).get(accountId, day(13), ...LEAD_OBJ) as { s: number; l: number };
  const cpl14 = base.l ? base.s / base.l : null;
  const rows = db().prepare(`SELECT a.ad_id, a.name, a.adset_id, a.campaign_id, COALESCE(SUM(d.spend),0) spend3, COALESCE(SUM(d.leads),0) leads3
    FROM meta_ads a JOIN meta_campaigns c ON c.campaign_id = a.campaign_id LEFT JOIN meta_ad_daily d ON d.ad_id = a.ad_id AND d.date >= ?
    WHERE a.account_id = ? AND a.status = 'ACTIVE' AND c.status = 'ACTIVE' AND c.objective IN (${LEAD_OBJ.map(() => "?").join(",")})
    GROUP BY a.ad_id`).all(day(2), accountId, ...LEAD_OBJ) as AdRow[];
  const picks: GuardPick[] = [];
  for (const r of rows) {
    const cpl3 = r.leads3 ? r.spend3 / r.leads3 : null;
    if (!r.leads3 && r.spend3 >= (cpl14 ? Math.max(2 * cpl14, 5) : 15)) picks.push({ ...r, why: `3 дні без лідів, витрачено ${r2(r.spend3)}` });
    else if (cpl3 && cpl14 && cpl3 > 2.5 * cpl14 && r.spend3 >= 10) picks.push({ ...r, why: `лід по ${r2(cpl3)} проти звичних ${r2(cpl14)}` });
  }
  return { picks: picks.sort((a, b) => b.spend3 - a.spend3), cpl14 };
}

// Останнє активне оголошення в групі не чіпаємо — інакше стане вся група; тільки повідомляємо
function activeInAdset(adsetId: string, except: Set<string>): number {
  const ids = db().prepare("SELECT ad_id FROM meta_ads WHERE adset_id = ? AND status = 'ACTIVE'").all(adsetId) as { ad_id: string }[];
  return ids.filter((x) => !except.has(x.ad_id)).length;
}

export async function runGuard(opts: { dry?: boolean } = {}): Promise<GuardReport[]> {
  const out: GuardReport[] = [];
  for (const a of listAccounts().filter((x) => x.client_id && !x.hidden && x.account_status === 1)) { // борг / вимкнений кабінет не чіпаємо
    const client = (db().prepare("SELECT name FROM clients WHERE id = ?").get(a.client_id) as { name: string } | undefined)?.name ?? "";
    const t = db().prepare("SELECT ROUND(COALESCE(SUM(spend),0),2) s, COALESCE(SUM(leads),0) l FROM meta_daily WHERE account_id = ? AND date >= ?").get(a.account_id, day(6)) as { s: number; l: number };
    const { picks, cpl14 } = pickWeak(a.account_id);
    const rep: GuardReport = { account: a.name, client, currency: a.currency, spend7: t.s, leads7: t.l, cpl14: cpl14 == null ? null : r2(cpl14), paused: [], weak: [] };
    const gone = new Set<string>();
    for (const p of picks) {
      if (rep.paused.length >= MAX_PAUSE || !p.adset_id || activeInAdset(p.adset_id, gone) <= 1) { rep.weak.push(p); continue; }
      if (!opts.dry) {
        try {
          await metaPost(p.ad_id, { status: "PAUSED" });
          db().prepare("UPDATE meta_ads SET status = 'PAUSED' WHERE ad_id = ?").run(p.ad_id);
        } catch (e) { logError("meta-guard", e); rep.weak.push({ ...p, why: `${p.why} (паузу Meta не прийняла)` }); continue; }
      }
      gone.add(p.ad_id);
      rep.paused.push(p);
    }
    if (t.s || rep.paused.length || rep.weak.length) out.push(rep);
  }
  return out;
}

// Текст і кнопки «Повернути» (кожна — запит ✓ на увімкнення; вмикає тільки натиснення Саші)
async function sendReport(reps: GuardReport[]): Promise<void> {
  const { tg, tgOwner } = await import("./telegram");
  const owner = tgOwner();
  if (!owner || !reps.length) return;
  const lines: string[] = ["📊 Реклама зранку"];
  const kb: { text: string; callback_data: string }[][] = [];
  for (const r of reps) {
    const cpl = r.leads7 ? ` · лід ${r2(r.spend7 / r.leads7)}` : "";
    lines.push("", `${r.client || r.account}: 7 днів ${r.spend7} ${r.currency}, лідів ${r.leads7}${cpl}`);
    for (const p of r.paused) {
      lines.push(`⏸ Поставив на паузу «${p.name.slice(0, 60)}» — ${p.why}`);
      const rid = Number(db().prepare("INSERT INTO meta_changes (object_id, object_name, account_id, kind, source) VALUES (?, ?, ?, 'on', 'guard')").run(p.ad_id, p.name, "").lastInsertRowid);
      kb.push([{ text: `↩︎ Повернути «${p.name.slice(0, 28)}»`, callback_data: `mt:${rid}:y` }]);
    }
    for (const p of r.weak) lines.push(`⚠️ Слабке, але не чіпав «${p.name.slice(0, 60)}» — ${p.why}`);
  }
  if (!reps.some((r) => r.paused.length || r.weak.length)) lines.push("", "Нічого не чіпав — усе в нормі.");
  await tg("sendMessage", { chat_id: owner, text: lines.join("\n").slice(0, 4000), ...(kb.length ? { reply_markup: { inline_keyboard: kb } } : {}) });
}

// Раз на день о 9:00 Київ (після синку, що йде кожні 2 год)
export async function metaGuardTick(now = new Date()): Promise<void> {
  if (!autoOn("meta_guard")) return;
  await accountStatusTick().catch((e) => logError("meta-acc-status", e));
  const k = kyiv(now), today = k.slice(0, 10), hour = Number(k.slice(11, 13));
  if (hour < 9 || getSetting("meta_guard.last") === today) return;
  setSetting("meta_guard.last", today);
  try { await sendReport(await runGuard()); } catch (e) { logError("meta-guard", e); }
}

// Кабінет з боргом / вимкнений → знову активний (наприклад, клієнт оплатив): одразу пишемо Саші з кнопкою «Зупинити кампанії».
// Статус кабінету оновлює синк кожні 2 год (refreshAccounts), тут лише порівнюємо з попереднім.
export async function accountStatusTick(): Promise<void> {
  if (!autoOn("meta_guard")) return;
  for (const a of listAccounts().filter((x) => x.client_id && !x.hidden)) {
    const key = `meta.acc_status.${a.account_id}`, prev = getSetting(key), now = String(a.account_status ?? "");
    if (prev === now) continue;
    setSetting(key, now);
    if (prev == null || prev === "" || prev === "1" || now !== "1") continue;
    const client = (db().prepare("SELECT name FROM clients WHERE id = ?").get(a.client_id) as { name: string } | undefined)?.name ?? a.name;
    const active = db().prepare("SELECT COUNT(*) n FROM meta_campaigns WHERE account_id = ? AND status = 'ACTIVE'").get(a.account_id) as { n: number };
    const { tg, tgOwner } = await import("./telegram");
    const owner = tgOwner();
    if (!owner) continue;
    await tg("sendMessage", { chat_id: owner, text: `💳 ${client}: кабінет «${a.name}» знову активний — схоже, оплатили. Активних кампаній: ${active.n}, реклама може вже крутитись.`,
      ...(active.n ? { reply_markup: { inline_keyboard: [[{ text: "⏸ Зупинити кампанії", callback_data: `mg:${a.account_id.replace("act_", "")}` }]] } } : {}) }).catch((e) => logError("meta-acc-status", e));
  }
}

// Кнопка «Зупинити кампанії» — тільки власник; пауза всіх активних кампаній кабінету
export async function stopAccountCallback(q: { id: string; data?: string; from?: { id: number }; message?: { chat: { id: number }; message_id: number; text?: string } }): Promise<void> {
  const { tg, tgOwner } = await import("./telegram");
  const owner = q.from?.id != null && q.from.id === tgOwner();
  let note = "Не для тебе";
  if (owner) {
    const acc = `act_${(q.data ?? "").split(":")[1] ?? ""}`;
    const camps = listAccounts().some((x) => x.account_id === acc) ? db().prepare("SELECT campaign_id, name FROM meta_campaigns WHERE account_id = ? AND status = 'ACTIVE'").all(acc) as { campaign_id: string; name: string }[] : [];
    let ok = 0;
    for (const c of camps) {
      try { await metaPost(c.campaign_id, { status: "PAUSED" }); db().prepare("UPDATE meta_campaigns SET status = 'PAUSED' WHERE campaign_id = ?").run(c.campaign_id); ok++; } catch (e) { logError("meta-stop", e); }
    }
    note = camps.length ? `⏸ На паузі: ${ok} з ${camps.length}` : "Активних кампаній нема";
  }
  await tg("answerCallbackQuery", { callback_query_id: q.id, text: note }).catch(() => {});
  if (owner && q.message) await tg("editMessageText", { chat_id: q.message.chat.id, message_id: q.message.message_id, text: `${q.message.text ?? ""}\n\n${note}`.slice(0, 4000) }).catch(() => {});
}
