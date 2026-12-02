// Облік використання сервісів по функціях: наш (Client Ops) і звіти проєктів
import { db } from "../db";

const kyivDay = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
export function logServiceUsage(u: { service: string; feature: string; units: number; unit: string; credits?: number | null; cost_usd?: number | null; calls?: number | null; product_id?: number | null; day?: string }): void {
  try {
    db().prepare("INSERT INTO service_usage (service, product_id, feature, units, unit, credits, cost_usd, calls, day) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(u.service, u.product_id ?? null, u.feature.slice(0, 80), u.units, u.unit, u.credits ?? null, u.cost_usd ?? null, u.calls ?? null, u.day ?? kyivDay());
  } catch { /* облік не має ламати роботу */ }
}
export type UsageRow = { product_id: number | null; product_name: string | null; feature: string; unit: string; units: number; credits: number | null; cost_usd: number | null; n: number };
// За період: по проєкту і функції
export function serviceUsage(service: string, sinceDay: string): UsageRow[] {
  return db().prepare(`SELECT u.product_id, p.name product_name, u.feature, u.unit, SUM(u.units) units, SUM(u.credits) credits, SUM(u.cost_usd) cost_usd, COUNT(*) n
    FROM service_usage u LEFT JOIN products p ON p.id = u.product_id WHERE u.service = ? AND u.day >= ?
    GROUP BY u.product_id, u.feature, u.unit ORDER BY COALESCE(SUM(u.credits), SUM(u.units)) DESC`).all(service, sinceDay) as UsageRow[];
}
// Звіт проєкту (app.usage → data.services) за день: замінює попередній звіт цього проєкту за той самий день
export function replaceProjectUsage(productId: number, day: string, rows: { service: string; feature: string; units: number; unit: string; credits?: number | null; cost_usd?: number | null; calls?: number | null }[]): void {
  db().transaction(() => {
    db().prepare("DELETE FROM service_usage WHERE product_id = ? AND day = ?").run(productId, day);
    for (const r of rows) logServiceUsage({ ...r, product_id: productId, day });
  })();
}
