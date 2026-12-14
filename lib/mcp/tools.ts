// Tools Claude-конектора (MCP): усі інструменти Джері (з тумблерами «Можливостей») + універсальні record_*.
// Небезпечне (видалення, гроші в рекламі, повідомлення клієнтам) — у два кроки: без confirm:true тільки превʼю.
import { TOOLS, runTool } from "../agent/tools";
import { capOfTool, toolAllowed } from "../agent/caps";
import { isToolImages } from "../agent/images";
import type { ChatAction } from "../repo/chat";
import { createRecord, deletePlan, deleteRecord, ENTITIES, entityList, getRecord, listRecords, updateRecord } from "../repo/records";
import { getClientRow, trashClient } from "../repo/clients";
import { getTask } from "../repo/tasks";

type Input = Record<string, unknown>;
type Schema = { type: "object"; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
export type McpTool = { name: string; title?: string; description: string; inputSchema: Schema; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; openWorldHint?: boolean } };
export type McpContent = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

const CONFIRM = { type: "boolean", description: "true — виконати. Без нього повертається тільки превʼю «що буде зроблено» (нічого не змінюється)." };
const DELETE_TOOLS = new Set(["delete_task", "delete_record", "delete_client", "remove_service", "lab_delete_option", "record_delete"]);
const ENTITY_ENUM = Object.keys(ENTITIES);

const enumOf = (schema: Schema, key: string): string[] => {
  const p = schema.properties?.[key] as { enum?: string[] } | undefined;
  return Array.isArray(p?.enum) ? p.enum : [];
};

/** Чи може tool бути небезпечним (тоді в схемі є confirm) */
function canBeDangerous(name: string, schema: Schema): boolean {
  return DELETE_TOOLS.has(name) || name === "meta_manage" || name === "telegram_group_send" || enumOf(schema, "action").includes("delete");
}

/** Чому цей конкретний виклик небезпечний (null — безпечний) */
export function dangerOf(name: string, input: Input): string | null {
  const a = String(input.action ?? "");
  if (DELETE_TOOLS.has(name) || a === "delete") return "видалення";
  if (name === "meta_manage" && ["budget", "activate", "push"].includes(a)) return "реклама: гроші";
  if (name === "telegram_group_send") return "повідомлення клієнту в Telegram-групу";
  return null;
}

// ---------- свої tools конектора (крім інструментів Джері)
const str = (description: string) => ({ type: "string", description });
const int = (description: string) => ({ type: "integer", description });
const obj = (properties: Record<string, unknown>, required: string[] = []): Schema => ({ type: "object", properties, required, additionalProperties: false });
const ENTITY = { type: "string", enum: ENTITY_ENUM, description: "Сутність (список з полями — record_entities)" };
const ID = { type: ["integer", "string"], description: "Первинний ключ запису (зазвичай id; для деяких — client_id, ad_id тощо, див. record_entities)" };

const OWN: McpTool[] = [
  { name: "record_entities", title: "Сутності бази", description: "Довідник: усі сутності, до яких є універсальний доступ record_*, — назва, первинний ключ, поля, що обовʼязкове при створенні, що можна (читання / запис / видалення). Викликай перед record_create/record_update, щоб знати поля. Повертає масив.", inputSchema: obj({}), annotations: { readOnlyHint: true } },
  { name: "record_list", title: "Список записів", description: "Список записів сутності з фільтром за точними значеннями полів (filters, напр. {\"client_id\": 3, \"status\": \"todo\"}), сортуванням (order, напр. \"due_date asc\") і сторінками (limit до 200, offset). Повертає {total, count, rows}.", inputSchema: obj({ entity: ENTITY, filters: { type: "object", description: "Поле → точне значення (null — порожнє)" }, order: str("Поле і напрям: \"created_at desc\""), limit: int("До 200, за замовчуванням 50"), offset: int("Пропустити N") }, ["entity"]), annotations: { readOnlyHint: true } },
  { name: "record_search", title: "Пошук записів", description: "Пошук тексту в сутності (без регістру, кирилиця теж) по її текстових полях, можна разом з filters. Для пошуку по всій системі одразу — tool search. Повертає {total, count, rows}.", inputSchema: obj({ entity: ENTITY, query: str("Що шукати"), filters: { type: "object", description: "Додатково: поле → точне значення" }, limit: int("До 200") }, ["entity", "query"]), annotations: { readOnlyHint: true } },
  { name: "record_get", title: "Один запис", description: "Отримати один запис сутності за первинним ключем. Повертає всі поля (секретні приховано).", inputSchema: obj({ entity: ENTITY, id: ID }, ["entity", "id"]), annotations: { readOnlyHint: true } },
  { name: "record_create", title: "Створити запис", description: "Створити запис у сутності (тільки ті, де record_entities каже «запис»). data — поле → значення; обовʼязкові поля — у record_entities.required. Для клієнтів, задач, оплат краще спеціальні tools (create_client, create_task, add_payment) — вони ведуть історію і календар. Паролі не приймаються. Повертає створений запис.", inputSchema: obj({ entity: ENTITY, data: { type: "object", description: "Поле → значення" } }, ["entity", "data"]), annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "record_update", title: "Змінити запис", description: "Змінити поля запису (тільки передані). Заблоковані поля (record_entities.locked: статус публікації посту, звʼязки з Meta тощо) міняються лише своїми tools з підтвердженням. Повертає оновлений запис.", inputSchema: obj({ entity: ENTITY, id: ID, data: { type: "object", description: "Поле → нове значення" } }, ["entity", "id", "data"]), annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "record_delete", title: "Видалити запис", description: "Видалити запис (два кроки: без confirm:true — превʼю, що саме зникне). Клієнт іде в кошик на 30 днів, решта — назавжди. Дані Meta/CRM/Telegram не видаляються. Повертає {ok}.", inputSchema: obj({ entity: ENTITY, id: ID, confirm: CONFIRM }, ["entity", "id"]), annotations: { readOnlyHint: false, destructiveHint: true } },
  { name: "jerry_ask", title: "Запитати Джері", description: "Написати Джері (помічник усередині Client Ops) — як у чаті системи: він бачить контекст клієнта, памʼять і сам викликає свої інструменти. Корисно для «зроби як зазвичай» і складних задач з памʼяттю системи. Коштує кредитів Anthropic API (≈1–5 центів). Розмова зберігається в чаті Client Ops. Повертає {reply, actions}.", inputSchema: obj({ text: str("Повідомлення Джері"), client_id: int("Якщо розмова про конкретного клієнта") }, ["text"]), annotations: { readOnlyHint: false, openWorldHint: true } },
  { name: "client_report_link", title: "Посилання на звіт клієнту", description: "Публічний звіт клієнту по рекламі (/r/…): action get — поточне посилання, on — увімкнути (діє 90 днів), renew — нове посилання (старе перестане працювати), off — вимкнути. Повертає {url, expires}.", inputSchema: obj({ client_id: int("ID клієнта"), action: { type: "string", enum: ["get", "on", "renew", "off"] } }, ["client_id", "action"]), annotations: { readOnlyHint: false } },
];

