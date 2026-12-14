// Розділи картки клієнта: ліва «карта» на компʼютері і вкладки на телефоні беруть їх звідси
import { googleConnected } from "@/lib/google";
import { db } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/repo/settings";
import { getCrmLink } from "@/lib/repo/crm";
import type { ClientRow } from "@/lib/repo/clients";
import { clientPlaybooks } from "@/lib/repo/playbooks";
import type { ClientService } from "@/lib/repo/services";
import { listTasks } from "@/lib/repo/tasks";
import { accessCount } from "@/lib/repo/access";
import { chatsForClient } from "@/lib/repo/telegram";
import { SERVICES, type ServiceType } from "@/lib/services";
import { accountsForClient } from "@/lib/repo/meta";
import { listCompetitors } from "@/lib/repo/competitors";
import { hasAudit } from "@/lib/repo/audits";
const competitorsCount = (id: number) => listCompetitors(id).length;

// hidden — розділ без даних: не показуємо, поки Саша не ввімкне «+ Розділ» (settings client.tabs.<id>) або не відкриє його
// more — другорядний розділ: на компʼютері під «Ще», на телефоні тільки в сітці «Розділи» (аудит 14.11: живуть 4–5 вкладок із 15)
export type Section = { k: string; label: string; ico: string; group: string; badge?: number; svc?: boolean; hidden?: boolean; more?: boolean };
const MAIN = new Set(["overview", "strategy", "sales", "content", "telegram", "tasks"]);
const has = (sql: string, id: number) => { try { return !!db().prepare(sql).get(id); } catch { return false; } };
export const enabledTabs = (id: number) => (getSetting(`client.tabs.${id}`) ?? "").split(",").filter(Boolean);
export function enableClientTab(id: number, k: string): void {
  const cur = enabledTabs(id);
  if (!cur.includes(k)) setSetting(`client.tabs.${id}`, [...cur, k].join(","));
}

const SVC_ICO: Record<string, string> = {
  meta_ads: "megaphone", google_ads: "megaphone", tiktok_ads: "megaphone", website: "globe",
  crm: "users", telephony: "phone", sales_training: "book", automation: "zap",
};

export function clientSections(c: ClientRow, services: ClientService[]): Section[] {
  const tasks = listTasks("all", c.id).length;
  const pbs = clientPlaybooks(c.id).length;
  const on = enabledTabs(c.id);
  const hide = (k: string, hasData: boolean) => !hasData && !on.includes(k);
  // Аудит 30.11 («Користування»: 14 днів не відкривав) — показуються тільки після «+ Розділ», навіть з даними
  const off = (k: string) => !on.includes(k);
  const comp = competitorsCount(c.id), acc = accessCount(c.id);
  const list: Section[] = [
    { k: "overview", label: "Огляд", ico: "home", group: "" },
    { k: "strategy", label: "Стратегія", ico: "zap", group: "" },
    // Аудит (14.12): у головних для лідів і поки йде аудит; для решти — під «Ще»
    { k: "audit", label: "Аудит", ico: "compass", group: "" },
    { k: "sales", label: "Продажі", ico: "wallet", group: "", hidden: off("sales") && !getCrmLink(c.id) && !services.some((s) => s.type === "crm") },
    { k: "content", label: "Контент", ico: "sparkles", group: "" },
    { k: "brand", label: "Бренд", ico: "palette", group: "", hidden: off("brand") || hide("brand", has("SELECT 1 FROM brand WHERE client_id = ? AND (positioning || audience || offer || promise || tone || rules || notes) <> ''", c.id) || has("SELECT 1 FROM brand_colors WHERE client_id = ?", c.id) || has("SELECT 1 FROM brand_assets WHERE client_id = ?", c.id)) },
    { k: "competitors", label: "Конкуренти", ico: "flag", group: "", badge: comp || undefined, hidden: off("competitors") },
    ...services.map((s) => ({ k: s.type, label: SERVICES[s.type as ServiceType].label, ico: SVC_ICO[s.type] ?? "zap", group: "Послуги", svc: true })),
    ...(chatsForClient(c.id).length ? [{ k: "telegram", label: "Telegram", ico: "send", group: "Звʼязок", hidden: off("telegram") }] : []),
    // Пошта — тільки якщо в клієнта є email (і підключено Google)
    ...(c.email && googleConnected() ? [{ k: "mail", label: "Пошта", ico: "mail", group: "Звʼязок" }] : []),
    { k: "tasks", label: "Задачі", ico: "tasks", group: "Робота", badge: tasks },
    { k: "history", label: "Історія", ico: "clock", group: "Робота", hidden: off("history") },
    { k: "money", label: "Гроші", ico: "wallet", group: "Робота" },
    { k: "files", label: "Файли", ico: "folder", group: "Робота", hidden: hide("files", false) },
    { k: "access", label: "Сервіси й доступи", ico: "lock", group: "Робота", badge: acc || undefined },
    { k: "materials", label: "Матеріали", ico: "file", group: "Робота", hidden: hide("materials", false) },
    { k: "playbooks", label: "Плейбуки", ico: "book", group: "Робота", badge: pbs, hidden: off("playbooks") },
    { k: "setup", label: "Налаштування клієнта", ico: "gear", group: "Налаштування" },
  ];
  // Файли і старі Матеріали — тільки через «+ Розділ» (22.11: Саша ними не користується; матеріали тепер у «Контенті»)
  // Головне: Огляд, Стратегія, Продажі, послуги, Telegram, Задачі; решта — «Ще»
  const auditMain = c.status === "lead" || hasAudit(c.id);
  return list.map((x) => ({ ...x, more: !(MAIN.has(x.k) || x.svc || (x.k === "audit" && auditMain)) }));
}
