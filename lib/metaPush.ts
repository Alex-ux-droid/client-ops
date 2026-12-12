// Керування рекламою Meta з Client Ops (Marketing API, токен системного користувача з ads_management).
// Правило: усе, що НЕ витрачає гроші, — одразу (створити на паузі, пауза, зменшити бюджет, перейменувати).
// Усе, що витрачає гроші (увімкнути, підняти бюджет), — лише запит → кнопки ✓/✕ Саші в Telegram (mt:<id>:y|n).
import { db } from "./db";
import { logError } from "./log";
import { metaAll, metaGet, metaPost } from "./meta";
import { getFile, readFile } from "./repo/files";
import { listAccounts } from "./repo/meta";
import { adCode, addNote, cardsOf, cardTextsOf, getCampaign, isMotion, listAds, listAdsets, updateAd, updateAdset, updateCampaign, type Ad, type AdSet, type Campaign } from "./repo/campaigns";
import { adUrl } from "./campaigns";

const lines = (s: string) => s.split(/\n|,|;/).map((x) => x.trim()).filter(Boolean);
const cents = (n: number) => String(Math.round(n * 100)); // Meta приймає бюджети в мінімальних одиницях (центи)
const isoKyiv = (d: string, end = false) => new Date(`${d}T${end ? "23:59:00" : "00:00:00"}+02:00`).toISOString();

// ---------- кабінети: працюємо тільки з тими, що система бачить і не сховані
export function knownAccount(accountId: string) {
  const id = accountId.startsWith("act_") ? accountId : `act_${accountId}`;
  return listAccounts().find((a) => a.account_id === id && !a.hidden);
}
export function accountsOfClient(clientId: number) {
  return listAccounts().filter((a) => a.client_id === clientId && !a.hidden);
}
export function pagesOfClient(clientId: number) {
  return db().prepare("SELECT page_id, name FROM meta_pages WHERE client_id = ? AND hidden = 0 ORDER BY name").all(clientId) as { page_id: string; name: string }[];
}
export function formsOfPage(pageId: string) {
  return db().prepare("SELECT form_id, name, status FROM meta_lead_forms WHERE page_id = ? ORDER BY name").all(pageId) as { form_id: string; name: string; status: string }[];
}

// ---------- обʼєкт Meta (кампанія / група / оголошення): що це і чи наш кабінет
type Obj = { id: string; name: string; account_id: string; kind: "campaign" | "adset" | "ad"; status: string; daily_budget?: string; lifetime_budget?: string };
export async function metaObject(id: string): Promise<Obj> {
  const clean = String(id).replace(/\D/g, "");
  if (!clean) throw new Error("Нема id обʼєкта Meta");
  // metadata=1 каже тип вузла: campaign | adset | ad
  const t = await metaGet<{ metadata?: { type?: string } }>(clean, { metadata: "1", fields: "id" });
  const kind = t.metadata?.type === "adset" ? "adset" : t.metadata?.type === "ad" ? "ad" : t.metadata?.type === "campaign" ? "campaign" : null;
  if (!kind) throw new Error("Це не кампанія, група чи оголошення Meta");
  const fields = kind === "ad" ? "id,name,account_id,effective_status" : "id,name,account_id,effective_status,daily_budget,lifetime_budget";
  const o = await metaGet<{ id: string; name?: string; account_id?: string; effective_status?: string; daily_budget?: string; lifetime_budget?: string }>(clean, { fields });
  const acc = knownAccount(o.account_id ?? "");
  if (!acc) throw new Error("Цей обʼєкт не з кабінетів, які бачить Client Ops (або кабінет схований)");
  return { id: o.id, name: o.name ?? o.id, account_id: acc.account_id, kind, status: o.effective_status ?? "", daily_budget: o.daily_budget, lifetime_budget: o.lifetime_budget };
}

// ---------- безпечні дії (без грошей) — одразу
export async function pauseObject(id: string, why = ""): Promise<string> {
  const o = await metaObject(id);
  await metaPost(o.id, { status: "PAUSED" });
  logChange(o, `Пауза${why ? ` (${why})` : ""}`);
  return `«${o.name}» на паузі`;
}
export async function renameObject(id: string, name: string): Promise<string> {
  const o = await metaObject(id);
  if (!name.trim()) throw new Error("Порожня назва");
  await metaPost(o.id, { name: name.trim().slice(0, 400) });
  return `Перейменовано: «${name.trim()}»`;
}

