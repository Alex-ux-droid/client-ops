// Універсальний доступ до сутностей для Claude-конектора (MCP, record_*).
// Тільки таблиці з білого списку; колонки звіряються з PRAGMA (жодного SQL ззовні).
// Дані з зовнішніх джерел (Meta, CRM, Telegram, заявки) — тільки читання.
import { db } from "../db";

type Entity = {
  table: string;
  label: string;
  pk?: string; // за замовчуванням id
  search: string[];
  write?: boolean; // можна створювати і змінювати
  del?: "hard" | "trash"; // як видаляти (нема — не можна)
  locked?: string[]; // колонки, які тут не міняємо (для цього є окремий tool)
};

export const ENTITIES: Record<string, Entity> = {
  clients: { table: "clients", label: "Клієнти", search: ["name", "niche", "offer", "needs", "notes", "city", "owner_name"], write: true, del: "trash", locked: ["deleted_at"] },
  tasks: { table: "tasks", label: "Задачі", search: ["title", "details"], write: true, del: "hard", locked: ["gcal_event_id"] },
  task_items: { table: "task_items", label: "Кроки задачі (галочки)", search: ["text"], write: true, del: "hard" },
  task_links: { table: "task_links", label: "Посилання задачі", search: ["title", "url"], write: true, del: "hard" },
  work_log: { table: "work_log", label: "Історія робіт", search: ["what", "why", "result"], write: true, del: "hard" },
  payments: { table: "payments", label: "Оплати від клієнтів", search: ["note"], write: true, del: "hard" },
  expenses: { table: "expenses", label: "Витрати", search: ["category", "note"], write: true, del: "hard" },
  materials: { table: "materials", label: "Матеріали (чати, нотатки, дані)", search: ["title", "content"], write: true, del: "hard" },
  ideas: { table: "ideas", label: "Ідеї", search: ["text"], write: true, del: "hard" },
  meetings: { table: "meetings", label: "Зустрічі", search: ["title", "notes"], write: true, del: "hard" },
  playbooks: { table: "playbooks", label: "Плейбуки", search: ["title", "body_md", "tags", "description"], write: true, del: "hard" },
  playbook_steps: { table: "playbook_steps", label: "Кроки плейбука", search: ["title", "description"], write: true, del: "hard" },
  client_playbooks: { table: "client_playbooks", label: "Плейбуки клієнтів", search: [], write: true, del: "hard" },
  kb_articles: { table: "kb_articles", label: "База знань", search: ["title", "category", "body_md"], write: true, del: "hard" },
  client_memory: { table: "client_memory", label: "Памʼять по клієнту", pk: "client_id", search: ["text"], write: true },
  client_services: { table: "client_services", label: "Послуги клієнта", search: ["type", "notes", "details_json"], write: true, del: "hard" },
  client_folders: { table: "client_folders", label: "Папки клієнта", search: ["title", "url"], write: true, del: "hard" },
  client_access: { table: "client_access", label: "Сервіси й доступи (без паролів)", search: ["service", "login", "vault_name", "note", "purpose"], write: true, del: "hard" },
  client_access_log: { table: "client_access_log", label: "Журнал сервісу (оплати)", search: ["text"], write: true, del: "hard" },
  client_metrics: { table: "client_metrics", label: "Метрики клієнта", search: ["name", "source"], write: true, del: "hard" },
  strategy: { table: "strategy", label: "Стратегія: ціль і фокус", pk: "client_id", search: ["where_now", "goal", "focus", "insights"], write: true },
  strategy_parts: { table: "strategy_parts", label: "Стратегія: частини системи", search: ["title", "summary"], write: true, del: "hard" },
  strategy_items: { table: "strategy_items", label: "Стратегія: план, хроніка, знання", search: ["title", "body"], write: true, del: "hard" },
  strategy_path: { table: "strategy_path", label: "Стратегія: шлях (дірки→зелене)", search: ["title", "body"], write: true, del: "hard" },
  hypotheses: { table: "hypotheses", label: "Гіпотези", search: ["statement", "action", "result"], write: true, del: "hard" },
  audits: { table: "audits", label: "Аудити клієнтів", search: ["title", "summary", "data"], write: true, del: "hard" },
  brand: { table: "brand", label: "Брендбук", pk: "client_id", search: ["positioning", "audience", "offer", "tone", "notes"], write: true },
  brand_colors: { table: "brand_colors", label: "Кольори бренду", search: ["name", "hex"], write: true, del: "hard" },
  brand_fonts: { table: "brand_fonts", label: "Шрифти бренду", search: ["name"], write: true, del: "hard" },
  competitors: { table: "competitors", label: "Конкуренти", search: ["name", "site", "what", "pros", "cons"], write: true, del: "hard" },
  competitor_notes: { table: "competitor_notes", label: "Нотатки про конкурентів", search: ["text"], write: true, del: "hard" },
  content_pillars: { table: "content_pillars", label: "Контент: рубрики", search: ["name", "goal"], write: true, del: "hard" },
  // статус і час публікації — тільки через ✓ Саші в Telegram (автопостинг), тут не міняємо
  content_posts: { table: "content_posts", label: "Контент: пости", search: ["topic", "hook", "caption", "note"], write: true, del: "hard", locked: ["status", "scheduled_at", "published_at", "ig_media_id", "fb_post_id"] },
  cm_campaigns: { table: "cm_campaigns", label: "Конструктор кампаній (чернетки, ще не в Meta)", search: ["name", "idea", "notes"], write: true, del: "hard", locked: ["meta_campaign_id", "meta_account_id", "meta_page_id"] },
  cm_adsets: { table: "cm_adsets", label: "Конструктор: групи оголошень", search: ["name", "notes", "interests"], write: true, del: "hard", locked: ["meta_adset_id"] },
  cm_ads: { table: "cm_ads", label: "Конструктор: оголошення", search: ["name", "primary_text", "headline"], write: true, del: "hard", locked: ["meta_ad_id"] },
  cm_forms: { table: "cm_forms", label: "Конструктор: лід-форми", search: ["name", "questions", "notes"], write: true, del: "hard" },
  creative_prompts: { table: "creative_prompts", label: "Креативи (промпти CR-N)", search: ["title", "prompt", "notes"], write: true, del: "hard" },
  ad_changes: { table: "ad_changes", label: "Журнал змін реклами", search: ["what", "why", "result"], write: true, del: "hard" },
  ad_stats: { table: "ad_stats", label: "Цифри реклами вручну", search: ["platform", "note"], write: true, del: "hard" },
  products: { table: "products", label: "Проєкти (P-N)", search: ["name", "summary", "how", "next_step"], write: true, del: "hard" },
  product_items: { table: "product_items", label: "Записи проєкту", search: ["title", "body"], write: true, del: "hard" },
  product_requests: { table: "product_requests", label: "Правки проєктів (R-N)", search: ["text", "done_note"], write: true, del: "hard" },
  startups: { table: "startups", label: "Стартапи", search: ["name", "one_liner", "next_step"], write: true, del: "hard" },
  startup_items: { table: "startup_items", label: "Елементи стартапу", search: ["title", "body"], write: true, del: "hard" },
  org_items: { table: "org_items", label: "Розвиток організації", search: ["title", "body"], write: true, del: "hard" },
  promises: { table: "promises", label: "Обіцянки клієнтам", search: ["what", "quote"], write: true, del: "hard" },
  tips: { table: "tips", label: "Поради", search: ["title", "body", "topic"], write: true, del: "hard" },
  msg_templates: { table: "msg_templates", label: "Шаблони повідомлень клієнтам", search: ["title", "guide", "example"], write: true, del: "hard" },
  service_templates: { table: "service_templates", label: "Мої послуги (шаблони)", search: ["name", "about"], write: true, del: "hard" },
  tools: { table: "tools", label: "Інструменти", search: ["name", "category", "notes"], write: true, del: "hard" },
  confirm_queue: { table: "confirm_queue", label: "Черга «Підтверди»", search: ["title", "evidence"], write: true },
  incidents: { table: "incidents", label: "Помилки програм", search: ["summary", "fix_note"], write: true },
  dev_log: { table: "dev_log", label: "Журнал системи (запити, глюки)", search: ["title", "body"], write: true },
  // тільки читання: дані з зовнішніх систем і службові
  leads: { table: "leads", label: "Заявки з лід-форм Meta", search: ["name", "phone", "email", "form_name", "ad_name", "campaign_name"] },
  crm_leads: { table: "crm_leads", label: "CRM: ліди і продажі", pk: "crm_id", search: ["name", "phone", "status", "manager", "ad_name"] },
  crm_events: { table: "crm_events", label: "CRM: події", pk: "event_id", search: ["event", "summary"] },
  meta_accounts: { table: "meta_accounts", label: "Meta: кабінети", pk: "account_id", search: ["name", "business_name"] },
  meta_campaigns: { table: "meta_campaigns", label: "Meta: кампанії", pk: "campaign_id", search: ["name", "objective"] },
  meta_adsets: { table: "meta_adsets", label: "Meta: групи оголошень", pk: "adset_id", search: ["name"] },
  meta_ads: { table: "meta_ads", label: "Meta: оголошення", pk: "ad_id", search: ["name", "body"] },
  meta_changes: { table: "meta_changes", label: "Meta: зміни (пауза, бюджет, ✓)", search: ["object_name", "note"] },
  meta_pages: { table: "meta_pages", label: "Meta: сторінки", pk: "page_id", search: ["name"] },
  tg_chats: { table: "tg_chats", label: "Telegram: групи", pk: "chat_id", search: ["title"] },
  tg_messages: { table: "tg_messages", label: "Telegram: повідомлення", search: ["text", "from_name", "file_name"] },
  files: { table: "files", label: "Файли", search: ["name"] },
  changelog: { table: "changelog", label: "Оновлення системи", search: ["title", "body"] },
  api_usage: { table: "api_usage", label: "Витрати на Claude API", search: ["feature", "model"] },
  mcp_calls: { table: "mcp_calls", label: "Журнал викликів конектора", search: ["tool", "params"] },
};

