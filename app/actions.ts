"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { normTime, refreshTaskEvent, removeTaskEvent, taskToCalendar } from "@/lib/taskCalendar";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { ymd } from "@/lib/dates";
import {
  CLIENT_FIELDS, CLIENT_KINDS, CLIENT_STATUSES, REVENUE_MODELS, restoreClient, createClient, LEAD_STAGES, setStage, setStatus, updateClient,
  type ClientInput, type ClientStatus, type LeadStage,
} from "@/lib/repo/clients";
import { addIdea, setIdeaStatus, type IdeaStatus } from "@/lib/repo/ideas";
import { addMaterial, deleteMaterial, MATERIAL_KINDS, type MaterialKind } from "@/lib/repo/materials";
import { addPayment, createMonthInvoices, deletePayment, markPaid } from "@/lib/repo/payments";
import {
  attachPlaybook, checklistItems, clientPlaybooks, deletePlaybook, detachPlaybook, getPlaybook, savePlaybook, toggleChecklistItem,
} from "@/lib/repo/playbooks";
import { applyConfirm, autoLogDone } from "@/lib/taskLog";
import { addTaskItems, addTaskLink, createTask, createTasksBulk, deleteTask, deleteTaskItem, deleteTaskLink, getTask, listTasks, setTaskItem, setTaskStatus, taskItems, updateTask, type TaskPriority, type TaskStatus } from "@/lib/repo/tasks";
import { addWork, deleteWork } from "@/lib/repo/worklog";
import { addTool, deleteFolder, deleteTool, enableService, findToolByName, removeService, saveFolder, updateService } from "@/lib/repo/services";
import { createClientFolders, googleConnected, readMail, sendMail } from "@/lib/google";
import { logError } from "@/lib/log";
import { addDevEntry, deleteDev } from "@/lib/repo/devlog";
import { getClient } from "@/lib/repo/clients";
import { addAccessLog, deleteAccess, deleteAccessLog, getAccess, markAccessChecked, payAccess, saveAccess } from "@/lib/repo/access";
import { FOLDER_KINDS, isServiceType, serviceDef, TOOL_CATEGORY_LABEL, type ToolCategory } from "@/lib/services";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
// Посилання: «site.com» → «https://site.com»; браузерну перевірку не вмикаємо, вона мовчки блокує «Зберегти»
const link = (fd: FormData, k: string) => {
  const v = str(fd, k);
  return !v || /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v.replace(/^\/+/, "")}`;
};
const num = (fd: FormData, k: string) => {
  const n = Number(fd.get(k));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const amount = (fd: FormData, k: string) => {
  const n = Number(String(fd.get(k) ?? "").replace(",", ".").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const done = (to?: string) => {
  revalidatePath("/", "layout");
  if (to) redirect(to);
};

// ---- Клієнти
export async function saveClient(fd: FormData) {
  await requireUser();
  // Тільки поля, які є у формі — щоб не затерти те, чого форма не показує
  const raw = Object.fromEntries(CLIENT_FIELDS.filter((f) => fd.has(f)).map((f) => [f, str(fd, f)])) as Record<string, string>;
  const input: Record<string, unknown> = { ...raw };
  if ("status" in raw) input.status = CLIENT_STATUSES.includes(raw.status as ClientStatus) ? raw.status : "active";
  if ("stage" in raw) input.stage = LEAD_STAGES.includes(raw.stage as LeadStage) ? raw.stage : "new";
  if ("fee_monthly" in raw) input.fee_monthly = amount(fd, "fee_monthly");
  if ("pay_day" in raw) input.pay_day = Math.min(Math.max(Math.round(amount(fd, "pay_day")) || 1, 1), 31);
  if ("locations" in raw) input.locations = Math.max(Math.round(amount(fd, "locations")) || 1, 1);
  if ("work_since" in raw) input.work_since = /^\d{4}-\d{2}-\d{2}$/.test(raw.work_since) ? raw.work_since : null;
  if ("kind" in raw) input.kind = raw.kind in CLIENT_KINDS ? raw.kind : "client";
  if ("revenue_model" in raw) input.revenue_model = raw.revenue_model in REVENUE_MODELS ? raw.revenue_model : "retainer";
  if ("share_percent" in raw) input.share_percent = Math.min(Math.max(amount(fd, "share_percent"), 0), 100);
  if ("next_step_at" in raw) input.next_step_at = /^\d{4}-\d{2}-\d{2}$/.test(raw.next_step_at) ? raw.next_step_at : null;
  if (!input.name) throw new Error("Потрібна назва клієнта");
  const id = num(fd, "id");
  if (!id) throw new Error("Нового клієнта створюй через «Новий клієнт»");
  updateClient(id, input as Partial<ClientInput>);
  done(`/clients/${id}`);
}

// Новий клієнт: мінімум полів, далі — повна картка
export async function createClientQuick(fd: FormData) {
  await requireUser();
  const name = str(fd, "name");
  if (!name) throw new Error("Потрібна назва");
  const status = str(fd, "status") === "active" ? "active" : "lead";
  const base = Object.fromEntries(CLIENT_FIELDS.map((f) => [f, ""])) as unknown as ClientInput;
  const id = createClient({
    ...base, name, owner_name: str(fd, "owner_name"), niche: str(fd, "niche"), phone: str(fd, "phone"),
    status, stage: "new", fee_monthly: 0, pay_day: 1, locations: Math.max(Math.round(amount(fd, "locations")) || 1, 1),
    work_since: status === "active" ? (str(fd, "work_since") || ymd()) : null,
  } as ClientInput);
  if (googleConnected()) await makeDriveFolders(id, name).catch((e) => logError("drive-folders", e));
  done(`/clients/${id}?new=1`);
}

// ---- Послуги клієнта
export async function enableServiceAction(fd: FormData) {
  await requireUser();
  const id = num(fd, "client_id");
  const type = str(fd, "type");
  if (!id || !isServiceType(type)) return;
  enableService(id, type, ymd());
  done(`/clients/${id}?tab=${type}`);
}

export async function saveServiceAction(fd: FormData) {
  await requireUser();
  const id = num(fd, "client_id");
  const type = str(fd, "type");
  if (!id || !isServiceType(type)) return;
  const def = serviceDef(type);
  const details = Object.fromEntries(def.fields.map((f) => [f.key, f.type === "url" ? link(fd, `d_${f.key}`) : str(fd, `d_${f.key}`)]));
  let toolId = num(fd, "tool_id");
  const newTool = str(fd, "new_tool");
  if (def.tool && newTool) toolId = findToolByName(def.tool.category, newTool)?.id ?? addTool(def.tool.category, newTool);
  const st = str(fd, "status");
  updateService(id, type, {
    status: st === "paused" || st === "done" ? st : "active",
    started_at: str(fd, "started_at") || null,
    tool_id: def.tool ? toolId : null,
    details,
    notes: str(fd, "notes"),
  });
  done(`/clients/${id}?tab=${type}&saved=1`);
}

export async function removeServiceAction(fd: FormData) {
  await requireUser();
  const id = num(fd, "client_id");
  const type = str(fd, "type");
  if (id && isServiceType(type)) removeService(id, type);
  done(id ? `/clients/${id}` : undefined);
}

// ---- Папки клієнта
// ---- Доступи клієнта (без паролів)
export async function accessSaveAction(fd: FormData) {
  await requireUser();
  const id = num(fd, "client_id");
  if (!id) return;
  try {
    const aid = saveAccess(id, { service: str(fd, "service"), login: str(fd, "login"), url: link(fd, "url"), vault_name: str(fd, "vault_name"), vault_url: link(fd, "vault_url"), owner: str(fd, "owner"), twofa: str(fd, "twofa"), note: str(fd, "note"),
      purpose: str(fd, "purpose"), account_holder: str(fd, "account_holder"), connected_at: str(fd, "connected_at"), status: str(fd, "status"), cost: str(fd, "cost"), currency: str(fd, "currency"), period: str(fd, "period"), payer: str(fd, "payer"), pay_method: str(fd, "pay_method"), next_pay: str(fd, "next_pay"), category: str(fd, "category") }, num(fd, "access_id"));
    // Новий сервіс — одразу перший запис у журнал «підключив»
    if (!num(fd, "access_id")) addAccessLog(aid, { day: str(fd, "connected_at"), text: "Підключено", amount: str(fd, "first_paid") || null, currency: str(fd, "currency") });
  } catch (e) {
    done(`/clients/${id}?tab=access&err=${encodeURIComponent((e as Error).message)}`);
    return;
  }
  done(`/clients/${id}?tab=access`);
}
export async function accessCheckedAction(fd: FormData) {
  await requireUser();
  const a = getAccess(num(fd, "access_id") ?? 0);
  if (a) markAccessChecked(a.id);
  done();
}
export async function accessLogAction(fd: FormData) {
  await requireUser();
  const a = getAccess(num(fd, "access_id") ?? 0);
  if (!a) return;
  try {
    if (num(fd, "log_id")) deleteAccessLog(num(fd, "log_id")!);
    else addAccessLog(a.id, { day: str(fd, "day"), text: str(fd, "text"), amount: str(fd, "amount") || null, currency: str(fd, "currency") });
  } catch (e) { done(`/clients/${a.client_id}?tab=access&err=${encodeURIComponent((e as Error).message)}`); return; }
  done(`/clients/${a.client_id}?tab=access`);
}
export async function accessPayAction(fd: FormData) {
  await requireUser();
  const a = getAccess(num(fd, "access_id") ?? 0);
  if (!a) return;
  try { payAccess(a.id, { day: str(fd, "day"), months: num(fd, "months") ?? undefined, amount: str(fd, "amount") || null, note: str(fd, "note") }); }
  catch (e) { done(`/clients/${a.client_id}?tab=access&err=${encodeURIComponent((e as Error).message)}`); return; }
  done(`/clients/${a.client_id}?tab=access`);
}
export async function accessDeleteAction(fd: FormData) {
  await requireUser();
  const a = getAccess(num(fd, "access_id") ?? 0);
  if (a) deleteAccess(a.id);
  done();
}

export async function saveFoldersAction(fd: FormData) {
  await requireUser();
  const id = num(fd, "client_id");
  if (!id) return;
  updateClient(id, { drive_url: link(fd, "drive_url") });
  for (const f of FOLDER_KINDS) {
    const url = link(fd, `f_${f.kind}`);
    if (url) saveFolder(id, f.kind, f.title, url);
    else deleteFolder(id, f.kind);
  }
  done();
}

// ---- Google Диск: папка клієнта і підпапки
async function makeDriveFolders(clientId: number, name: string) {
  const { mainUrl, subs } = await createClientFolders(name, FOLDER_KINDS);
  updateClient(clientId, { drive_url: mainUrl });
  for (const f of subs) saveFolder(clientId, f.kind, f.title, f.url);
}

export async function createDriveFoldersAction(fd: FormData) {
  await requireUser();
  const id = num(fd, "client_id");
  const c = id ? getClient(id) : undefined;
  if (!c) return;
  try {
    await makeDriveFolders(c.id, c.name);
  } catch (e) {
    logError("drive-folders", e);
    redirect(`/clients/${c.id}?tab=files&err=${encodeURIComponent(e instanceof Error ? e.message : "Помилка Google")}`);
  }
  done(`/clients/${c.id}?tab=files`);
}

// ---- Gmail
export async function sendMailAction(fd: FormData) {
  await requireUser();
  const id = num(fd, "client_id");
  const to = str(fd, "to");
  const body = String(fd.get("body") ?? "").trim();
  const back = `/clients/${id}?tab=mail`;
  if (!to || !body) redirect(`${back}&err=${encodeURIComponent("Вкажи адресу і текст")}`);
  try {
    await sendMail({ to, subject: str(fd, "subject") || "(без теми)", body, threadId: str(fd, "thread_id") || undefined, inReplyTo: str(fd, "in_reply_to") || undefined });
    if (id) addWork({ client_id: id, what: `Лист клієнту: ${str(fd, "subject") || "(без теми)"}`, done_at: ymd() });
  } catch (e) {
    logError("gmail-send", e);
    redirect(`${back}&err=${encodeURIComponent(e instanceof Error ? e.message : "Не вдалось надіслати")}`);
  }
  done(`${back}&sent=1`);
}

export async function saveMailToMaterials(fd: FormData) {
  await requireUser();
  const id = num(fd, "client_id");
  const mid = str(fd, "message_id");
  if (!id || !mid) return;
  const m = await readMail(mid);
  addMaterial({ client_id: id, kind: "chat", title: `Лист: ${m.subject}`, content: `Від: ${m.from}\nКому: ${m.to}\nДата: ${m.date.slice(0, 10)}\n\n${m.body}` });
  done(`/clients/${id}?tab=materials`);
}

// ---- Журнал системи
export async function addDevAction(fd: FormData) {
  await requireUser();
  const title = str(fd, "title");
  const kind = str(fd, "kind");
  if (!title || !["request", "bug", "note"].includes(kind)) return;
  addDevEntry({ kind: kind as "request" | "bug" | "note", source: "sasha", title, body: String(fd.get("body") ?? "").trim() });
  done();
}

export async function deleteDevAction(fd: FormData) {
  await requireUser();
  // id — один запис; ids — група однакових («1,2,3»)
  const ids = String(fd.get("ids") ?? "").split(",").map(Number).filter(Boolean);
  const id = num(fd, "id");
  for (const x of id ? [id, ...ids] : ids) deleteDev(x);
  done();
}

// ---- Довідники
export async function addToolAction(fd: FormData) {
  await requireUser();
  const category = str(fd, "category");
  const name = str(fd, "name");
  if (name && category in TOOL_CATEGORY_LABEL) addTool(category as ToolCategory, name, str(fd, "url"));
  done();
}

export async function deleteToolAction(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  if (id) deleteTool(id);
  done();
}

// Рух по воронці: stage для лідів, won -> active, lost -> archived
export async function moveLead(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  const to = str(fd, "to");
  if (!id) return;
  if (to === "won") setStatus(id, "active");
  else if (to === "lost") setStatus(id, "archived");
  else if (LEAD_STAGES.includes(to as LeadStage)) setStage(id, to as LeadStage);
  done();
}

export async function saveNextStep(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  const at = str(fd, "next_step_at");
  if (id) updateClient(id, { next_step: str(fd, "next_step"), next_step_at: /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : null });
  done();
}

// ---- Задачі
export async function addTask(fd: FormData) {
  await requireUser();
  const title = str(fd, "title");
  if (!title) return;
  createTask({ title, client_id: num(fd, "client_id"), due_date: str(fd, "due_date") || null, details: str(fd, "details") });
  done();
}

export async function setTask(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  const status = str(fd, "status") as TaskStatus;
  if (id && status === "done") autoLogDone(id, str(fd, "reason").slice(0, 300));
  if (id && ["todo", "doing", "done"].includes(status)) setTaskStatus(id, status);
  done();
}

// Закрити задачу + записати що зробили (в історію клієнта)
export async function closeTaskWithLog(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  const task = id ? getTask(id) : undefined;
  if (!task) return;
  setTaskStatus(task.id, "done");
  if (task.client_id) {
    addWork({ client_id: task.client_id, task_id: task.id, done_at: ymd(), what: str(fd, "what") || task.title, why: str(fd, "why"), result: str(fd, "result") });
  }
  done();
}

export async function removeTask(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  if (id) deleteTask(id);
  done();
}

// ---- Історія робіт
export async function logWork(fd: FormData) {
  await requireUser();
  const client_id = num(fd, "client_id");
  const what = str(fd, "what");
  if (!client_id || !what) return;
  addWork({ client_id, what, why: str(fd, "why"), result: str(fd, "result"), done_at: str(fd, "done_at") || ymd() });
  done();
}

export async function removeWork(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  if (id) deleteWork(id);
  done();
}

// ---- Ідеї
export async function saveIdea(fd: FormData) {
  await requireUser();
  const text = str(fd, "text");
  if (text) addIdea(text, num(fd, "client_id"));
  done();
}

export async function markIdea(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  const status = str(fd, "status") as IdeaStatus;
  if (id && ["new", "used", "dropped"].includes(status)) setIdeaStatus(id, status);
  done();
}

// Ідея -> задача
export async function ideaToTask(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  const text = str(fd, "text");
  if (!id || !text) return;
  createTask({ title: text.slice(0, 200), client_id: num(fd, "client_id"), due_date: ymd() });
  setIdeaStatus(id, "used");
  done();
}

// ---- Матеріали
export async function saveMaterial(fd: FormData) {
  await requireUser();
  const client_id = num(fd, "client_id");
  const content = str(fd, "content");
  if (!client_id || !content) return;
  const kind = (MATERIAL_KINDS.includes(str(fd, "kind") as MaterialKind) ? str(fd, "kind") : "other") as MaterialKind;
  addMaterial({ client_id, kind, title: str(fd, "title") || content.slice(0, 60), content });
  done();
}

export async function removeMaterial(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  if (id) deleteMaterial(id);
  done();
}

// ---- Гроші
export async function savePayment(fd: FormData) {
  await requireUser();
  const client_id = num(fd, "client_id");
  const sum = amount(fd, "amount");
  if (!client_id || sum <= 0) return;
  const paid = str(fd, "paid") === "1";
  const date = str(fd, "due_date") || ymd();
  addPayment({ client_id, amount: sum, due_date: date, paid_at: paid ? date : null, note: str(fd, "note") });
  done();
}

// Моя витрата (Гроші → «Додати витрату»)
export async function saveExpense(fd: FormData) {
  await requireUser();
  const sum = amount(fd, "amount");
  if (sum <= 0) return;
  const { addExpense } = await import("@/lib/repo/expenses");
  addExpense({ amount: sum, currency: str(fd, "currency") || "$", spent_at: str(fd, "spent_at") || ymd(), category: str(fd, "category"), note: str(fd, "note"), client_id: num(fd, "client_id") || null });
  done();
}
export async function removeExpense(fd: FormData) {
  await requireUser();
  const { deleteExpense } = await import("@/lib/repo/expenses");
  const id = num(fd, "id");
  if (id) deleteExpense(id);
  done();
}

export async function togglePaid(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  if (id) markPaid(id, str(fd, "paid") === "1");
  done();
}

export async function removePayment(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  if (id) deletePayment(id);
  done();
}

export async function makeMonthInvoices(fd: FormData) {
  await requireUser();
  const month = str(fd, "month");
  if (/^\d{4}-\d{2}$/.test(month)) createMonthInvoices(month);
  done();
}

// ---- Плейбуки
export async function savePlaybookAction(fd: FormData) {
  await requireUser();
  const title = str(fd, "title");
  if (!title) return;
  const id = savePlaybook({ id: num(fd, "id"), title, body_md: String(fd.get("body_md") ?? ""), tags: str(fd, "tags"), service: str(fd, "service"), description: str(fd, "description") });
  done(`/playbooks/${id}`);
}

export async function removePlaybook(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  if (id) deletePlaybook(id);
  done("/playbooks");
}

export async function attachPlaybookAction(fd: FormData) {
  await requireUser();
  const client_id = num(fd, "client_id");
  const playbook_id = num(fd, "playbook_id");
  if (client_id && playbook_id) attachPlaybook(client_id, playbook_id);
  done();
}

export async function detachPlaybookAction(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  if (id) detachPlaybook(id);
  done();
}

export async function toggleItem(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  const index = Number(fd.get("index"));
  if (id && Number.isInteger(index) && index >= 0) toggleChecklistItem(id, index);
  done();
}

// Невиконані пункти плейбука -> задачі клієнта
export async function playbookToTasks(fd: FormData) {
  await requireUser();
  const cpId = num(fd, "id");
  const client_id = num(fd, "client_id");
  if (!cpId || !client_id) return;
  const cp = clientPlaybooks(client_id).find((x) => x.id === cpId);
  const pb = cp && getPlaybook(cp.playbook_id);
  if (!cp || !pb) return;
  const open = checklistItems(pb.body_md).filter((_, i) => !cp.checked.includes(i));
  createTasksBulk(open.map((t) => `${t} · ${pb.title}`), client_id, str(fd, "due_date") || null);
  done();
}

// ---- Meta Ads: «Оновити зараз» з панелі «Реклама»
export async function syncMetaNowAction() {
  await requireUser();
  const { syncAll } = await import("@/lib/meta");
  const r = await syncAll({ manual: true });
  revalidatePath("/ads");
  redirect(`/ads?synced=${r.failed ? `err&n=${r.failed}` : "ok"}`);
}

// ---- Meta Ads: розбір від Джері (цифри + картинки креативів)
export async function analyzeMetaAction(fd: FormData) {
  await requireUser();
  const id = num(fd, "client_id");
  if (!id) return;
  let err = "";
  try {
    const { analyzeMeta } = await import("@/lib/metaAnalysis");
    await analyzeMeta(id);
  } catch (e) {
    logError("meta-analysis", e);
    err = e instanceof Error ? e.message : "Не вдалось";
  }
  redirect(`/clients/${id}?tab=meta_ads&mv=analysis${err ? `&err=${encodeURIComponent(err)}` : ""}`);
}

// ---- Вікно задачі (викликається з клієнта напряму, без форм)
export async function taskPatch(id: number, input: { title?: string; details?: string; due_date?: string | null; due_time?: string | null; priority?: string; status?: string; reason?: string }) {
  await requireUser();
  if (!getTask(id)) return;
  if (input.status === "done") autoLogDone(id, (input.reason ?? "").slice(0, 300));
  const patch: Parameters<typeof updateTask>[1] = {};
  if (input.title !== undefined && input.title.trim()) patch.title = input.title.trim().slice(0, 300);
  if (input.details !== undefined) patch.details = input.details.slice(0, 20000);
  if (input.due_date !== undefined) patch.due_date = input.due_date && /^\d{4}-\d{2}-\d{2}$/.test(input.due_date) ? input.due_date : null;
  if (input.due_time !== undefined) patch.due_time = normTime(input.due_time);
  if (input.priority && ["high", "normal", "low"].includes(input.priority)) patch.priority = input.priority as TaskPriority;
  updateTask(id, patch);
  if (input.status && ["todo", "doing", "done"].includes(input.status)) setTaskStatus(id, input.status as TaskStatus);
  if (patch.title || patch.due_date !== undefined || patch.due_time !== undefined || input.status) await refreshTaskEvent(id, await baseUrl());
  revalidatePath("/", "layout");
}

// Адреса системи для посилань у календарі (за заголовками запиту, як у Google OAuth)
async function baseUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : "";
}

export async function taskCalendarAction(id: number): Promise<{ ok: boolean; error?: string }> {
  await requireUser();
  try {
    await taskToCalendar(id, await baseUrl());
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    logError("calendar", e);
    return { ok: false, error: e instanceof Error ? e.message : "Не вдалось" };
  }
}

export async function taskItemAdd(taskId: number, text: string) {
  await requireUser();
  // кілька рядків = кілька підзадач
  addTaskItems(taskId, text.split("\n"));
  revalidatePath("/", "layout");
}

export async function taskItemSet(id: number, input: { done?: boolean; text?: string }) {
  await requireUser();
  setTaskItem(id, input);
  revalidatePath("/", "layout");
}

export async function taskItemRemove(id: number) {
  await requireUser();
  deleteTaskItem(id);
  revalidatePath("/", "layout");
}

export async function taskLinkAdd(taskId: number, url: string, title: string) {
  await requireUser();
  const u = url.trim();
  if (!/^https?:\/\//i.test(u)) return;
  addTaskLink(taskId, u, title);
  revalidatePath("/", "layout");
}

export async function taskLinkRemove(id: number) {
  await requireUser();
  deleteTaskLink(id);
  revalidatePath("/", "layout");
}

export async function taskDelete(id: number) {
  await requireUser();
  await removeTaskEvent(getTask(id)?.gcal_event_id ?? null);
  deleteTask(id);
  revalidatePath("/", "layout");
}

export async function taskCloseWithLog(id: number, input: { what: string; why: string; result: string }) {
  await requireUser();
  const task = getTask(id);
  if (!task) return;
  setTaskStatus(task.id, "done");
  if (task.client_id) addWork({ client_id: task.client_id, task_id: task.id, done_at: ymd(), what: input.what || task.title, why: input.why, result: input.result });
  revalidatePath("/", "layout");
}

// «Потребують уваги» → задача з тривоги (з причинами в інструкції). Така сама відкрита вже є — не дублюємо.
export async function taskFromFlag(fd: FormData) {
  await requireUser();
  const clientId = num(fd, "client_id"), text = str(fd, "text").slice(0, 120);
  if (!clientId || !text) return;
  const title = `Розібратись: ${text}`;
  const exists = listTasks("all", clientId).some((t) => t.title === title);
  if (!exists) createTask({ client_id: clientId, title, details: `## Чому\n${str(fd, "reason").slice(0, 3000)}`, priority: str(fd, "level") === "bad" ? "high" : "normal", due_date: ymd() });
  done();
}

