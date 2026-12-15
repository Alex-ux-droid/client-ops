// Сумісність зі СТАРИМИ версіями iPhone-додатку, які ще стоять на телефоні (до оновлення по повітрю).
// Старий Центр (1.1.0, PR 308) читав mobileDashboard(), Центр PR 315 — { now, done, next, improve, counts }.
// /api/mobile/dashboard віддає обидва формати разом; новий додаток ходить у /api/mobile/today.
import { clientFlags, listClients } from "./repo/clients";
import { pendingConfirms } from "./repo/confirm";
import { taskCounts } from "./repo/tasks";
import { logoSrc } from "./repo/logos";
import { mobileWork } from "./mobileWork";
import { mobileDashboard } from "./mobileDash";
import { db } from "./db";
import { stageOf } from "./autoFix";
import { incidentText } from "./incidentTasks";
import { systemInfo } from "./system";
import { listChangelog } from "./repo/changelog";
import { CONFIRM_UA } from "./repo/confirm";
import { listIncidents, type Incident } from "./repo/incidents";

const kyivDate = (utc: string | null) => (utc ? new Date(utc.replace(" ", "T") + "Z").toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10) : "");

function today315() {
  const now = new Date();
  const todayK = now.toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
  const hourK = Number(now.toLocaleString("en-GB", { timeZone: "Europe/Kyiv", hour: "2-digit", hour12: false }));
  const w = mobileWork();
  const clients = listClients();
  const byId = new Map(clients.map((c) => [c.id, c]));
  const proj = (id: number | null) => {
    const c = id ? byId.get(id) : null;
    return c ? { id: c.id, name: c.name, kind: c.kind || "client", logo: logoSrc("client", c.id) || null, nextStep: c.next_step || "" }
      : { id: null, name: "Особисте", kind: "personal", logo: null, nextStep: "" };
  };

  // 1. Над чим працюю: проєкт першої задачі «в роботі» (або першої в черзі) + його задачі в роботі.
  const lead = w.doing[0] ?? w.queue[0] ?? null;
  const nowP = lead ? { ...proj(lead.client_id), tasks: [...w.doing, ...(w.doing.length ? [] : [lead])].filter((x) => x.client_id === lead.client_id).slice(0, 3), doing: w.doing.length > 0 } : null;
  const shown = new Set((nowP?.tasks ?? []).map((x) => x.id));

  // 2. Що сьогодні зробив.
  const done = w.done.filter((x) => kyivDate(x.doneAt) === todayK);

  // 3. Далі: інші «в роботі» + черга в моєму порядку.
  const next = [...w.doing, ...w.queue].filter((x) => !shown.has(x.id)).slice(0, 5);

  // 4. Що покращити: прапорці проєктів (червоні першими) + прострочка + «Підтверди». Щодня інша частина списку.
  type Imp = { key: string; text: string; why: string; bad: boolean; to: string; logo: string | null; kind: string };
  const flags: Imp[] = clients.filter((c) => (c.status === "active" || c.status === "lead") && !c.deleted_at)
    .flatMap((c) => clientFlags(c).filter((f) => !/наступного кроку/i.test(f.text)).slice(0, 2).map((f) => ({
      key: `${c.id}:${f.text}`, text: `${c.name}: ${f.text}`, why: f.reason ?? "", bad: f.level === "bad", to: `client:${c.id}`, logo: logoSrc("client", c.id) || null, kind: c.kind || "client",
    })));
  const t = taskCounts();
  const confirms = pendingConfirms();
  const extra: Imp[] = [
    ...(t.overdue ? [{ key: "overdue", text: `Прострочено задач: ${t.overdue}`, why: "", bad: false, to: "tasks", logo: null, kind: "personal" }] : []),
    ...(confirms.length ? [{ key: "confirm", text: `Підтверди записи Джері: ${confirms.length}`, why: "", bad: false, to: "menu", logo: null, kind: "personal" }] : []),
  ];
  const bad = flags.filter((f) => f.bad), rest = [...extra, ...flags.filter((f) => !f.bad)];
  const day = Math.floor(Date.parse(todayK) / 86400_000);
  const rot = <T,>(a: T[]) => (a.length ? [...a.slice(day % a.length), ...a.slice(0, day % a.length)] : a);
  const improve = [...rot(bad).slice(0, 2), ...rot(rest)].slice(0, 3);

  return {
    date: now.toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv", weekday: "long", day: "numeric", month: "long" }),
    greeting: hourK < 5 ? "Доброї ночі" : hourK < 12 ? "Доброго ранку" : hourK < 18 ? "Доброго дня" : "Доброго вечора",
    now: nowP, done, next, improve,
    counts: { done: done.length, open: w.doing.length + w.queue.length },
  };
}

export function legacyDashboard() {
  return { ...mobileDashboard(), ...today315() };
}

// Стара вкладка «Меню» (PR 315).
const WHO = { you: "треба тобі — є задача", claude: "Claude лагодить", new: "Claude візьме", self: "Claude стежить", fixed: "виправлено" } as const;

export function legacyMenu() {
  const sys = systemInfo();
  const open = listIncidents().filter((i) => i.status !== "fixed");
  const fixed = db().prepare(`SELECT i.*, p.name AS product_name FROM incidents i JOIN products p ON p.id = i.product_id
    WHERE i.status = 'fixed' AND i.fixed_at >= datetime('now', '-14 days') ORDER BY i.fixed_at DESC LIMIT 30`).all() as Incident[];
  const confirms = pendingConfirms();
  const backup = sys.backups[0]?.name.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
  return {
    health: {
      ok: !open.some((i) => stageOf(i) === "you"),
      version: sys.commit, updated: sys.commitDate, backup, errorsOpen: open.length,
      agent: sys.agent.hasKey,
    },
    confirms: confirms.map((q) => ({ id: q.id, client: q.client_name, kind: CONFIRM_UA[q.kind] ?? q.kind, title: q.title, evidence: q.evidence.slice(0, 400) })),
    errors: open.map((i) => ({ id: i.id, text: incidentText(i), app: i.product_name, who: WHO[stageOf(i)] })),
    journal: fixed.map((i) => ({ id: i.id, text: incidentText(i), app: i.product_name, note: i.fix_note ?? "", at: i.fixed_at })),
    updates: listChangelog(10).map((c) => ({ id: c.id, title: c.title, body: c.body, at: c.created_at })),
  };
}