// Ніколи не віддаємо і не пишемо (паролі в базі не зберігаються, але про всяк випадок)
const SECRET = /pass(word|wd)?$|token|secret|api_?key|invite_code/i;
const AUTO_COLS = new Set(["created_at", "updated_at"]);

type Row = Record<string, unknown>;

function ent(name: string): Entity & { pk: string } {
  const e = ENTITIES[name];
  if (!e) throw new Error(`Нема сутності «${name}». Список — record_entities.`);
  return { ...e, pk: e.pk ?? "id" };
}

const colCache = new Map<string, { name: string; type: string; notnull: number; dflt_value: unknown; pk: number }[]>();
export function columns(table: string) {
  if (!colCache.has(table)) colCache.set(table, db().prepare(`PRAGMA table_info(${table})`).all() as { name: string; type: string; notnull: number; dflt_value: unknown; pk: number }[]);
  return colCache.get(table)!;
}

function clean(row: Row | undefined): Row | null {
  if (!row) return null;
  for (const k of Object.keys(row)) if (SECRET.test(k)) row[k] = "[приховано]";
  return row;
}

export function entityList() {
  return Object.entries(ENTITIES).map(([key, e]) => {
    const pk = e.pk ?? "id";
    const cols = columns(e.table);
    return {
      entity: key, label: e.label, pk,
      access: e.write ? (e.del ? "читання, запис, видалення" + (e.del === "trash" ? " (у кошик на 30 днів)" : "") : "читання, запис") : "тільки читання",
      fields: cols.map((c) => c.name).filter((c) => !SECRET.test(c)).join(", "),
      locked: e.locked?.length ? e.locked.join(", ") : undefined,
      required: e.write ? cols.filter((c) => c.notnull && c.dflt_value == null && !c.pk && !AUTO_COLS.has(c.name)).map((c) => c.name).join(", ") || undefined : undefined,
    };
  });
}