let cached: McpTool[] | null = null;
function jerryTools(): McpTool[] {
  return (TOOLS as unknown as { name: string; description?: string; input_schema: Schema }[]).map((t) => {
    const schema: Schema = JSON.parse(JSON.stringify(t.input_schema ?? { type: "object", properties: {} }));
    schema.properties ??= {};
    const risky = canBeDangerous(t.name, schema);
    if (risky) schema.properties.confirm = CONFIRM;
    const cap = capOfTool(t.name);
    return {
      name: t.name,
      description: `${t.description ?? ""}${risky ? "\n⚠ Видалення / гроші / повідомлення клієнту — у два кроки: без confirm:true повертає тільки превʼю." : ""}`,
      inputSchema: schema,
      annotations: { readOnlyHint: !cap, destructiveHint: risky },
    };
  });
}

/** Список tools для tools/list (вимкнене в «Можливостях» — не показуємо) */
export function mcpTools(): McpTool[] {
  cached ??= [...jerryTools(), ...OWN];
  return cached.filter((t) => toolAllowed(t.name));
}

// ---------- превʼю небезпечних дій
async function preview(name: string, input: Input, why: string): Promise<Record<string, unknown>> {
  const base = { preview: true, danger: why, tool: name, params: input, next: "Нічого не змінено. Покажи Саші, що буде зроблено; виконати — той самий виклик з confirm: true." };
  try {
    if (name === "record_delete") {
      const p = deletePlan(String(input.entity), input.id);
      return { ...base, will_do: `${p.mode === "trash" ? "У кошик на 30 днів" : "Видалити назавжди"}: «${p.label}» → ${JSON.stringify(p.row).slice(0, 600)}` };
    }
    if (name === "delete_task") { const t = getTask(Number(input.task_id)); return { ...base, will_do: t ? `Видалити назавжди задачу «${t.title}»` : "Задачі з таким id нема" }; }
    if (name === "delete_client") { const c = getClientRow(Number(input.client_id)); return { ...base, will_do: c ? `Клієнт «${c.name}» — у кошик на 30 днів (повернути: Клієнти → Архів)` : "Клієнта нема" }; }
    if (name === "meta_manage") {
      const { metaObject } = await import("../metaPush");
      const a = String(input.action);
      if (a === "push") return { ...base, will_do: `Створити в Meta кампанію з конструктора (campaign_id ${input.campaign_id}) — усе на ПАУЗІ, гроші не витрачаються, доки не увімкнеш` };
      const o = await metaObject(String(input.id));
      if (a === "activate") return { ...base, will_do: `Увімкнути «${o.name}» (${o.kind}, зараз ${o.status}). Після confirm піде запит Саші в Telegram — вмикає тільки його ✓` };
      const field = o.lifetime_budget && Number(o.lifetime_budget) > 0 ? "lifetime_budget" : "daily_budget";
      const cur = Number(o[field as "daily_budget"] ?? 0) / 100;
      const amount = Number(input.amount);
      return { ...base, will_do: `Бюджет «${o.name}» (${field === "daily_budget" ? "на день" : "на весь час"}): ${cur} → ${amount}. ${amount > cur ? "Збільшення — після confirm піде запит на ✓ Саші в Telegram" : "Зменшення — одразу після confirm"}` };
    }
    if (name === "telegram_group_send") return { ...base, will_do: `Надіслати в Telegram-групу клієнта ${input.client_id}: «${String(input.text ?? "").slice(0, 500)}»${input.file_id ? ` + файл ${input.file_id}` : ""}` };
  } catch (e) {
    return { ...base, will_do: `Не вдалось підготувати превʼю: ${e instanceof Error ? e.message : String(e)}` };
  }
  return { ...base, will_do: `${why}: ${name} з параметрами вище` };
}