// Бюджет: зменшення — одразу; збільшення — запит на ✓ у Telegram
export async function setBudget(id: string, amount: number, source: string): Promise<string> {
  if (!(amount > 0)) throw new Error("Бюджет має бути більше нуля");
  const o = await metaObject(id);
  const field = o.lifetime_budget && Number(o.lifetime_budget) > 0 ? "lifetime_budget" : "daily_budget";
  const cur = Number(o[field] ?? 0) / 100;
  if (o.kind === "ad") throw new Error("Бюджет є тільки в кампанії або групі");
  if (!cur) throw new Error("У цього обʼєкта нема свого бюджету (він на рівні кампанії або груп)");
  if (amount <= cur) {
    await metaPost(o.id, { [field]: cents(amount) });
    logChange(o, `Бюджет ${cur} → ${amount}`);
    return `Бюджет «${o.name}»: ${cur} → ${amount}`;
  }
  const rid = addChange(o, "budget", source, amount, field);
  await askOwner(rid, `💰 Підняти бюджет «${o.name}»: ${cur} → ${amount} ${field === "daily_budget" ? "на день" : "на весь час"}?`);
  return `Запит на підняття бюджету ${cur} → ${amount} надіслано Саші в Telegram (чекає ✓)`;
}

// Увімкнути — тільки запит; вмикає кнопка ✓ Саші
export async function requestActivate(id: string, source: string): Promise<string> {
  const o = await metaObject(id);
  const rid = addChange(o, "on", source);
  const what = o.kind === "campaign" ? "кампанію" : o.kind === "adset" ? "групу" : "оголошення";
  const budget = o.daily_budget ? ` · бюджет ${Number(o.daily_budget) / 100}/день` : o.lifetime_budget ? ` · бюджет ${Number(o.lifetime_budget) / 100} на весь час` : "";
  await askOwner(rid, `▶️ Увімкнути ${what} «${o.name}»${budget}? Після ✓ почнуться витрати.`);
  return `Запит на увімкнення «${o.name}» надіслано Саші в Telegram (чекає ✓)`;
}