function where(e: Entity & { pk: string }, filters: Row) {
  const names = new Set(columns(e.table).map((c) => c.name));
  const parts: string[] = [];
  const args: unknown[] = [];
  for (const [k, v] of Object.entries(filters ?? {})) {
    if (!names.has(k) || SECRET.test(k)) throw new Error(`Поле «${k}» не існує в ${e.table}`);
    if (v === null) parts.push(`${k} IS NULL`);
    else { parts.push(`${k} = ?`); args.push(typeof v === "boolean" ? Number(v) : v); }
  }
  return { parts, args };
}

function orderOf(e: Entity & { pk: string }, order?: string): string {
  const names = new Set(columns(e.table).map((c) => c.name));
  const m = (order ?? "").match(/^(\w+)(?:\s+(asc|desc))?$/i);
  if (m && names.has(m[1])) return `${m[1]} ${m[2]?.toUpperCase() === "ASC" ? "ASC" : "DESC"}`;
  return names.has("id") ? "id DESC" : `${e.pk} DESC`;
}

export function listRecords(entity: string, opts: { filters?: Row; query?: string; limit?: number; offset?: number; order?: string } = {}) {
  const e = ent(entity);
  const w = where(e, opts.filters ?? {});
  const q = (opts.query ?? "").trim().toLowerCase();
  if (q) {
    const cols = e.search.length ? e.search : [e.pk];
    w.parts.push(`(${cols.map((c) => `ulower(CAST(${c} AS TEXT)) LIKE ?`).join(" OR ")})`);
    for (let i = 0; i < cols.length; i++) w.args.push(`%${q}%`);
  }
  const limit = Math.min(200, Math.max(1, Math.trunc(opts.limit ?? 50)));
  const offset = Math.max(0, Math.trunc(opts.offset ?? 0));
  const sqlWhere = w.parts.length ? `WHERE ${w.parts.join(" AND ")}` : "";
  const total = (db().prepare(`SELECT COUNT(*) n FROM ${e.table} ${sqlWhere}`).get(...w.args) as { n: number }).n;
  const rows = db().prepare(`SELECT * FROM ${e.table} ${sqlWhere} ORDER BY ${orderOf(e, opts.order)} LIMIT ? OFFSET ?`).all(...w.args, limit, offset) as Row[];
  return { entity, total, offset, count: rows.length, rows: rows.map((r) => clean(r)) };
}