// ---------- виклик
export type CallResult = { content: McpContent[]; isError?: boolean; status: "ok" | "error" | "preview"; logResult: unknown };

const text = (v: unknown): McpContent => ({ type: "text", text: typeof v === "string" ? v : JSON.stringify(v, null, 1) });

export async function callTool(name: string, rawInput: Input): Promise<CallResult> {
  const input: Input = { ...(rawInput ?? {}) };
  const confirmed = input.confirm === true;
  delete input.confirm;
  const tool = mcpTools().find((t) => t.name === name);
  if (!tool) {
    const off = cached?.some((t) => t.name === name) || TOOLS.some((t) => t.name === name);
    const msg = off ? `Tool «${name}» вимкнено в Client Ops: Налаштування → «Можливості» (${capOfTool(name)?.label ?? ""}).` : `Нема tool «${name}»`;
    return { content: [text(msg)], isError: true, status: "error", logResult: msg };
  }
  const why = dangerOf(name, input);
  if (why && !confirmed) {
    const p = await preview(name, input, why);
    return { content: [text(p)], status: "preview", logResult: p };
  }
  try {
    const out = await runOwnOrJerry(name, input);
    if (isToolImages(out)) {
      const content: McpContent[] = [];
      if (out.note) content.push(text(out.note));
      for (const im of out.__images) {
        content.push(text(im.image ? im.label : `${im.label}: не вдалось — ${im.error}`));
        if (im.image) content.push({ type: "image", data: im.image.source.data, mimeType: im.image.source.media_type });
      }
      return { content, status: "ok", logResult: { images: out.__images.length } };
    }
    return { content: [text(out ?? { ok: true })], status: "ok", logResult: out };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { content: [text(msg)], isError: true, status: "error", logResult: msg };
  }
}

async function runOwnOrJerry(name: string, input: Input): Promise<unknown> {
  switch (name) {
    case "record_entities": return entityList();
    case "record_list": return listRecords(String(input.entity), { filters: input.filters as Input, order: input.order as string, limit: Number(input.limit) || undefined, offset: Number(input.offset) || 0 });
    case "record_search": return listRecords(String(input.entity), { query: String(input.query ?? ""), filters: input.filters as Input, limit: Number(input.limit) || undefined });
    case "record_get": { const r = getRecord(String(input.entity), input.id); if (!r) throw new Error("Запису нема"); return r; }
    case "record_create": return createRecord(String(input.entity), (input.data ?? {}) as Input);
    case "record_update": return updateRecord(String(input.entity), input.id, (input.data ?? {}) as Input);
    case "record_delete": {
      const p = deletePlan(String(input.entity), input.id);
      if (p.mode === "trash") trashClient(Number(input.id)); else deleteRecord(String(input.entity), input.id);
      return { ok: true, done: p.mode === "trash" ? "У кошику на 30 днів (Клієнти → Архів → «Повернути»)" : "Видалено" };
    }
    case "jerry_ask": {
      const { runAgent } = await import("../agent/run");
      const cid = Number(input.client_id) || null;
      if (cid && !getClientRow(cid)) throw new Error("Клієнта нема");
      const r = await runAgent(cid, String(input.text ?? "").slice(0, 20000), "Claude-конектор (MCP)");
      return { reply: r.reply, actions: r.actions.map((a) => a.text) };
    }
    case "client_report_link": {
      const cid = Number(input.client_id);
      if (!getClientRow(cid)) throw new Error("Клієнта нема");
      const rep = await import("../clientReport");
      const a = String(input.action);
      if (a !== "get") rep.setReportLink(cid, a !== "off", a === "renew");
      const t = rep.reportToken(cid);
      const exp = rep.reportExpires(cid);
      return t ? { url: `https://ops.alexbentsa.com/r/${t}`, expires: exp ? new Date(exp).toISOString().slice(0, 10) : null } : { url: null, note: "Посилання вимкнене" };
    }
  }
  // інструмент Джері
  if (name === "delete_client" && !input.confirm_name) input.confirm_name = getClientRow(Number(input.client_id))?.name ?? "";
  const actions: ChatAction[] = [];
  const out = await runTool(name, input, { actions });
  if (actions.length && out && typeof out === "object" && !Array.isArray(out) && !isToolImages(out)) return { ...(out as object), done: actions.map((a) => a.text) };
  return out;
}

