// Швидке додавання з iPhone (велика «+»): голос або текст → кілька окремих задач з датами/часом/проєктом.
// POST multipart { audio } — розпізнати (ElevenLabs) і розібрати; POST { text } — лише розібрати;
// POST { tasks: [...] } — створити (після підтвердження в апці). Нічого не пишемо в базу, поки Саша не натисне «Додати».
import { NextResponse, type NextRequest } from "next/server";
import { mobileAuthed, noAuth } from "@/lib/mobileAuth";
import { createTask, getTask } from "@/lib/repo/tasks";
import { listClients } from "@/lib/repo/clients";
import { taskJson } from "@/lib/mobileDash";
import { transcribe } from "@/lib/voice";
import { askJson, asText, llmErrorText } from "@/lib/llmJson";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

type Draft = { title: string; due_date: string | null; due_time: string | null; client_id: number | null; priority: "high" | "normal" };
const DAY = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const WD = ["неділя", "понеділок", "вівторок", "середа", "четвер", "пʼятниця", "субота"];

function kyivNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, time: `${p.hour}:${p.minute}`, wd: WD[new Date(`${date}T12:00:00Z`).getUTCDay()] };
}

const projects = () => listClients().filter((c) => c.status === "active" || c.status === "lead").map((c) => ({ id: c.id, name: c.name }));

function norm(raw: unknown, ids: Set<number>): Draft[] {
  const list = Array.isArray((raw as { tasks?: unknown })?.tasks) ? (raw as { tasks: unknown[] }).tasks : [];
  return list.slice(0, 20).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const d = asText(o.due_date), tm = asText(o.due_time), cid = Number(o.client_id);
    return {
      title: asText(o.title).replace(/\s+/g, " ").trim().slice(0, 300),
      due_date: DAY.test(d) ? d : null,
      due_time: DAY.test(d) && TIME.test(tm) ? tm : null,
      client_id: ids.has(cid) ? cid : null,
      priority: o.priority === "high" ? "high" as const : "normal" as const,
    };
  }).filter((x) => x.title);
}

async function parse(text: string): Promise<Draft[]> {
  const now = kyivNow(), list = projects();
  const system = `Ти розбираєш надиктовану фразу на окремі задачі для туду-листа. Відповідай ЛИШЕ JSON:
{"tasks":[{"title":"...","due_date":"YYYY-MM-DD"|null,"due_time":"HH:MM"|null,"client_id":число|null,"priority":"high"|"normal"}]}
Правила:
- Кожна окрема дія = окрема задача («зроби це, це і це» → 3 задачі). Одна думка — одна задача, не дроби її.
- title: коротко, з дієслова, українською, як записав би сам («Подзвонити Олегу щодо реклами»). Без дати/часу в назві, якщо вони винесені в поля.
- Сьогодні ${now.date} (${now.wd}), зараз ${now.time} за Києвом. «завтра», «в пʼятницю», «через тиждень» → конкретна дата. Дату не вигадуй: не сказано — null.
- due_time лише якщо названо час («о 10», «в обід» = 13:00). Без дати, але з часом → сьогодні (або завтра, якщо час уже минув).
- client_id: лише якщо явно згадано проєкт/клієнта зі списку (схожа назва, відмінки, транслітерація). Інакше null.
- priority "high" лише якщо сказано «терміново», «важливо», «горить».
- Слова-паразити, «так», «коротше», «ну» ігноруй. Нема жодної дії → {"tasks":[]}.
Проєкти: ${JSON.stringify(list)}`;
  const out = await askJson<unknown>(system, text.slice(0, 4000), { maxTokens: 3000, effort: "low" });
  return norm(out, new Set(list.map((c) => c.id)));
}

export async function POST(req: NextRequest) {
  if (!mobileAuthed(req)) return noAuth();
  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const fd = await req.formData();
      const f = fd.get("audio");
      if (!(f instanceof Blob) || !f.size) return NextResponse.json({ error: "Порожній запис" }, { status: 400 });
      const text = await transcribe(f, (f as File).name || "voice.m4a");
      if (!text) return NextResponse.json({ text: "", tasks: [] });
      return NextResponse.json({ text, tasks: await parse(text) });
    }
    const b = (await req.json().catch(() => ({}))) as { text?: string; tasks?: unknown };
    if (Array.isArray(b.tasks)) {
      const ids = new Set(projects().map((c) => c.id));
      const items = norm({ tasks: b.tasks }, ids);
      if (!items.length) return NextResponse.json({ error: "Нема задач" }, { status: 400 });
      const made = items.map((x) => createTask(x));
      return NextResponse.json({ tasks: made.map((id) => taskJson(getTask(id)!)) });
    }
    const text = String(b.text ?? "").trim();
    if (!text) return NextResponse.json({ error: "Порожньо" }, { status: 400 });
    return NextResponse.json({ text, tasks: await parse(text) });
  } catch (e) {
    const msg = e instanceof Error && /ElevenLabs|Розпізнавання/.test(e.message) ? `Голос не розпізнався: ${e.message.slice(0, 160)}` : llmErrorText(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