export function getRecord(entity: string, id: unknown): Row | null {
  const e = ent(entity);
  return clean(db().prepare(`SELECT * FROM ${e.table} WHERE ${e.pk} = ?`).get(id) as Row | undefined);
}

function writable(e: Entity & { pk: string }, data: Row, creating: boolean): Row {
  if (!e.write) throw new Error(`«${e.label}» — тільки читання (дані з зовнішньої системи або службові).`);
  const cols = new Map(columns(e.table).map((c) => [c.name, c]));
  const out: Row = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    const c = cols.get(k);
    if (!c) throw new Error(`Поле «${k}» не існує в ${e.table}. Поля: ${[...cols.keys()].join(", ")}`);
    if (SECRET.test(k)) throw new Error("Паролі й токени в базу не пишемо — тільки назва запису в Bitwarden (bitwarden_ref / vault_name).");
    if (e.locked?.includes(k)) throw new Error(`Поле «${k}» тут не міняється: публікація посту — тільки після ✓ Саші, звʼязки з Meta — через meta_manage.`);
    if (AUTO_COLS.has(k)) continue;
    if (k === e.pk && (!creating || e.pk === "id")) continue;
    out[k] = typeof v === "boolean" ? Number(v) : v !== null && typeof v === "object" ? JSON.stringify(v) : v;
  }
  if (!Object.keys(out).length) throw new Error("Нема полів для запису");
  return out;
}

export function createRecord(entity: string, data: Row): Row | null {
  const e = ent(entity);
  const row = writable(e, data, true);
  const keys = Object.keys(row);
  const r = db().prepare(`INSERT INTO ${e.table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).run(...keys.map((k) => row[k]));
  const id = e.pk === "id" ? r.lastInsertRowid : row[e.pk];
  return getRecord(entity, id);
}

export function updateRecord(entity: string, id: unknown, data: Row): Row | null {
  const e = ent(entity);
  if (!getRecord(entity, id)) throw new Error(`Запису ${e.pk}=${id} нема в «${e.label}»`);
  const row = writable(e, data, false);
  const keys = Object.keys(row);
  const hasUpd = columns(e.table).some((c) => c.name === "updated_at");
  db().prepare(`UPDATE ${e.table} SET ${keys.map((k) => `${k} = ?`).join(", ")}${hasUpd ? ", updated_at = datetime('now')" : ""} WHERE ${e.pk} = ?`).run(...keys.map((k) => row[k]), id);
  return getRecord(entity, id);
}

/** Що буде видалено (для превʼю) */
export function deletePlan(entity: string, id: unknown): { label: string; mode: "hard" | "trash"; row: Row } {
  const e = ent(entity);
  if (!e.write || !e.del) throw new Error(`«${e.label}» не видаляється через конектор.`);
  const row = getRecord(entity, id);
  if (!row) throw new Error(`Запису ${e.pk}=${id} нема в «${e.label}»`);
  return { label: e.label, mode: e.del, row };
}

export function deleteRecord(entity: string, id: unknown): void {
  const e = ent(entity);
  if (!e.write || !e.del) throw new Error(`«${e.label}» не видаляється через конектор.`);
  db().prepare(`DELETE FROM ${e.table} WHERE ${e.pk} = ?`).run(id);
}
