// Мої витрати: дата списання, валюта на кожному записі. «Чистими» = отримано мінус витрачено в одній валюті.
import { db } from "../db";

export const EXPENSE_CAT = { services: "Сервіси", people: "Люди / підрядники", ads: "Реклама (моя)", tax: "Податки", other: "Інше" } as const;
export type ExpenseCat = keyof typeof EXPENSE_CAT;
export type Expense = { id: number; client_id: number | null; client_name: string | null; amount: number; currency: string; spent_at: string; category: ExpenseCat; note: string };

// Код валюти з «Сервіси й доступи» (USD, UAH) → знак системи ($, ₴)
const SIGN: Record<string, string> = { USD: "$", EUR: "€", UAH: "₴", PLN: "zł" };
export const curSign = (c: string) => SIGN[c.toUpperCase()] ?? c;

export function addExpense(e: { amount: number; currency: string; spent_at: string; category?: string; note?: string; client_id?: number | null }): number {
  const cat = e.category && e.category in EXPENSE_CAT ? e.category : "other";
  return Number(db().prepare("INSERT INTO expenses (client_id, amount, currency, spent_at, category, note) VALUES (?, ?, ?, ?, ?, ?)")
    .run(e.client_id ?? null, e.amount, curSign(e.currency || "$"), e.spent_at, cat, (e.note ?? "").slice(0, 300)).lastInsertRowid);
}
export const deleteExpense = (id: number) => db().prepare("DELETE FROM expenses WHERE id = ?").run(id);
export function listExpenses(month: string): Expense[] {
  return db().prepare("SELECT e.*, c.name client_name FROM expenses e LEFT JOIN clients c ON c.id = e.client_id WHERE substr(e.spent_at, 1, 7) = ? ORDER BY e.spent_at DESC, e.id DESC").all(month) as Expense[];
}
// Сума за місяць по валютах
export function expensesByCurrency(month: string): Record<string, number> {
  const rows = db().prepare("SELECT currency, SUM(amount) v FROM expenses WHERE substr(spent_at, 1, 7) = ? GROUP BY currency").all(month) as { currency: string; v: number }[];
  return Object.fromEntries(rows.map((r) => [r.currency, Math.round(r.v * 100) / 100]));
}
// Витрачено по місяцях у валюті системи (для графіка поруч з «отримано»)
export function spentByMonth(months: string[], cur: string): Map<string, number> {
  const rows = db().prepare("SELECT substr(spent_at, 1, 7) m, SUM(amount) v FROM expenses WHERE currency = ? GROUP BY m").all(cur) as { m: string; v: number }[];
  const all = new Map(rows.map((r) => [r.m, r.v]));
  return new Map(months.map((m) => [m, all.get(m) ?? 0]));
}
