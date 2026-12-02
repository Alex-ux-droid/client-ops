// Підключення проєкту до Client Ops: «Стандарт» (обовʼязкові пункти, галочки ставляться самі з реальних даних)
// і інструкція під конкретну систему (модель складає з паспорта проєкту + загальної інструкції Connect).
import Anthropic from "@anthropic-ai/sdk";
import { ai } from "./ai";
import { agentConfig } from "./agent/config";
import { autoOn } from "./agent/caps";
import { logError } from "./log";
import { getApiKey } from "./secrets";
import { db } from "./db";
import { getCrmLink } from "./repo/crm";
import { getProduct, listProducts, productClients, type Product } from "./repo/products";
import { getSetting, setSetting } from "./repo/settings";

export type StdItem = { key: string; label: string; why: string; ok: boolean; required: boolean };

// Продажі обовʼязкові лише системам, що працюють з лідами клієнта: CRM, бот заявок, сайт/лендінг з формою.
// Дивимось на назву й опис (не на фічі: там «заявки» трапляються й у внутрішніх систем — ProVector System 2.12)
export function needsSales(p: Product): boolean {
  const t = `${p.name} ${p.summary}`.toLowerCase();
  return /\bcrm\b|срм|бот заявок|лід-форм|воронк|сайт|лендінг|landing/.test(t);
}
// Інструкція складається у фоні після створення — 1–2 хв
export const guideBuilding = (p: Product) => !guideOf(p.id) && autoOn("connect_guide") && Date.now() - Date.parse(p.created_at.replace(" ", "T") + "Z") < 5 * 60_000;

// Скільки подій кожного типу за N днів
function seen(productId: number, days: number): Map<string, number> {
  const rows = db().prepare("SELECT event, COUNT(*) n FROM product_events WHERE product_id = ? AND received_at >= datetime('now', ?) GROUP BY event").all(productId, `-${days} days`) as { event: string; n: number }[];
  return new Map(rows.map((r) => [r.event, r.n]));
}
const usageDays = (productId: number) => (db().prepare("SELECT COUNT(*) n FROM service_usage WHERE product_id = ? AND day >= date('now', '-3 days')").get(productId) as { n: number }).n;

export function standard(p: Product): StdItem[] {
  const w7 = seen(p.id, 7), w30 = seen(p.id, 30), w3 = seen(p.id, 3);
  const any7 = [...w7.values()].some((n) => n > 0);
  const clientIds = [p.client_id, ...productClients(p.id).map((c) => c.client_id)].filter((x): x is number => !!x);
  const sales = needsSales(p);
  return [
    { key: "link", label: "Звʼязок", why: "програма щось надсилала за 7 днів", ok: any7, required: true },
    { key: "errors", label: "Помилки", why: "помилки йдуть у Client Ops (є хоч одна подія app.error або тестова)", ok: !!(w30.get("app.error") || w30.get("test")), required: true },
    { key: "release", label: "Релізи", why: "кожна нова версія шле app.release (за 30 днів)", ok: !!w30.get("app.release"), required: true },
    { key: "health", label: "Стан", why: "щодня app.health: що працює, що ні (за 3 дні)", ok: !!w3.get("app.health"), required: true },
    { key: "usage", label: "Витрати", why: "щодня звіт витрат сервісів (app.usage з services, за 3 дні)", ok: usageDays(p.id) > 0, required: true },
    { key: "sales", label: "Продажі", why: "ліди й продажі йдуть у картку клієнта (канал продажів підключено)", ok: clientIds.some((id) => !!getCrmLink(id)), required: sales },
  ].filter((x) => x.required);
}

// Інструкція під систему: зберігається в settings connect.guide.<id>
export const guideOf = (id: number) => getSetting(`connect.guide.${id}`) ?? "";
export const guideAt = (id: number) => getSetting(`connect.guide_at.${id}`) ?? "";

export async function buildGuide(productId: number, host: string): Promise<{ ok: boolean; error?: string }> {
  const p = getProduct(productId);
  const key = getApiKey();
  if (!p) return { ok: false, error: "Нема проєкту" };
  if (!key) return { ok: false, error: "Нема ключа Anthropic (Налаштування → Доступи)" };
  const kit = listProducts().find((x) => x.kit_md.includes("/api/app/"));
  if (!kit) return { ok: false, error: "Нема набору Client Ops Connect у Проєктах" };
  const { kitText } = await import("./products");
  const base = kitText(kit, host).replaceAll("<PRODUCT_ID>", String(p.id));
  const passport = [`Назва: ${p.name}`, p.summary && `Що це: ${p.summary}`, p.how && `Як працює: ${p.how}`, p.features && `Фічі:\n${p.features}`, p.stack && `Стек:\n${p.stack}`, p.links && `Посилання:\n${p.links}`].filter(Boolean).join("\n");
  const std = standard(p).map((s) => `- ${s.label}: ${s.why}`).join("\n");
  const system = `Ти готуєш для Claude Code інструкцію підключення конкретної системи до Client Ops (центральна система власника: контроль помилок, витрат, продажів).
Дано: паспорт системи і загальну інструкцію Client Ops Connect. Склади інструкцію САМЕ під цю систему:
- залиш тільки те, що стосується цієї системи (CRM — з продажами; сайт — заявки з форм і доступність; бот — повідомлення/заявки; внутрішня програма — без продажів);
- назви конкретні місця цієї системи, звідки брати помилки, релізи, стан і витрати сервісів (з її стеку: Supabase/Next/edge-функції, ElevenLabs, OpenAI тощо);
- ОБОВʼЯЗКОВИЙ СТАНДАРТ (виконати всі пункти):\n${std}
- залиш дослівно технічний контракт з загальної інструкції (адреса, PRODUCT_ID=${p.id}, заголовки, підпис, формат подій, розділи 4б, 4г, 4д і блок витяжки наприкінці);
- наприкінці — чек-лист «готово, коли…» по пунктах стандарту.
Українською, коротко, без води (до ~2500 слів; технічний контракт — дослівно, решту стискай). Поверни ТІЛЬКИ текст інструкції (markdown).`;
  try {
    const r = await ai("інструкція підключення", { apiKey: key, timeout: 180_000, maxRetries: 1 }).messages.create({
      model: agentConfig().model, max_tokens: 16000, system,
      messages: [{ role: "user", content: `ПАСПОРТ СИСТЕМИ:\n${passport}\n\nЗАГАЛЬНА ІНСТРУКЦІЯ CLIENT OPS CONNECT:\n${base}` }],
    });
    const text = r.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("").trim();
    if (!text) return { ok: false, error: "Порожня відповідь" };
    // Обрізана відповідь (ліміт довжини) — не зберігаємо пів інструкції (ProVector System 2.12 отримав текст, що обривався на 4г)
    if (r.stop_reason === "max_tokens") return { ok: false, error: "Інструкція вийшла задовга і обрізалась — натисни «Перескласти» ще раз" };
    setSetting(`connect.guide.${p.id}`, text);
    setSetting(`connect.guide_at.${p.id}`, new Date().toISOString());
    return { ok: true };
  } catch (e) {
    logError("connect-guide", e);
    return { ok: false, error: (e as Error).message.slice(0, 200) };
  }
}

// Після створення проєкту з паспорта — скласти інструкцію у фоні (тумблер auto.connect_guide)
export function buildGuideLater(productId: number, host: string): void {
  if (!autoOn("connect_guide")) return;
  void buildGuide(productId, host).catch((e) => logError("connect-guide", e));
}
