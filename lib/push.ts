// Пуші на iPhone через Expo Push (https://exp.host/--/api/v2/push/send) — без ключів на нашому боці:
// APNs-ключ EAS тримає сам. Шлемо ТІЛЬКИ потрібне по задачах Саші (19.12: «нагадування по моїх задачах»):
// план 9:00, за 15 хв до задачі з часом, 19:00 підсумок дня + незакрите. «Горить» (борг, реклама) — вимкнено за замовчуванням.
// Автозадачі системи сюди не потрапляють: listTasks їх ховає, поки тумблер auto_tasks вимкнений.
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
  { key: "fire", label: "Горить: борг, реклама (не задачі)" },
] as const;
export type PushKind = (typeof PUSH_KINDS)[number]["key"];

const kyivNow = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }); // "YYYY-MM-DD HH:MM:SS"
// «Горить» — не задачі, а шум: вмикається лише вручну. Решта — увімкнені, доки Саша не вимкне.
const OFF_BY_DEFAULT: PushKind[] = ["fire"];
export const pushOn = (k: PushKind) => { const v = getSetting(`push.${k}`); return OFF_BY_DEFAULT.includes(k) ? v === "on" : v !== "off"; };
export const pushPrefs = () => PUSH_KINDS.map((p) => ({ ...p, on: pushOn(p.key) }));
export const setPushPref = (k: string, on: boolean) => { if (PUSH_KINDS.some((p) => p.key === k)) setSetting(`push.${k}`, on ? "on" : "off"); };

export function savePushToken(token: string) {
  if (!/^Expo(nent)?PushToken\[.+\]$/.test(token)) return false;
  const fresh = !db().prepare("SELECT 1 FROM push_devices WHERE token = ?").get(token);
  db().prepare("INSERT INTO push_devices (token) VALUES (?) ON CONFLICT(token) DO UPDATE SET last_seen = datetime('now')").run(token);
  // Новий телефон — одразу пробний пуш: дійшов = все підключено; ні — причина в Журналі (push.last).
  if (fresh) void sendPush("Нагадування підключені ✓", "Ранок 9:00 — план, за 15 хв до задачі з часом, 19:00 — підсумок дня.").catch((e) => logError("push", e));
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
  const j = (await res.json().catch(() => ({}))) as { data?: { status: string; message?: string; details?: { error?: string } }[]; errors?: { message?: string }[] };
  // Додаток видалили / токен протух — прибираємо, щоб не слати в нікуди
  (j.data ?? []).forEach((r, i) => { if (r.details?.error === "DeviceNotRegistered") db().prepare("DELETE FROM push_devices WHERE token = ?").run(tokens[i]); });
  // Інші помилки (напр. InvalidCredentials = нема APNs-ключа в expo.dev) — в Журнал, щоб не мовчало.
  const bad = (j.data ?? []).find((r) => r.status === "error" && r.details?.error !== "DeviceNotRegistered");
  const err = !res.ok ? `HTTP ${res.status} ${j.errors?.[0]?.message ?? ""}` : bad ? `${bad.details?.error ?? ""} ${bad.message ?? ""}` : "";
  setSetting("push.last", JSON.stringify({ at: kyivNow(), title, ok: !err, error: err.trim() || undefined }));
  if (err) logError("push", `Пуш не пішов: ${err.trim()}`);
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
    // Спершу задачі з часом (по порядку), потім решта сьогоднішніх, потім прострочені
    const timed = today.filter((t) => t.due_time).sort((a, b) => String(a.due_time).localeCompare(String(b.due_time)));
    const lines = [...timed.map((t) => `${t.due_time} ${t.title}`), ...today.filter((t) => !t.due_time).map((t) => `• ${t.title}`), ...late.map((t) => `! ${t.title}`)];
    const head = today.length || late.length ? `Сьогодні ${today.length}${late.length ? `, прострочено ${late.length}` : ""}` : "На сьогодні задач нема";
    const more = lines.length > 5 ? `\n+ ще ${lines.length - 5}` : "";
    await sendPush("План на день", lines.length ? `${head}\n${lines.slice(0, 5).join("\n")}${more}` : head, { to: "tasks" });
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
    const kyivDay = (utc: string | null) => (utc ? new Date(`${utc.replace(" ", "T")}Z`).toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10) : "");
    const done = listTasks("done").filter((t) => kyivDay(t.done_at) === day).length;
    const head = left.length ? `Закрий день: зроблено ${done} з ${done + left.length}` : `Зроблено ${done} з ${done}`;
    const body = left.length
      ? `Не закрито ${left.length}:\n${left.slice(0, 4).map((t) => `• ${t.title}`).join("\n")}${left.length > 4 ? `\n+ ще ${left.length - 4}` : ""}\nТапни — підсумок і план на завтра за хвилину.`
      : "Все закрито. Гарний день 👌 Тапни — план на завтра.";
    if (done || left.length) await sendPush(head, body, { to: "review" });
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
