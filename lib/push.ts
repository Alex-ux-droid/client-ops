// Пуші на iPhone через Expo Push (https://exp.host/--/api/v2/push/send) — без ключів на нашому боці:
// APNs-ключ EAS тримає сам. Шлемо ТІЛЬКИ потрібне (рішення Саші 15.12): план 9:00, за 15 хв до задачі з часом,
// 19:00 незакрите сьогодні, «горить» (борг / червона проблема клієнта, раз на день на кожну).
import { db } from "./db";
import { dayClosed } from "./dayReview";
import { logError } from "./log";
import { clientFlags, listClients } from "./repo/clients";
import { getSetting, setSetting } from "./repo/settings";
import { listTasks } from "./repo/tasks";

export const PUSH_KINDS = [
  { key: "plan", label: "План дня о 9:00" },
  { key: "soon", label: "За 15 хв до задачі з часом" },
  { key: "evening", label: "О 19:00 — закрити день" },
  { key: "fire", label: "Горить: борг, реклама" },
] as const;
export type PushKind = (typeof PUSH_KINDS)[number]["key"];

const kyivNow = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }); // "YYYY-MM-DD HH:MM:SS"
export const pushOn = (k: PushKind) => getSetting(`push.${k}`) !== "off";
export const pushPrefs = () => PUSH_KINDS.map((p) => ({ ...p, on: pushOn(p.key) }));
export const setPushPref = (k: string, on: boolean) => { if (PUSH_KINDS.some((p) => p.key === k)) setSetting(`push.${k}`, on ? "on" : "off"); };

export function savePushToken(token: string) {
  if (!/^Expo(nent)?PushToken\[.+\]$/.test(token)) return false;
  db().prepare("INSERT INTO push_devices (token) VALUES (?) ON CONFLICT(token) DO UPDATE SET last_seen = datetime('now')").run(token);
  return true;
}

export async function sendPush(title: string, body: string, data: Record<string, unknown> = {}) {
  const tokens = (db().prepare("SELECT token FROM push_devices").all() as { token: string }[]).map((r) => r.token);
  if (!tokens.length) return 0;
  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(tokens.map((to) => ({ to, title, body: body.slice(0, 400), data, sound: "default" }))),
  });
  const j = (await res.json().catch(() => ({}))) as { data?: { status: string; details?: { error?: string } }[] };
  // Додаток видалили / токен протух — прибираємо, щоб не слати в нікуди
  (j.data ?? []).forEach((r, i) => { if (r.details?.error === "DeviceNotRegistered") db().prepare("DELETE FROM push_devices WHERE token = ?").run(tokens[i]); });
  return tokens.length;
}

// «Раз на день / раз на подію»: памʼятаємо, що вже надіслали (settings push.sent = {day, keys[]}).
function once(key: string, day: string): boolean {
  let st: { day: string; keys: string[] } = { day, keys: [] };
  try { const v = JSON.parse(getSetting("push.sent") ?? ""); if (v.day === day) st = v; } catch { /* перший раз */ }
  if (st.keys.includes(key)) return false;
  st.keys.push(key);
  setSetting("push.sent", JSON.stringify(st));
  return true;
}

const open = () => listTasks("today").concat(listTasks("overdue")).filter((t) => t.status !== "done");

export async function pushTick() {
  if (getSetting("auto.push") === "off") return;
  if (!(db().prepare("SELECT 1 FROM push_devices LIMIT 1").get())) return;
  const now = kyivNow(), day = now.slice(0, 10), hm = now.slice(11, 16);

  // 9:00 — план дня (до 11:00, якщо сервер зранку лежав)
  if (pushOn("plan") && hm >= "09:00" && hm < "11:00" && once("plan", day)) {
    const today = listTasks("today").filter((t) => t.status !== "done"), late = listTasks("overdue").filter((t) => t.status !== "done");
    const top = [...late, ...today].slice(0, 3).map((t) => `• ${t.title}`).join("\n");
    const head = today.length || late.length ? `Сьогодні ${today.length}${late.length ? `, прострочено ${late.length}` : ""}` : "На сьогодні задач нема";
    await sendPush("План на день", top ? `${head}\n${top}` : head, { to: "tasks" });
  }

  // За 15 хв до задачі з часом
  if (pushOn("soon")) {
    const soon = new Date(Date.now() + 15 * 60_000).toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" });
    for (const t of listTasks("today").filter((x) => x.status !== "done" && x.due_time && x.due_date === day)) {
      const at = `${day} ${t.due_time}`;
      if (at > `${day} ${hm}` && at <= soon.slice(0, 16) && once(`soon:${t.id}`, day)) {
        await sendPush(`О ${t.due_time}: ${t.title}`, t.client_name ? `${t.client_name} · через 15 хв` : "Через 15 хв", { task: t.id });
      }
    }
  }

  // 19:00 — «Закрити день»: тап відкриває вечірній огляд у додатку. День уже закрито — мовчимо.
  if (pushOn("evening") && hm >= "19:00" && hm < "21:00" && !dayClosed(day) && once("evening", day)) {
    const left = open();
    if (left.length) await sendPush(`Закрий день: не закрито ${left.length}`, left.slice(0, 3).map((t) => `• ${t.title}`).join("\n") + "\nТапни — підсумок і план на завтра за хвилину.", { to: "review" });
  }

  // Горить: червона проблема клієнта (борг, реклама) — раз на день на кожну, з 9:00 до 21:00
  if (pushOn("fire") && hm >= "09:00" && hm < "21:00") {
    for (const c of listClients().filter((x) => x.status === "active")) {
      for (const f of clientFlags(c).filter((x) => x.level === "bad" && (x.kind === "money" || x.kind === "ads"))) {
        if (once(`fire:${c.id}:${f.text}`, day)) await sendPush(`${c.name}: ${f.text}`, f.reason ?? "Глянь картку проєкту", { client: c.id }).catch((e) => logError("push", e));
      }
    }
  }
}