// Черга «Підтверди»: ✓ — система робить запропоноване, ✕ — відкидаємо (і більше не пропонуємо 14 днів)
export async function confirmDecide(fd: FormData) {
  await requireUser();
  const { getConfirm, setConfirmStatus } = await import("@/lib/repo/confirm");
  const q = getConfirm(num(fd, "id") ?? 0);
  if (!q || q.status !== "new") return;
  if (str(fd, "op") === "ok") applyConfirm(q);
  setConfirmStatus(q.id, str(fd, "op") === "ok" ? "ok" : "skip");
  done();
}


export async function restoreClientAction(fd: FormData) {
  await requireUser();
  const id = num(fd, "id");
  if (id) restoreClient(id);
  done(`/clients/${id}`);
}

// ---- Плейбук: кроки і «Застосувати до клієнта» (задачі з дедлайнами старт + N днів)
export async function playbookStepAction(fd: FormData) {
  await requireUser();
  const { deletePlaybookStep, moveStep, savePlaybookStep } = await import("@/lib/repo/playbooks");
  const pid = num(fd, "playbook_id"), sid = num(fd, "step_id"), op = str(fd, "op");
  if (!pid) return;
  if (op === "delete" && sid) deletePlaybookStep(sid);
  else if ((op === "up" || op === "down") && sid) moveStep(sid, op === "up" ? -1 : 1);
  else if (str(fd, "title")) savePlaybookStep(pid, { id: sid, title: str(fd, "title").slice(0, 200), description: str(fd, "description"), minutes: Math.max(0, Math.round(amount(fd, "minutes"))), offset_days: Math.max(0, Math.round(amount(fd, "offset_days"))) });
  done(`/playbooks/${pid}`);
}
export async function applyPlaybookAction(fd: FormData) {
  await requireUser();
  const { applyPlaybook } = await import("@/lib/repo/playbooks");
  const cid = num(fd, "client_id"), pid = num(fd, "playbook_id");
  const start = /^\d{4}-\d{2}-\d{2}$/.test(str(fd, "start")) ? str(fd, "start") : ymd();
  if (cid && pid) applyPlaybook(cid, pid, start);
  done(str(fd, "back") || `/clients/${cid}?tab=playbooks`);
}

// ---- Сервіси (ElevenLabs): привʼязати мітку розбивки до проєкту, оновити дані
export async function svcMapAction(fd: FormData) {
  await requireUser();
  const { mapKey } = await import("@/lib/svcElevenLabs");
  const { setSetting } = await import("@/lib/repo/settings");
  const labels = fd.getAll("label").map(String), targets = fd.getAll("target").map(String);
  labels.forEach((l, i) => setSetting(mapKey(l.trim()), (targets[i] ?? "").trim()));
  revalidatePath("/services"); revalidatePath("/services/elevenlabs");
}
export async function svcRefreshAction() {
  await requireUser();
  await (await import("@/lib/svcElevenLabs")).elevenLabs(true);
  revalidatePath("/services"); revalidatePath("/services/elevenlabs");
}