function addChange(o: Obj, kind: "on" | "budget", source: string, amount?: number, field = ""): number {
  return Number(db().prepare("INSERT INTO meta_changes (object_id, object_name, account_id, kind, budget_field, amount, source) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(o.id, o.name, o.account_id, kind, field, amount ?? null, source).lastInsertRowid);
}
function logChange(o: Obj, text: string) {
  const c = db().prepare("SELECT id FROM cm_campaigns WHERE meta_campaign_id = ?").get(o.id) as { id: number } | undefined;
  if (c) addNote(c.id, "change", `Meta: ${text}`);
}
async function askOwner(rid: number, text: string) {
  const { tg, tgOwner } = await import("./telegram");
  const owner = tgOwner();
  if (!owner) throw new Error("Telegram не підключено — нема куди надіслати ✓");
  await tg("sendMessage", { chat_id: owner, text, reply_markup: { inline_keyboard: [[{ text: "✓ Так", callback_data: `mt:${rid}:y` }, { text: "✕ Ні", callback_data: `mt:${rid}:n` }]] } });
}

type Change = { id: number; object_id: string; object_name: string; kind: string; budget_field: string; amount: number | null; status: string };
export async function metaChangeCallback(q: { id: string; data?: string; from?: { id: number }; message?: { chat: { id: number }; message_id: number; text?: string } }): Promise<void> {
  const { tg, tgOwner } = await import("./telegram");
  const owner = q.from?.id != null && q.from.id === tgOwner();
  const [, id, ans] = (q.data ?? "").split(":");
  const ch = owner ? db().prepare("SELECT * FROM meta_changes WHERE id = ?").get(Number(id)) as Change | undefined : undefined;
  let note = owner ? "Вже розібрано" : "Не для тебе";
  if (ch && ch.status === "new") {
    if (ans !== "y") { setChange(ch.id, "skip", ""); note = "✕ Не вмикаю"; }
    else if (Date.now() - Date.parse(String((db().prepare("SELECT created_at FROM meta_changes WHERE id = ?").get(ch.id) as { created_at: string }).created_at).replace(" ", "T") + "Z") > 24 * 3600_000) {
      setChange(ch.id, "skip", "застарів"); note = "Запит старший за добу — попроси ще раз";
    } else {
      try {
        const o = await metaObject(ch.object_id);
        if (ch.kind === "on") {
          await metaPost(o.id, { status: "ACTIVE" });
          // разом з кампанією вмикаємо її групи й оголошення, створені на паузі з конструктора
          if (o.kind === "campaign") await activateChildren(o.id);
          logChange(o, "Увімкнено (✓ у Telegram)");
          note = `✓ Увімкнено «${o.name}»`;
        } else if (ch.kind === "budget" && ch.amount) {
          await metaPost(o.id, { [ch.budget_field || "daily_budget"]: cents(ch.amount) });
          logChange(o, `Бюджет → ${ch.amount} (✓ у Telegram)`);
          note = `✓ Бюджет «${o.name}» → ${ch.amount}`;
        }
        setChange(ch.id, "ok", "");
      } catch (e) {
        const m = e instanceof Error ? e.message : "помилка";
        setChange(ch.id, "error", m); note = `Не вийшло: ${m}`.slice(0, 190);
        logError("meta-change", e);
      }
    }
  }
  await tg("answerCallbackQuery", { callback_query_id: q.id, text: note.slice(0, 190) }).catch(() => {});
  if (owner && q.message) await tg("editMessageText", { chat_id: q.message.chat.id, message_id: q.message.message_id, text: `${q.message.text ?? ""}\n\n${note}`.slice(0, 4000) }).catch(() => {});
}
const setChange = (id: number, status: string, note: string) => db().prepare("UPDATE meta_changes SET status = ?, note = ? WHERE id = ?").run(status, note, id);

// Тільки ті групи/оголошення, що створив наш конструктор (решту Саша міг вимкнути навмисно)
async function activateChildren(metaCampaignId: string) {
  const c = db().prepare("SELECT id FROM cm_campaigns WHERE meta_campaign_id = ?").get(metaCampaignId) as { id: number } | undefined;
  if (!c) return;
  for (const s of listAdsets(c.id)) {
    if (s.meta_adset_id) await metaPost(s.meta_adset_id, { status: "ACTIVE" });
    for (const a of listAds(s.id)) if (a.meta_ad_id) await metaPost(a.meta_ad_id, { status: "ACTIVE" });
  }
  db().prepare("UPDATE cm_campaigns SET status = 'live', updated_at = datetime('now') WHERE id = ?").run(c.id);
}

// ---------- зведення для Claude / Джері: кабінети, кампанії, цифри 7 і 30 днів
export function metaSummary() {
  const day = (n: number) => new Date(Date.now() - n * 86400_000).toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
  const sum = (acc: string, since: string) => db().prepare(`SELECT ROUND(COALESCE(SUM(spend),0),2) spend, COALESCE(SUM(leads),0) leads, COALESCE(SUM(clicks),0) clicks, COALESCE(SUM(impressions),0) impressions
    FROM meta_daily WHERE account_id = ? AND date >= ?`).get(acc, since) as { spend: number; leads: number; clicks: number; impressions: number };
  return listAccounts().filter((a) => !a.hidden).map((a) => {
    const client = a.client_id ? (db().prepare("SELECT name FROM clients WHERE id = ?").get(a.client_id) as { name: string } | undefined)?.name ?? "" : "";
    const camps = db().prepare(`SELECT c.campaign_id, c.name, c.status, c.objective, c.daily_budget, c.lifetime_budget,
      ROUND(COALESCE((SELECT SUM(spend) FROM meta_daily d WHERE d.campaign_id = c.campaign_id AND d.date >= ?),0),2) spend_7d,
      COALESCE((SELECT SUM(leads) FROM meta_daily d WHERE d.campaign_id = c.campaign_id AND d.date >= ?),0) leads_7d
      FROM meta_campaigns c WHERE c.account_id = ? ORDER BY c.status = 'ACTIVE' DESC, spend_7d DESC`).all(day(6), day(6), a.account_id);
    return { account_id: a.account_id, name: a.name, currency: a.currency, account_status: a.account_status, client_id: a.client_id, client, last_sync: a.last_sync_at, last_error: a.last_error,
      d7: sum(a.account_id, day(6)), d30: sum(a.account_id, day(29)), campaigns: camps };
  });
}

// ---------- Конструктор → Meta: створити все на ПАУЗІ (повторний запуск докладає тільки те, чого ще нема)
const OBJ: Record<string, string> = { leads: "OUTCOME_LEADS", traffic: "OUTCOME_TRAFFIC" };
const SPECIAL: [RegExp, string][] = [[/житл|нерух|housing|квартир|жк/i, "HOUSING"], [/кредит|позик|фінанс|credit|financ/i, "FINANCIAL_PRODUCTS_SERVICES"], [/робот|ваканс|employ|job/i, "EMPLOYMENT"], [/політ|вибор|polit/i, "ISSUES_ELECTIONS_POLITICS"]];
export const specialOf = (s: string) => (s.trim() ? SPECIAL.filter(([r]) => r.test(s)).map(([, v]) => v) : []);

type Geo = { countries?: string[]; regions?: { key: string }[]; cities?: { key: string; radius?: number; distance_unit?: string }[] };
async function resolveGeo(text: string, warn: string[]): Promise<Geo> {
  const g: Geo = {};
  for (const raw of lines(text)) {
    if (/^(україна|ukraine|ua)$/i.test(raw)) { (g.countries ??= []).push("UA"); continue; }
    const m = raw.match(/^(.*?)\s*[+(]?\s*(\d{1,2})\s*(км|km)\)?$/i);
    const q = (m ? m[1] : raw).replace(/\s+(місто|м\.|обл\.?|область)$/i, "").trim();
    const r = await metaGet<{ data?: { key: string; name: string; type: string; country_code: string; region?: string }[] }>("search", { type: "adgeolocation", q, location_types: JSON.stringify(["city", "region"]), limit: "5" });
    const hit = (r.data ?? []).find((x) => x.country_code === "UA") ?? r.data?.[0];
    if (!hit) { warn.push(`Локацію «${raw}» Meta не знайшла — пропустив`); continue; }
    if (hit.type === "region") (g.regions ??= []).push({ key: hit.key });
    else (g.cities ??= []).push({ key: hit.key, radius: Math.min(80, Math.max(m ? Number(m[2]) : 17, 17)), distance_unit: "kilometer" });
  }
  return g;
}
async function resolveInterests(text: string, warn: string[]) {
  const out: { id: string; name: string }[] = [];
  for (const raw of lines(text).slice(0, 25)) {
    const r = await metaGet<{ data?: { id: string; name: string }[] }>("search", { type: "adinterest", q: raw, limit: "3" }).catch(() => ({ data: [] }));
    const hit = r.data?.find((x) => x.name.toLowerCase() === raw.toLowerCase()) ?? r.data?.[0];
    if (hit) out.push({ id: hit.id, name: hit.name }); else warn.push(`Інтерес «${raw}» не знайшовся в Meta — пропустив`);
  }
  return out;
}

async function uploadImage(accountId: string, fileId: number): Promise<string> {
  const f = getFile(fileId);
  const buf = f ? readFile(f) : null;
  if (!f || !buf) throw new Error(`Файл креативу #${fileId} не знайдено на сервері`);
  const r = await metaPost<{ images?: Record<string, { hash: string }> }>(`${accountId}/adimages`, { bytes: buf.toString("base64"), name: f.name ?? `file-${fileId}` });
  const h = Object.values(r.images ?? {})[0]?.hash;
  if (!h) throw new Error("Meta не повернула hash картинки");
  return h;
}

export type PushResult = { created: string[]; warnings: string[] };

// Перевірки ДО створення будь-чого (щоб не лишати напівкампанію)
export function pushProblems(c: Campaign): string[] {
  const p: string[] = [];
  if (!OBJ[c.objective]) p.push(`Ціль «${c.objective}» поки не відправляється — тільки Ліди (лід-форма) і Трафік (сайт)`);
  if (!c.meta_account_id) p.push("Обери рекламний кабінет");
  else if (!knownAccount(c.meta_account_id)) p.push("Кабінет не знайдено серед підключених");
  if (!c.meta_page_id) p.push("Обери сторінку Facebook");
  if (c.budget_level === "campaign" && !(c.budget && c.budget > 0)) p.push("Нема бюджету кампанії");
  if (c.budget_type === "lifetime" && !c.end_date) p.push("Бюджет «на весь час» потребує дати кінця");
  const sets = listAdsets(c.id);
  if (!sets.length) p.push("Нема жодної групи оголошень");
  for (const s of sets) {
    if (c.budget_level === "adset" && !(s.budget && s.budget > 0)) p.push(`Група «${s.name}»: нема бюджету`);
    if (c.objective === "leads" && s.conversion !== "form") p.push(`Група «${s.name}»: для Лідів поки тільки лід-форма (сайт/месенджер — вручну)`);
    if (c.objective === "leads" && !s.meta_form_id) p.push(`Група «${s.name}»: обери лід-форму Meta`);
    if (c.objective === "traffic" && s.conversion !== "site") p.push(`Група «${s.name}»: для Трафіку потрібен сайт`);
    if (!s.locations.trim()) p.push(`Група «${s.name}»: нема локацій`);
    const ads = listAds(s.id);
    if (!ads.length) p.push(`Група «${s.name}»: нема оголошень`);
    for (const a of ads) {
      if (a.meta_ad_id) continue;
      if (isMotion(a.format) || !cardsOf(a).length) p.push(`${adCode(a)}: потрібна картинка (відео поки — вручну)`);
      if (!a.primary_text.trim()) p.push(`${adCode(a)}: нема основного тексту`);
      if (c.objective === "traffic" && !adUrl(a, s)) p.push(`${adCode(a)}: нема посилання`);
    }
  }
  return p;
}

export async function pushCampaign(campaignId: number): Promise<PushResult> {
  const c = getCampaign(campaignId);
  if (!c) throw new Error("Кампанії нема");
  const problems = pushProblems(c);
  if (problems.length) throw new Error(problems.join(" · "));
  const acc = knownAccount(c.meta_account_id)!.account_id;
  const warn: string[] = [], created: string[] = [];
  const special = specialOf(c.special_category);
  const page = c.meta_page_id;
  const ig = await metaGet<{ instagram_business_account?: { id: string } }>(page, { fields: "instagram_business_account" }).then((x) => x.instagram_business_account?.id ?? "").catch(() => "");
  if (!ig) warn.push("У сторінки нема привʼязаного Instagram — оголошення підуть від імені сторінки");

  // 1. таргетинг і картинки — заздалегідь (помилка тут нічого не створює)
  const sets = listAdsets(c.id);
  const targ = new Map<number, Record<string, unknown>>();
  for (const s of sets) {
    if (s.meta_adset_id) continue;
    const geo = await resolveGeo(s.locations, warn);
    if (!geo.countries && !geo.regions && !geo.cities) throw new Error(`Група «${s.name}»: жодну локацію не знайдено`);
    const t: Record<string, unknown> = { geo_locations: geo, age_min: Math.max(18, s.age_min || 18), age_max: Math.min(65, s.age_max || 65), targeting_automation: { advantage_audience: s.advantage ? 1 : 0 } };
    if (special.length) { t.age_min = 18; t.age_max = 65; if (s.gender !== "all") warn.push(`«${s.name}»: у спецкатегорії стать не обирається — поставив усіх`); if (s.interests.trim()) warn.push(`«${s.name}»: у спецкатегорії Meta обмежує інтереси — можуть не прийняти`); }
    else if (s.gender === "male") t.genders = [1]; else if (s.gender === "female") t.genders = [2];
    const ints = s.interests.trim() ? await resolveInterests(s.interests, warn) : [];
    if (ints.length) t.flexible_spec = [{ interests: ints }];
    if (s.exclusions.trim()) warn.push(`«${s.name}»: виключення не перенесені — додай у Ads Manager, якщо треба`);
    if (s.audiences.trim()) warn.push(`«${s.name}»: власні аудиторії не перенесені — додай у Ads Manager`);
    if (s.placements && s.placements !== "advantage") warn.push(`«${s.name}»: плейсменти поставив автоматичні (Advantage+)`);
    targ.set(s.id, t);
  }
  const hashes = new Map<number, string>();
  for (const s of sets) for (const a of listAds(s.id)) if (!a.meta_ad_id) for (const fid of cardsOf(a)) if (!hashes.has(fid)) hashes.set(fid, await uploadImage(acc, fid));

  // 2. кампанія
  let mc = c.meta_campaign_id;
  if (!mc) {
    const p: Record<string, string> = { name: c.name, objective: OBJ[c.objective], status: "PAUSED", buying_type: "AUCTION", special_ad_categories: JSON.stringify(special) };
    if (special.length) p.special_ad_category_country = JSON.stringify(["UA"]);
    if (c.budget_level === "campaign") { p[c.budget_type === "lifetime" ? "lifetime_budget" : "daily_budget"] = cents(c.budget!); p.bid_strategy = "LOWEST_COST_WITHOUT_CAP"; }
    else p.is_adset_budget_sharing_enabled = "false";
    mc = (await metaPost<{ id: string }>(`${acc}/campaigns`, p)).id;
    updateCampaign(c.id, { meta_campaign_id: mc });
    created.push(`кампанія «${c.name}»`);
  }

  // 3. групи й оголошення
  for (const s of sets) {
    let ms = s.meta_adset_id;
    if (!ms) {
      const p: Record<string, string> = { name: s.name, campaign_id: mc, status: "PAUSED", billing_event: "IMPRESSIONS", targeting: JSON.stringify(targ.get(s.id)) };
      if (c.objective === "leads") { p.optimization_goal = "LEAD_GENERATION"; p.destination_type = "ON_AD"; p.promoted_object = JSON.stringify({ page_id: page }); }
      else { p.optimization_goal = "LANDING_PAGE_VIEWS"; p.destination_type = "WEBSITE"; }
      if (c.budget_level === "adset") { p[c.budget_type === "lifetime" ? "lifetime_budget" : "daily_budget"] = cents(s.budget!); p.bid_strategy = "LOWEST_COST_WITHOUT_CAP"; }
      if (c.start_date && c.start_date > new Date().toISOString().slice(0, 10)) p.start_time = isoKyiv(c.start_date);
      if (c.end_date) p.end_time = isoKyiv(c.end_date, true);
      ms = (await metaPost<{ id: string }>(`${acc}/adsets`, p)).id;
      updateAdset(s.id, { meta_adset_id: ms });
      created.push(`група «${s.name}»`);
    }
    for (const a of listAds(s.id)) {
      if (a.meta_ad_id) continue;
      const cr = (await metaPost<{ id: string }>(`${acc}/adcreatives`, { name: a.name, object_story_spec: JSON.stringify(storySpec(c, s, a, page, ig, hashes)) })).id;
      const ad = (await metaPost<{ id: string }>(`${acc}/ads`, { name: a.name, adset_id: ms, creative: JSON.stringify({ creative_id: cr }), status: "PAUSED" })).id;
      updateAd(a.id, { meta_ad_id: ad });
      created.push(`оголошення ${adCode(a)}`);
    }
  }
  updateCampaign(c.id, { meta_pushed_at: new Date().toISOString(), status: c.status === "live" ? "live" : "paused" });
  addNote(c.id, "change", `Відправлено в Meta на паузі: ${created.join(", ") || "нового нема"}${warn.length ? `. Увага: ${warn.join("; ")}` : ""}`);
  return { created, warnings: warn };
}

function storySpec(c: Campaign, s: AdSet, a: Ad, page: string, ig: string, hashes: Map<number, string>) {
  const ids = cardsOf(a);
  const form = c.objective === "leads" ? s.meta_form_id : "";
  const link = form ? "https://fb.me/" : adUrl(a, s);
  const cta = { type: a.cta || "LEARN_MORE", value: form ? { lead_gen_form_id: form } : { link } };
  const base: Record<string, unknown> = { page_id: page, ...(ig ? { instagram_user_id: ig } : {}) };
  if (ids.length > 1) {
    const ct = cardTextsOf(a);
    base.link_data = {
      link, message: a.primary_text, call_to_action: cta, multi_share_end_card: false,
      child_attachments: ids.map((id) => { const t = ct[String(id)] ?? {}; return { image_hash: hashes.get(id), link: form ? link : t.url || link, name: t.headline || a.headline, description: t.description || a.description, call_to_action: cta }; }),
    };
  } else {
    base.link_data = { image_hash: hashes.get(ids[0]), link, message: a.primary_text, name: a.headline, description: a.description, call_to_action: cta };
  }
  return base;
}

// Лід-форми сторінки — якщо в базі ще нема, підтягнути з Meta (потрібен токен сторінки)
export async function refreshForms(pageId: string): Promise<number> {
  const pages = await metaAll<{ id: string; access_token?: string }>("me/accounts", { fields: "id,access_token", limit: "100" });
  const pt = pages.find((p) => p.id === pageId)?.access_token;
  if (!pt) throw new Error("Нема доступу до сторінки");
  const forms = await metaAll<{ id: string; name: string; status: string }>(`${pageId}/leadgen_forms`, { fields: "id,name,status", limit: "100" }, pt);
  const ins = db().prepare("INSERT INTO meta_lead_forms (form_id, page_id, name, status) VALUES (?, ?, ?, ?) ON CONFLICT(form_id) DO UPDATE SET name = excluded.name, status = excluded.status");
  for (const f of forms) ins.run(f.id, pageId, f.name, f.status);
  return forms.length;
}
