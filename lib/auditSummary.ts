// «Підсумок від Джері» для аудиту: висновок, слабкі місця, швидкі перемоги, чернетка пропозиції, задачі.
import { askJson, asText } from "./llmJson";
import { auditText, type AuditSummary } from "./audit";
import { getAudit, listPhotos, saveAuditSummary } from "./repo/audits";
import { getClient } from "./repo/clients";

const SYSTEM = `Ти — Джері, помічник Саші. Саша — маркетолог-підрядник: Facebook/Instagram-реклама, сайти, налаштування відділів продажу (CRM, телефонія, скрипти, навчання).
Саша провів аудит нового клієнта. Зроби підсумок для Саші простою українською, коротко, без води і без вигадок: спирайся тільки на те, що в аудиті. Чого не вистачає для рішення — так і скажи (в weak або summary).
Поверни ТІЛЬКИ JSON:
{"summary":"3–6 речень: хто клієнт, де він зараз, головна проблема, з чого почати",
 "weak":["слабке місце / ризик — до 7 пунктів"],
 "quick":["що можна зробити за 1–2 тижні з помітним ефектом — до 5"],
 "proposal":["пункт пропозиції клієнту: що робимо і навіщо (з ціною, якщо Саша вказав) — по порядку впровадження"],
 "tasks":["конкретна задача для Саші на найближчі 2 тижні, починається з дієслова — до 8"]}`;

export async function auditSummary(auditId: number): Promise<AuditSummary> {
  const a = getAudit(auditId);
  if (!a) throw new Error("Аудиту нема");
  const c = getClient(a.client_id);
  const body = auditText(a.data, { photos: listPhotos(a.id) });
  if (body.length < 40) throw new Error("Аудит майже порожній — заповни картку і хоча б пару напрямків");
  const r = await askJson<Record<string, unknown>>(SYSTEM, `Клієнт: ${c?.name ?? ""}${c?.niche ? ` (${c.niche})` : ""}\n\n${body}`, { maxTokens: 6000, effort: "medium" });
  const arr = (v: unknown) => (Array.isArray(v) ? v.map(asText) : asText(v).split("\n")).map((x) => x.replace(/^[-•\d.)\s]+/, "").trim()).filter(Boolean).slice(0, 12);
  const s: AuditSummary = { summary: asText(r.summary).trim(), weak: arr(r.weak), quick: arr(r.quick), proposal: arr(r.proposal), tasks: arr(r.tasks), at: new Date().toISOString() };
  saveAuditSummary(a.id, s);
  return s;
}
