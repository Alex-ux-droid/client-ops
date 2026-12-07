// Продукти: паспорт для Джері і промптів, промпти для Claude Code, розбір витяжки [CLIENT-OPS:ПРОДУКТ], прийом подій програм.
import { db } from "./db";
import { repoOf } from "./github";
import { radarAccepted } from "./repo/creativeCenter";
import Anthropic from "@anthropic-ai/sdk";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { autoOn } from "./agent/caps";
import { logError } from "./log";
import { recordIncident } from "./repo/incidents";
import { listLessons } from "./repo/connectLessons";
import { plainError, WHO } from "./appErrorText";
import { askJson, llmErrorText } from "./llmJson";
import {
  addPItem, addProduct, addProductEvent, getOrg, getProduct, listPItems, listProducts, ORG_FIELDS, P_KNOW, PRODUCT_KINDS, PRODUCT_STATUS, productClients, productEvents, productTimeline, productUpdates, nextUpdateVer, hasPassport, updateProduct, listRequests, closeRequestsFromText, productCode, chatTitle, reqCode, REQ_SOURCE,
  type Product, type ProductKind, type ProductStatus,
} from "./repo/products";
import { lines } from "./repo/strategy";
import { getClient } from "./repo/clients";
import { sitePulseText } from "./sitePulse";
import { getService } from "./repo/services";
import { isServiceType, serviceDef } from "./services";
import { getSetting, setSetting } from "./repo/settings";
import { getApiKey, setEnvVar } from "./secrets";

export const PRODUCT_MARK = "[CLIENT-OPS:ПРОДУКТ]";
export const UPDATE_MARK = "[CLIENT-OPS:ОНОВЛЕННЯ]";
export const appSecret = (id: number) => process.env[`APP_SECRET_${id}`]?.trim() || "";
export const newAppSecret = (id: number) => { const s = randomBytes(24).toString("hex"); setEnvVar(`APP_SECRET_${id}`, s); return s; };
// Інструкція підключення = набір з бази + автолагодження + уроки з попередніх підключень (дописуються самі через app.lesson)
export function kitText(p: Product, host: string): string {
  const base = p.kit_md.replaceAll("{{HOST}}", host);
  if (!base.includes("/api/app/")) return base;
  const extra = `${CONNECT_AUTOFIX}\n\n${CONNECT_USAGE}\n\n${lessonsMd()}`.replaceAll("{{HOST}}", host);
  const at = base.indexOf("## 5.");
  return at > 0 ? `${base.slice(0, at)}${extra}\n\n${base.slice(at)}` : `${base}\n\n${extra}`;
}
const CONNECT_USAGE = `## 4г. Звіт витрат сервісів (Сервіси в Client Ops)
Раз на добу (вночі, за вчора) надсилай подію \`app.usage\` і в data додай \`day\` ("YYYY-MM-DD") та \`services\` — на що програма витратила платні сервіси, по функціях:
\`\`\`json
{ "day": "2026-12-01", "services": [
  { "service": "elevenlabs", "feature": "Розшифровка дзвінків", "units": 5400, "unit": "sec", "credits": 12000 },
  { "service": "openai", "feature": "Розбір дзвінка", "units": 38, "unit": "req" },
  { "service": "anthropic", "feature": "Чернетка відповіді в чаті", "units": 120000, "unit": "tokens" } ] }
\`\`\`
- feature — простими словами, як побачить власник. unit: sec / chars / tokens / req. units (можна qty) — скільки. Необовʼязково: credits (кредити сервісу, ElevenLabs), cost_usd (гроші в $, якщо програма рахує), calls (викликів).
- Повторна відправка за той самий day замінює попередню (можна слати ще раз, якщо перерахував).
- Якщо програма й так веде облік витрат (таблиця ai_usage тощо) — бери звідти, не рахуй удруге.`;
function lessonsMd(): string {
  const ls = listLessons();
  return `## 4д. Уроки з попередніх підключень (інструкція вчиться — дотримуйся їх)
${ls.length ? ls.map((l, i) => `${i + 1}. **${l.title}**${l.problem ? ` — було: ${l.problem}` : ""}${l.fix ? ` Як треба: ${l.fix}` : ""}`).join("\n") : "Поки нема."}
- Спіткнувся під час підключення (незрозумілий крок, помилка підпису, чогось бракує в цій інструкції) — після виправлення надішли подію \`app.lesson\` з data { title: "коротко, що за урок", problem: "що пішло не так", fix: "як правильно" }. Client Ops допише її сюди, і наступний проєкт не наступить на те саме.`;
}
// Маркер у файлі workflow: без нього файл старий (Claude не зливає сам)
export const FIX_WORKFLOW_MARK = "gh pr merge";
const CONNECT_AUTOFIX = `## 4б. Автолагодження помилок (Claude сам)
Client Ops на нову помилку цієї програми створює задачу (issue) з міткою \`client-ops-fix\` у її репозиторії на GitHub. Щоб Claude її підхоплював і лагодив:
- Додай файл \`.github/workflows/client-ops-fix.yml\`:
\`\`\`yaml
name: Client Ops fix
on:
  issues:
    types: [opened, labeled]
jobs:
  fix:
    if: contains(github.event.issue.labels.*.name, 'client-ops-fix')
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
      issues: write
      id-token: write
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: 1
      - uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: \${{ secrets.ANTHROPIC_API_KEY }}
          label_trigger: client-ops-fix
          track_progress: true
          prompt: |
            REPO: \${{ github.repository }}
            ISSUE NUMBER: \${{ github.event.issue.number }}
            Власник не читає код і нічого не погоджує — доведи до кінця сам. Відкотити завжди можна, тож не зупиняйся «на погодження».
            1. Прочитай задачу (gh issue view), знайди причину кожної помилки, виправ. Правила — в тексті задачі і в CLAUDE.md.
            2. Прогони перевірки проєкту (typecheck, тести, збірка — що є в package.json / CLAUDE.md). Червоні — виправ і прожени знову, поки не стануть зеленими.
            3. Закоміть у нову гілку, відкрий PR з "Fixes #\${{ github.event.issue.number }}".
            4. Злий сам: gh pr merge <номер> --squash --delete-branch. Міграції — лише вперед (додати, не видаляти дані).
               Єдиний виняток: причина не в коді (нема грошей на балансі, ключ, кабінет стороннього сервісу) — код не чіпай,
               gh issue edit \${{ github.event.issue.number }} --add-label client-ops-owner і в коментарі напиши, що зробити власнику.
            5. Останнім кроком — коментар у задачу (gh issue comment), перший рядок рівно <!-- client-ops:result -->, далі 2–4 рядки простими словами для власника без коду:
               «Що було: … / Що зробив: … / Перевірив: …» або (лише не-кодова причина) «Що треба від тебе: …».
          claude_args: |
            --allowedTools "Bash(gh issue view:*),Bash(gh issue comment:*),Bash(gh issue edit:*),Bash(gh pr create:*),Bash(gh pr merge:*),Bash(gh pr view:*),Bash(git:*),Bash(npm:*),Bash(npx:*),Edit,Read,Write,Glob,Grep"
\`\`\`
- Власнику: встановити Claude GitHub App на репозиторій і додати секрет \`ANTHROPIC_API_KEY\` (Settings → Secrets → Actions). Мітки \`client-ops-fix\` і \`client-ops-owner\` Client Ops створює сам. Якщо на main увімкнено захист гілки з обовʼязковим ревʼю — вимкни його: власник нічого не погоджує, Claude зливає сам.
- Помилки шли так, щоб їх можна було лагодити: у data.message — сам текст помилки, у data.where — файл/функція/маршрут, у data.version — коміт. Однакові — групуй з count, не сип сотні однакових.
- Помилки не з коду (нема грошей, нема ключа, ліміт сервісу) — шли раз на годину і в тексті пиши це прямо («баланс OpenAI вичерпано»): Client Ops віддасть їх власнику, а не Claude.`;

// Сам файл workflow (для кнопки «Оновити файл» у майстрі)
export const FIX_WORKFLOW_YAML = CONNECT_AUTOFIX.split("```yaml\n")[1].split("```")[0];

export const EXTRACT_TEMPLATE = `${PRODUCT_MARK}
Продукт: назва програми
Тип: програма / набір / послуга
Статус: будуємо / працює / покращуємо
Що це: 1–2 речення — що робить і для кого
Як працює: коротко, простими словами
Головні фічі:
- …
З чого складається (стек, модулі, API, база, хостинг):
- …
Посилання (прод, репозиторій, адмінка):
- …
Хронологія роботи (по порядку від початку; кожен етап окремим рядком: [дата, якщо відома] що робили → до чого дійшли):
- [2026-10-01] Етап → результат
Плюси:
- …
Мінуси / ризики:
- …
Що ламалось → як виправили:
- …
Юридичне / доступи / платежі (що треба знати наперед):
- …
Рішення (що вирішили і чому):
- …
Наступні кроки:
- …
Ідеї:
- …
[/CLIENT-OPS]`;

const list = (t: string, xs: string[]) => (xs.length ? `${t}:\n${xs.map((x) => `- ${x}`).join("\n")}` : "");

// Паспорт продукту текстом (для Джері і для промпту в Claude Code)
export function productMd(p: Product, full = true): string {
  const kn = listPItems(p.id, "knowledge", full ? 60 : 15), dec = listPItems(p.id, "decision", 20), log = listPItems(p.id, "log", full ? 10 : 4);
  const plan = listPItems(p.id, "plan").filter((x) => !x.done), ideas = listPItems(p.id, "idea", 15);
  const cl = productClients(p.id);
  return [
    `ПРОДУКТ: ${p.name} (product_id ${p.id}, код ${productCode(p.id)}, чат у Claude Code: «${chatTitle(p)}») — ${PRODUCT_KINDS[p.kind] ?? p.kind}, ${PRODUCT_STATUS[p.status] ?? p.status}`,
    [p.chat_url && `Чат Claude Code: ${p.chat_url}`, p.repo_url && `Репозиторій: ${p.repo_url}`, p.prod_url && `Прод: ${p.prod_url}`].filter(Boolean).join("\n"),
    (() => { const rq = listRequests(p.id, true); return rq.length ? `Відкриті правки:\n${rq.map((r) => `- ${reqCode(r.id)} (${r.status === "doing" ? "в роботі" : "нова"}, ${r.created_at.slice(0, 10)}${r.author ? `, ${r.author}` : ""}): ${r.text.replace(/\s+/g, " ").slice(0, 300)}`).join("\n")}` : ""; })(),
    p.summary && `Що це: ${p.summary}`,
    p.how && `Як працює: ${p.how}`,
    list("Головні фічі", lines(p.features)),
    list("З чого складається", lines(p.stack)),
    list("Посилання", lines(p.links)),
    list("Плюси", lines(p.pros)),
    list("Мінуси / ризики", lines(p.cons)),
    cl.length ? `Клієнти, які користуються: ${cl.map((c) => `${c.name}${c.note ? ` (${c.note})` : ""}`).join(", ")}` : "",
    kn.length ? `Що знаємо (не наступати вдруге):\n${kn.map((k) => `- [${P_KNOW[k.cat as keyof typeof P_KNOW] ?? "знання"}] ${k.title}${k.body ? ` — ${k.body.replace(/\s+/g, " ").slice(0, 400)}` : ""}`).join("\n")}` : "",
    dec.length ? `Рішення:\n${dec.map((d) => `- ${d.title}${d.body ? ` — ${d.body.replace(/\s+/g, " ").slice(0, 200)}` : ""}`).join("\n")}` : "",
    plan.length ? `Відкриті кроки: ${plan.map((x) => x.title).join("; ")}` : "",
    ideas.length ? `Ідеї: ${ideas.map((x) => x.title).join("; ")}` : "",
    log.length ? `Хронологія (по порядку):\n${productTimeline(p.id).slice(full ? -40 : -6).map((l) => `- ${l.created_at.slice(0, 10)}: ${l.title}${full && l.body ? ` — ${l.body.replace(/\*\*/g, "").replace(/\s+/g, " ").slice(0, 200)}` : ""}`).join("\n")}` : "",
    (() => { const u = productUpdates(p.id); return u.length ? `Оновлення (${u.length}): ${u.slice(-5).map((x) => `${x.title} (${x.created_at.slice(0, 10)})`).join("; ")}${u.at(-1)?.body.match(/Де зупинились:\*\*\s*([^\n]+)/)?.[1] ? `\nДе зупинились: ${u.at(-1)!.body.match(/Де зупинились:\*\*\s*([^\n]+)/)![1]}` : ""}` : ""; })(),
    p.next_step && `Наступний крок: ${p.next_step}`,
    sitePulseText(p.id),
  ].filter(Boolean).join("\n\n");
}

const orgShort = () => {
  const o = getOrg();
  return (Object.keys(ORG_FIELDS) as (keyof typeof ORG_FIELDS)[]).filter((k) => o[k]).map((k) => `${ORG_FIELDS[k].label}: ${o[k].replace(/\s+/g, " ").slice(0, 400)}`).join("\n");
};

// Послуга клієнта: хто клієнт і що вже записано в анкеті послуги — щоб Claude знав, для кого і навіщо
function serviceCtx(p: Product): string {
  if (!p.client_id || !p.service_type) return "";
  const c = getClient(p.client_id);
  if (!c) return "";
  const sv = isServiceType(p.service_type) ? getService(c.id, p.service_type) : undefined;
  const def = isServiceType(p.service_type) ? serviceDef(p.service_type) : undefined;
  const facts = sv && def ? def.fields.filter((f) => sv.details[f.key]).map((f) => `${f.label}: ${sv.details[f.key].replace(/\s+/g, " ").slice(0, 300)}`) : [];
  return [
    `Клієнт: ${c.name}${c.niche ? ` — ${c.niche}` : ""}${c.city ? `, ${c.city}` : ""}`,
    c.offer && `Що продає: ${c.offer.replace(/\s+/g, " ").slice(0, 300)}`,
    c.needs && `Потреби клієнта: ${c.needs.replace(/\s+/g, " ").slice(0, 300)}`,
    def && `Послуга: ${def.label}${sv?.tool_name ? ` · ${sv.tool_name}` : ""}`,
    ...facts,
  ].filter(Boolean).join("\n");
}
const DEV_FOCUS = `Мета запису — розвиток, а не «послугу здали»: зафіксувати, що зроблено, які фічі й інтеграції (API, CRM, пікселі, форми, боти), що можна продати клієнту далі і що саме дасть йому більше заявок / продажів / економії часу. У розділі «Ідеї» — конкретні наступні доробки з користю для бізнесу клієнта (1 рядок = ідея → навіщо), без води.`;

// Промпт у Claude Code: працюємо над існуючим продуктом (весь паспорт) або описуємо новий
export function productPrompt(productId: number | null): string {
  const p = productId ? getProduct(productId) : undefined;
  const org = orgShort();
  // Послуга клієнта без паспорта — одразу просимо повну витяжку
  if (p && p.client_id && !hasPassport(p.id)) return `Я Саша: роблю клієнтам сайти, CRM, автоматизації і веду кожну систему клієнта в Client Ops як продукт, щоб вона розвивалась. Ти — в чаті / репозиторії, де ми робимо «${p.name}».

<client>
${serviceCtx(p)}
</client>

${DEV_FOCUS}

Подивись код, структуру, історію комітів і все, що ми робили в цьому чаті. Нічого не змінюй. Видай повну витяжку СТРОГО в такому блоці (тільки факти з коду і нашої роботи, без вигадок, без паролів/токенів — замість них «[ключ у сховищі]»; порожні розділи пропусти):

${EXTRACT_TEMPLATE.replace("Продукт: назва програми", `Продукт: ${p.name}`).replace("Тип: програма / набір / послуга\n", "")}`;
  if (!p) return `Я Саша: будую для клієнтів системи (CRM, боти заявок, телефонія, реклама) через AI і веду всі свої продукти в системі Client Ops. Зараз ти в репозиторії програми, яку я хочу внести як продукт.
${org ? `\nПро нас:\n${org}\n` : ""}
Подивись код, README, історію комітів і що ми робили в цьому чаті. Нічого не змінюй. Видай паспорт продукту СТРОГО в такому блоці (тільки факти з коду і нашої роботи, без вигадок, без паролів/токенів — замість них «[ключ у сховищі]»; порожні розділи пропусти). Особливо важливо: що ламалось і як виправили, юридичні моменти, доступи, платежі — щоб наступного разу не наступати на ті самі граблі.

${EXTRACT_TEMPLATE}`;
  const sc = serviceCtx(p);
  return `Я Саша: веду свої продукти в системі Client Ops. Працюємо над продуктом «${p.name}».${sc ? `\n\n<client>\n${sc}\n</client>\n${DEV_FOCUS}` : ""} Нижче — його паспорт з моєї системи. Спирайся на нього: не ламай те, що працює, враховуй, що вже ламалось і які були юридичні/технічні нюанси. Відповідай українською, по суті.
${org ? `\n<org>\n${org}\n</org>\n` : ""}
<product>
${productMd(p)}
</product>

Коли я напишу «витяжка» (або наприкінці роботи) — видай оновлений паспорт СТРОГО в такому блоці (тільки факти, без ключів; списки — ПОВНІ актуальні, не тільки нове; порожні розділи пропусти):

${EXTRACT_TEMPLATE.replace("Продукт: назва програми", `Продукт: ${p.name}`)}`;
}

// Шаблон витяжки-оновлення: тільки нове з моменту, на якому зупинились
export const updateTemplate = (name: string, ver: number, since: string) => `${UPDATE_MARK}
Продукт: ${name}
Оновлення: ${ver}
Період: з ${since || "останньої витяжки"} по сьогодні
Коротко (одне речення — що це оновлення дало):
Що зробили (по порядку; кожен етап окремим рядком: [дата] що робили → до чого дійшли):
- [2026-11-05] …
Що змінилось для користувача (нові фічі, зміни):
- …
Що змінилось у складі (стек, модулі, API, база):
- …
Що ламалось → як виправили:
- …
Юридичне / доступи / платежі:
- …
Рішення (що вирішили і чому):
- …
Де зупинились (стан прямо зараз):
- …
Закриті правки (коди R-… з мого списку, які виправлено в цьому оновленні):
- R-…
Наступні кроки:
- …
Ідеї, як розвивати далі (ідея → навіщо):
- …
[/CLIENT-OPS]`;

// Промпт «Оновлення N»: Claude Code бачить, на чому ми зупинились, і віддає тільки нове
export function updatePrompt(productId: number): string {
  const p = getProduct(productId);
  if (!p) return "";
  const ver = nextUpdateVer(productId);
  const ups = productUpdates(productId);
  const last = ups.at(-1);
  const tl = productTimeline(productId).slice(-5);
  const since = (last?.created_at ?? tl.at(-1)?.created_at ?? "").slice(0, 10);
  const open = listPItems(productId, "plan").filter((x) => !x.done).map((x) => x.title);
  const sc = serviceCtx(p);
  return `Продукт «${p.name}» уже записаний у моїй системі Client Ops. Мені потрібне ОНОВЛЕННЯ ${ver} — тільки те, що зроблено ПІСЛЯ того, на чому ми зупинились. Не повторюй старе.
${sc ? `\n<client>\n${sc}\n</client>\n${DEV_FOCUS}\n` : ""}
На чому зупинились у моїй системі:
${last ? `- Останнє оновлення: «${last.title}» (${since})${last.body ? `
${last.body.replace(/\*\*/g, "").split("\n").filter(Boolean).slice(0, 6).map((x) => `  ${x}`).join("\n")}` : ""}` : `- Стартовий паспорт від ${since || "—"}`}
${tl.length ? `- Останні етапи хронології: ${tl.map((x) => `${x.created_at.slice(0, 10)} ${x.title}`).join("; ")}` : ""}
${open.length ? `- Відкриті кроки: ${open.join("; ")}` : ""}
${p.next_step ? `- Наступний крок був: ${p.next_step}` : ""}

Подивись, що ми робили в цьому чаті і в коді (коміти) після ${since || "останнього запису"}, і видай оновлення СТРОГО в такому блоці (тільки факти, без ключів і паролів; порожні розділи пропусти):

${updateTemplate(p.name, ver, since)}`;
}

// Промпт «Виправити правки»: паспорт + відкриті правки з кодами R-N → після роботи оновлення, де вказано закриті коди
export function requestPrompt(productId: number, ids?: number[]): string {
  const p = getProduct(productId);
  if (!p) return "";
  const rq = listRequests(productId, true).filter((r) => !ids?.length || ids.includes(r.id)).sort((a, b) => a.id - b.id);
  const ver = nextUpdateVer(productId);
  const since = (productUpdates(productId).at(-1)?.created_at ?? "").slice(0, 10);
  if (!rq.length) return updatePrompt(productId);
  return `Проєкт «${p.name}» (${productCode(p.id)}). Треба виправити правки нижче. Спирайся на паспорт: не ламай те, що працює, і враховуй, що вже ламалось. Відповідай українською.

<product>
${productMd(p, false)}
</product>

ПРАВКИ (зроби по черзі; якщо щось незрозуміло або ризиковано — спершу спитай мене):
${rq.map((r) => `${reqCode(r.id)} · ${r.created_at.slice(0, 10)} · від: ${r.author || REQ_SOURCE[r.source] || "—"}\n${r.text}`).join("\n\n")}

Порядок: 1) розберись у причині кожної правки; 2) виправ і перевір; 3) закоміть і запуш (як заведено в цьому репо); 4) коротко поясни, що зроблено по кожному R-коду.
Наприкінці видай оновлення СТРОГО в такому блоці (тільки факти, без ключів і паролів; у «Закриті правки» — тільки ті R-коди, які реально виправлено):

${updateTemplate(p.name, ver, since)}`;
}

type Ops = {
  product?: { name?: string; kind?: string; status?: string; summary?: string; how?: string; features?: string; stack?: string; links?: string; pros?: string; cons?: string; next_step?: string } | null;
  log?: { title: string; body?: string } | null;
  timeline?: { at?: string; title: string; result?: string; body?: string }[];
  knowledge?: { cat?: string; title: string; body?: string }[];
  decisions?: { title: string; body?: string }[];
  plan?: string[];
  ideas?: string[];
  update?: { title?: string; summary?: string; stopped?: string; changes?: string } | null;
};

// Витяжка → паспорт продукту (productId null — новий або знайдений за назвою)
export async function importProduct(text: string, productId: number | null): Promise<{ ok: true; id: number; summary: string[] } | { ok: false; error: string }> {
  const key = getApiKey();
  if (!key) return { ok: false, error: "Нема ключа Anthropic (Налаштування → Доступи)" };
  if (text.trim().length < 20) return { ok: false, error: "Порожня витяжка" };
  const cur = productId ? getProduct(productId) : undefined;
  const all = listProducts().map((p) => ({ id: p.id, name: p.name }));
  const isUpdate = text.includes(UPDATE_MARK);
  const state = cur ? { id: cur.id, name: cur.name, kind: cur.kind, status: cur.status, summary: cur.summary, how: cur.how, features: lines(cur.features), stack: lines(cur.stack), links: lines(cur.links), pros: lines(cur.pros), cons: lines(cur.cons), next_step: cur.next_step } : null;
  const system = `Ти розкладаєш витяжку з Claude Code у паспорт продукту системи Client Ops. Дають поточний паспорт (або null — новий продукт), список наявних продуктів і витяжку.
Поверни ТІЛЬКИ JSON:
{"product": {"name": "...", "kind": "app|kit|service", "status": "idea|building|live|improving|paused", "summary": "...", "how": "...", "features": "ПОВНИЙ перелік по рядку", "stack": "ПОВНИЙ перелік по рядку", "links": "по рядку «Назва — url»", "pros": "по рядку", "cons": "по рядку", "next_step": "..."},
 "timeline": [{"at": "YYYY-MM-DD або порожньо", "title": "етап — коротко", "result": "до чого дійшли", "body": "деталі пунктами"}] — ВСІ етапи з хронології витяжки по порядку, крім тих, що вже є в existing_timeline (порівнюй за змістом),
 "log": {"title": "що зроблено цього разу — одним рядком", "body": "коротко пунктами"} або null (якщо це вже покрито timeline — null),
 "knowledge": [{"cat": "fix|integration|legal|lesson", "title": "...", "body": "причина → рішення / що знати наперед"}],
 "decisions": [{"title": "...", "body": "чому"}],
 "plan": ["наступний крок", ...], "ideas": ["...", ...]}
${isUpdate ? `Це ОНОВЛЕННЯ (не повний паспорт): додай у JSON ще "update": {"title": "коротко про оновлення (з поля «Коротко»)", "summary": "що змінилось — пунктами", "stopped": "де зупинились", "changes": "що змінилось для користувача і в складі — пунктами"}; поля product повертай з урахуванням змін (нові фічі/склад додай до наявних), next_step = перший з «Наступних кроків»; timeline — етапи з «Що зробили».\n` : ""}Правила: тільки факти з витяжки; поля, яких у витяжці нема, повертай як є в паспорті (не стирай); списки зливай зі старими без дублів; юридичні моменти, доступи, платежі, верифікації → knowledge cat legal; ніяких ключів і паролів.`;
  try {
    const ops = await askJson<Ops>(system + "\nПиши стисло: body — до 3 коротких пунктів, без води.", `ПАСПОРТ:\n${JSON.stringify(state)}\n\nEXISTING_TIMELINE:\n${JSON.stringify(cur ? productTimeline(cur.id).map((x) => ({ at: x.created_at.slice(0, 10), title: x.title })) : [])}\n\nНАЯВНІ ПРОДУКТИ:\n${JSON.stringify(all)}\n\nВИТЯЖКА:\n${text.slice(0, 60000)}`);
    const res = applyProductOps(ops, productId, isUpdate);
    const closed = closeRequestsFromText(res.id, text, `закрито оновленням ${new Date().toISOString().slice(0, 10)}`);
    if (closed.length) res.summary.push(`Закрито правок: ${closed.map(reqCode).join(", ")}`);
    return { ok: true, ...res };
  } catch (e) {
    logError("product-import", e);
    return { ok: false, error: llmErrorText(e) };
  }
}

// Модель інколи повертає масив замість рядка або обʼєкт замість пункту плану — зводимо все до рядків, щоб запис не падав
const txt = (v: unknown): string =>
  v == null ? "" : typeof v === "string" ? v : Array.isArray(v) ? v.map(txt).filter(Boolean).join("\n")
  : typeof v === "object" ? txt((v as Record<string, unknown>).title ?? (v as Record<string, unknown>).text ?? Object.values(v as object)) : String(v);
function normOps(o: Ops): Ops {
  const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
  const arr = (v: unknown) => (Array.isArray(v) ? v : v == null ? [] : [v]);
  const fields = (v: unknown, keys: string[]) => { const x = obj(v); if (!x) return null; const r: Record<string, string> = {}; for (const k of keys) if (x[k] != null) r[k] = txt(x[k]); return r; };
  const items = (v: unknown, keys: string[]) => arr(v).map((x) => (typeof x === "string" ? { title: x } : fields(x, keys))).filter((x): x is Record<string, string> => !!x?.title?.trim());
  return {
    product: fields(o.product, ["name", "kind", "status", "summary", "how", "features", "stack", "links", "pros", "cons", "next_step"]),
    log: fields(o.log, ["title", "body"]) as Ops["log"],
    timeline: items(o.timeline, ["at", "title", "result", "body"]) as Ops["timeline"],
    knowledge: items(o.knowledge, ["cat", "title", "body"]) as Ops["knowledge"],
    decisions: items(o.decisions, ["title", "body"]) as Ops["decisions"],
    plan: arr(o.plan).map(txt).filter((x) => x.trim()),
    ideas: arr(o.ideas).map(txt).filter((x) => x.trim()),
    update: fields(o.update, ["title", "summary", "stopped", "changes"]),
  };
}

export function applyProductOps(raw: Ops, productId: number | null, isUpdate = false): { id: number; summary: string[] } {
  const ops = normOps(raw ?? {});
  const sum: string[] = [];
  const P = ops.product ?? {};
  const patch = {
    name: P.name?.trim() || undefined,
    kind: (P.kind && P.kind in PRODUCT_KINDS ? P.kind : undefined) as ProductKind | undefined,
    status: (P.status && P.status in PRODUCT_STATUS ? P.status : undefined) as ProductStatus | undefined,
    summary: P.summary || undefined, how: P.how || undefined, features: P.features || undefined, stack: P.stack || undefined,
    links: P.links || undefined, pros: P.pros || undefined, cons: P.cons || undefined, next_step: P.next_step || undefined,
  };
  let id = productId && getProduct(productId) ? productId : 0;
  if (id && getProduct(id)?.client_id) patch.name = undefined; // назва послуги клієнта («Сайт · Клієнт») лишається
  if (!id && patch.name) id = listProducts().find((p) => p.name.toLowerCase() === patch.name!.toLowerCase())?.id ?? 0;
  if (id) { updateProduct(id, patch); sum.push("Паспорт оновлено"); }
  else { id = addProduct({ ...patch, name: patch.name || "Новий продукт" }); sum.push(`Новий продукт «${patch.name || "Новий продукт"}»`); }
  // Номер: перша витяжка = старт (0), далі — Оновлення 1, 2, …; оновлення без паспорта теж іде номером
  const ver = isUpdate || hasPassport(id) ? nextUpdateVer(id) : 0;
  if (ver) {
    const u = ops.update ?? {};
    addPItem(id, { kind: "update", ver, title: `Оновлення ${ver}${u.title ? ` — ${u.title}` : ""}`, source: "extract",
      body: [u.summary && `**Що зробили:**\n${u.summary}`, u.changes && `**Що змінилось:**\n${u.changes}`, u.stopped && `**Де зупинились:** ${u.stopped}`].filter(Boolean).join("\n\n") });
    sum.push(`Оновлення ${ver}`);
  }
  const have = new Set(productTimeline(id).map((x) => x.title.trim().toLowerCase()));
  let nt = 0;
  for (const t of ops.timeline ?? []) {
    if (!t?.title?.trim() || have.has(t.title.trim().toLowerCase())) continue;
    addPItem(id, { ver, kind: "log", title: t.title.trim(), body: [t.result && `**До чого дійшли:** ${t.result}`, t.body].filter(Boolean).join("\n\n"), source: "extract", at: t.at });
    have.add(t.title.trim().toLowerCase()); nt++;
  }
  if (ops.log?.title && !have.has(ops.log.title.trim().toLowerCase())) { addPItem(id, { ver, kind: "log", title: ops.log.title, body: ops.log.body, source: "extract" }); nt++; }
  if (nt) sum.push(`Хронологія +${nt}`);
  for (const k of ops.knowledge ?? []) if (k.title) addPItem(id, { ver, kind: "knowledge", cat: k.cat && k.cat in P_KNOW ? k.cat : "lesson", title: k.title, body: k.body, source: "extract" });
  if (ops.knowledge?.length) sum.push(`Знання +${ops.knowledge.length}`);
  for (const d of ops.decisions ?? []) if (d.title) addPItem(id, { ver, kind: "decision", title: d.title, body: d.body, source: "extract" });
  if (ops.decisions?.length) sum.push(`Рішення +${ops.decisions.length}`);
  const open = new Set(listPItems(id, "plan").filter((x) => !x.done).map((x) => x.title.toLowerCase()));
  let np = 0;
  for (const t of ops.plan ?? []) if (t?.trim() && !open.has(t.trim().toLowerCase())) { addPItem(id, { ver, kind: "plan", title: t.trim(), source: "extract" }); np++; }
  if (np) sum.push(`Кроки +${np}`);
  for (const t of ops.ideas ?? []) if (t?.trim()) addPItem(id, { ver, kind: "idea", title: t.trim(), source: "extract" });
  if (ops.ideas?.length) sum.push(`Ідеї +${ops.ideas.length}`);
  return { id, summary: sum };
}

// Події від програм (Client Ops Connect): підпис, дедуп, запис; помилка/відгук → Саші в Telegram
const s = (v: unknown) => (v == null ? "" : String(v));
export async function appWebhook(productId: number, raw: string, h: Headers): Promise<{ status: number; body: Record<string, unknown> }> {
  const secret = appSecret(productId), p = getProduct(productId);
  // Відмова — записуємо причину, щоб у «Звʼязку» було видно, чому події не доходять (ProVector System 2.12)
  const reject = (status: number, why: string) => { if (p) setSetting(`app.reject.${productId}`, `${new Date().toISOString()}|${why}`); return { status, body: { ok: false, error: why } }; };
  if (!secret || !p) return { status: 404, body: { ok: false } };
  const ts = h.get("x-timestamp") ?? "", sig = h.get("x-signature") ?? "";
  const exp = "sha256=" + createHmac("sha256", secret).update(`${ts}.${raw}`).digest("hex");
  if (sig.length !== exp.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(exp))) return reject(401, sig ? "підпис не збігся: інший секрет або підписано не сире тіло / не «X-Timestamp.тіло»" : "нема заголовка X-Signature");
  if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 48 * 3600) return reject(401, `X-Timestamp не той: «${ts.slice(0, 20)}» (треба unix-секунди, не мілісекунди)`);
  let b: Record<string, unknown>;
  try { b = JSON.parse(raw) as Record<string, unknown>; } catch { return reject(400, "тіло не JSON"); }
  const event = s(b.event).slice(0, 60), eventId = s(b.event_id) || s(h.get("x-event-id"));
  if (!eventId || !event) return reject(422, "нема event_id або event");
  const data = (b.data ?? {}) as Record<string, unknown>;
  const summary = (s(b.summary) || s(data.message) || s(data.text) || s(data.notes) || event).replace(/\s+/g, " ").slice(0, 300) + (b.client ? ` · ${s(b.client).slice(0, 60)}` : "");
  const at = !Number.isNaN(Date.parse(s(b.occurred_at))) ? new Date(s(b.occurred_at)).toISOString() : new Date().toISOString();
  if (!addProductEvent({ event_id: eventId, product_id: productId, event, summary, data_json: JSON.stringify(data).slice(0, 8000), occurred_at: at })) return { status: 200, body: { ok: true, duplicate: true } };
  // Релізи в хронологію НЕ пишемо (кожен деплой = шум); вони видно в «Звʼязок → Події». Хронологія — з витяжок і оновлень.
  // Реліз → Саші в Telegram простими словами (тумблер auto.release_notes)
  if (event === "app.release" && autoOn("release_notes")) void import("./releaseNote").then((m) => m.sendReleaseNote(p.name, s(b.client), summary, data)).catch((e) => logError("release-note", e));
  // Самоаудит програми: знахідки (незручності, повільні місця, часті помилки) → ідеї продукту, без дублів
  if (event === "app.insight" && Array.isArray(data.items)) {
    const have = new Set(listPItems(productId, "idea").map((x) => x.title.toLowerCase()));
    for (const it of (data.items as Record<string, unknown>[]).slice(0, 20)) {
      const t = s(it.title).trim().slice(0, 200);
      if (!t || have.has(t.toLowerCase())) continue;
      addPItem(productId, { kind: "idea", title: t, source: "app", body: [it.severity && `**Важливість:** ${s(it.severity)}`, it.area && `**Де:** ${s(it.area)}`, it.why && `**Чому:** ${s(it.why)}`, it.fix && `**Як виправити:** ${s(it.fix)}`].filter(Boolean).join("\n\n") });
      have.add(t.toLowerCase());
    }
  }
  // Урок підключення від програми → дописується в інструкцію Client Ops Connect
  if (event === "app.lesson") {
    const { addLesson } = await import("./repo/connectLessons");
    addLesson({ product_id: productId, title: s(data.title) || summary, problem: s(data.problem), fix: s(data.fix), source: "app" });
  }
  // Щоденний звіт витрат сервісів від проєкту: app.usage з data.services = [{service, feature, units, unit, credits?, day?}]
  if (event === "app.usage" && Array.isArray(data.services)) {
    const { replaceProjectUsage } = await import("./repo/serviceUsage");
    const rows = (data.services as Record<string, unknown>[]).slice(0, 50).map((r) => ({ service: s(r.service).toLowerCase().replace(/\s+/g, "").slice(0, 30), feature: s(r.feature).slice(0, 80) || "інше", units: Number(r.units ?? r.qty) || 0, unit: s(r.unit).slice(0, 10), credits: r.credits == null ? null : Number(r.credits) || 0, cost_usd: r.cost_usd == null ? null : Number(r.cost_usd) || 0, calls: r.calls == null ? null : Number(r.calls) || 0 })).filter((r) => r.service);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(s(data.day)) ? s(data.day) : at.slice(0, 10);
    if (rows.length) replaceProjectUsage(productId, day, rows);
  }
  // Помилка → інцидент: однакова причина = один запис; Telegram лише на нову або повернуту (аудит 30.11)
  // Канал ожив → закриваємо його «мовчить» і коротко кажемо Саші; окремим інцидентом не пишемо
  const alive = event === "app.error" ? summary.match(/Канал ожив: (.+?)(\s+—\s+×\d+)?$/) : null;
  if (alive) {
    const { closeSilence } = await import("./repo/incidents");
    if (closeSilence(productId, alive[1].trim()) && autoOn("product_alerts")) {
      const { tg, tgOwner } = await import("./telegram");
      const owner = tgOwner();
      if (owner) await tg("sendMessage", { chat_id: owner, text: `✅ Знову працює: ${alive[1].trim()} · ${p.name}` }).catch(() => {});
    }
    return { status: 200, body: { ok: true } };
  }
  const inc = event === "app.error" ? recordIncident(productId, summary) : null;
  if ((event === "app.error" || event === "app.feedback" || event === "app.insight") && autoOn("product_alerts")) void (async () => {
    const { tg, tgOwner } = await import("./telegram");
    const owner = tgOwner();
    if (!owner) return;
    // Хто постраждав: клієнти продукту (або client з події) — щоб одразу було видно «на Аква Віті поломка»
    const cl = productClients(productId).map((c) => c.name);
    const who = [cl.length === 1 ? cl[0] : s(b.client), p.name].filter(Boolean).join(" · ");
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
    const link = host ? `\n\nЩо виправити: ${h.get("x-forwarded-proto") ?? "https"}://${host}/products/${productId}?v=connect` : "";
    if (event === "app.insight") {
      const items = Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [];
      if (!items.length) return;
      const high = items.filter((x) => s(x.severity) === "high").length;
      await tg("sendMessage", { chat_id: owner, text: `🔎 Самоаудит · ${who}\nЗнайшов ${items.length}${high ? `, важливих: ${high}` : ""}:\n${items.slice(0, 3).map((x) => `• ${s(x.title)}`).join("\n")}${link}` });
      return;
    }
    if (inc) {
      if (inc.kind === "repeat") return;
      // Тільки людською мовою: незнайому помилку спершу пояснює модель (один раз, відповідь запамʼятовується)
      let pe = plainError(summary);
      if (!pe) { try { const { explainErrors } = await import("./appErrorText"); await explainErrors(productId); } catch { /* нема ключа — нижче запасний текст */ } pe = plainError(summary); }
      // Баг у коді, який Claude лагодить сам: Саші не пишемо «зʼявилась» — прийде одразу «✅ Вирішено» (autoFix.ts). Саша, 02.12
      if (pe?.who !== "you" && pe?.who !== "nobody" && autoOn("auto_fix") && repoOf(p.repo_url)) return;
      // Мовчать заявки Meta: дивимось, чи реклама клієнта взагалі крутиться (витрати за вчора+сьогодні з кабінету)
      if (pe && /заявки з лід-форм Meta/i.test(pe.title)) {
        const ids = productClients(productId).map((c) => c.client_id);
        const row = ids.length ? db().prepare(`SELECT COUNT(DISTINCT a.account_id) n, COALESCE(SUM(d.spend), 0) v, MAX(a.currency) cur FROM meta_accounts a LEFT JOIN meta_daily d ON d.account_id = a.account_id AND d.date >= date('now', '-1 day')
          WHERE a.client_id IN (${ids.map(() => "?").join(",")})`).get(...ids) as { n: number; v: number; cur: string | null } : undefined;
        if (row?.n) pe = row.v < 0.01
          ? { ...pe, impact: "Реклама за вчора й сьогодні не витратила ні копійки — тому й заявок нема. Найчастіше: не оплачений кабінет або кампанії на паузі.", action: "Перевір оплату / баланс у рекламному кабінеті клієнта (або чи не на паузі кампанії). Оплатять — заявки підуть самі.", who: "you" }
          : { ...pe, impact: `Реклама крутиться (${Math.round(row.v * 100) / 100} ${row.cur ?? ""} за вчора й сьогодні), а заявки в CRM не доходять — схоже, злетіла передача заявок.`, action: "Глянь, чи є нові заявки в кабінеті Meta. Є — скажи Claude в чаті «заявки не доходять у CRM».", who: "you" };
      }
      const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const base = host.includes("sslip.io") ? "https://ops.alexbentsa.com" : `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
      const head = inc.kind === "back" ? `🔁 Повернулась проблема (виправляли ${(inc.inc.fixed_at ?? "").slice(8, 10)}.${(inc.inc.fixed_at ?? "").slice(5, 7)})` : "⚠️ Нова проблема";
      const body = pe
        ? [`<b>${esc(pe.title)}</b>`, pe.impact && `Чим загрожує: ${esc(pe.impact)}`, `Що зробити: ${esc(pe.action)}`, `Хто: ${esc(WHO[pe.who])}`]
        : ["<b>Незнайома помилка</b>", "Поки не вдалось пояснити простими словами — відкрий сторінку, там кнопка «Пояснити простими словами» і «Віддати Claude»."];
      await tg("sendMessage", { chat_id: owner, parse_mode: "HTML", disable_web_page_preview: true,
        text: [`${head} · ${esc(who)}`, "", ...body.filter(Boolean), "", host ? `Детально: ${base}/errors` : ""].join("\n").trim() });
      return;
    }
    // Відгук: однаковий — не частіше разу на годину
    const fp = `app.alert.${productId}.${createHash("sha1").update(summary.replace(/\d+/g, "#").toLowerCase()).digest("hex").slice(0, 16)}`;
    const last = getSetting(fp);
    if (last && Date.now() - Date.parse(last) < 3600_000) return;
    setSetting(fp, new Date().toISOString());
    await tg("sendMessage", { chat_id: owner, text: `💬 Відгук менеджера · ${who}\n${summary}${link}` });
  })().catch((e) => logError("product-alert", e));
  return { status: 200, body: { ok: true } };
}

// Промпт «виправити»: свіжі помилки, відгуки і знахідки самоаудиту → одне завдання для Claude Code + витяжка-оновлення
// «Виправити все це» — компактно: згруповано за причиною, P0/P1/P2, без паспорта (Claude Code бачить репо).
// Причина аудиту 14.11: старий промпт був 33k символів, Claude не брав його цілком.
type Cause = { key: string; title: string; n: number; last: string; ex: string[]; w: number };
const keyOf = (t: string) => t.toLowerCase().replace(/https?:\/\/\S+|\S*\/\S*/g, "").replace(/["'«»`][^"'«»`]{0,80}["'«»`]/g, "").replace(/\d+/g, "#").replace(/[^a-zа-яіїєґ# ]+/gi, " ").trim().split(/\s+/).filter(Boolean).slice(0, 4).join(" ");
// «cron meta-leads: job startup timeout» і «cron zadarma-ai: …» — одна причина: ключ = перше слово + суть після двокрапки
const causeKey = (t: string) => {
  const i = t.indexOf(":");
  const after = i > 0 ? keyOf(t.slice(i + 1)) : "";
  return after ? `${keyOf(t.slice(0, i)).split(" ")[0]}|${after}` : keyOf(t);
};
function causes(items: { text: string; n: number; last: string; w: number }[]): Cause[] {
  const m = new Map<string, Cause>();
  for (const it of items) {
    const k = causeKey(it.text) || it.text.slice(0, 30);
    const g = m.get(k);
    const ex = it.text.replace(/\s+/g, " ").slice(0, 110);
    if (g) { g.n += it.n; g.w = Math.max(g.w, it.w); if (it.last > g.last) g.last = it.last; if (g.ex.length < 3 && !g.ex.includes(ex)) g.ex.push(ex); }
    else m.set(k, { key: k, title: ex, n: it.n, last: it.last, ex: [], w: it.w });
  }
  return [...m.values()].sort((a, b) => b.w - a.w || b.n - a.n);
}
export function fixPrompt(productId: number): string {
  const p = getProduct(productId);
  if (!p) return "";
  const { since, errors, feedback } = productIssues(productId);
  const ideas = listPItems(productId, "idea").filter((x) => x.source === "app" && !x.done);
  const sev = (b: string) => (/Важливість:\*\*\s*high/i.test(b) ? 2 : /Важливість:\*\*\s*low/i.test(b) ? 0 : 1);
  const all = causes([
    ...errors.map((x) => ({ text: x.summary, n: x.n, last: x.last, w: /slow|повільн|rage|скасув/i.test(x.summary) ? 2 : 3 })),
    ...feedback.map((x) => ({ text: `Відгук: ${x.summary}`, n: x.n, last: x.last, w: 2 })),
    ...ideas.map((x) => ({ text: x.title, n: 1, last: x.created_at, w: sev(x.body) })),
  ]);
  const signals = errors.reduce((a, x) => a + x.n, 0) + feedback.reduce((a, x) => a + x.n, 0) + ideas.length;
  const top = all.slice(0, 6);
  const lvl = (c: Cause) => (c.w >= 3 ? "P0" : c.w === 2 ? "P1" : "P2");
  const when = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)} ${d.slice(11, 16)}`.trim();
  const lines = top.map((c) => `${lvl(c)} ${c.title}${c.n > 1 ? ` ×${c.n}` : ""} (останній ${when(c.last)})${c.ex.length ? `\n   схожі: ${c.ex.join("; ")}` : ""}`);
  const rest = all.length - top.length;
  return `${p.name} (${productCode(productId)}) · правки${since ? ` з ${since.slice(0, 10)}` : ""} · ${signals} сигналів → ${all.length} причин
Код, історія і паспорт — у репо${p.repo_url ? ` ${p.repo_url}` : ""}. Не переказуй — знайди причину і виправ.

${lines.join("\n") || "Нових сигналів нема."}${rest > 0 ? `\n(ще ${rest} дрібних — після цих)` : ""}

Порядок: P0 → перевір → P1 одним заходом → P2. Що не варто робити — скажи чому.
Наприкінці — блок оновлення (тільки факти, без ключів):

${updateTemplate(p.name, nextUpdateVer(productId), since.slice(0, 10))}`;
}

// Що програма повідомила після останнього «Розібрано»: однакові згруповані з лічильником
export function productIssues(productId: number): { since: string; errors: { summary: string; n: number; last: string }[]; feedback: { summary: string; n: number; last: string }[] } {
  const since = getSetting(`app.fixed_at.${productId}`) ?? "";
  const ev = productEvents(productId, 500).filter((e) => (e.event === "app.error" || e.event === "app.feedback") && (!since || e.received_at > since));
  const group = (kind: string) => {
    const m = new Map<string, { summary: string; n: number; last: string }>();
    for (const e of ev.filter((x) => x.event === kind)) {
      const k = e.summary.replace(/\s*—\s*×\d+\s*$/, "").replace(/\d+/g, "#").toLowerCase();
      const g = m.get(k);
      if (g) g.n++; else m.set(k, { summary: e.summary, n: 1, last: e.received_at });
    }
    return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 30);
  };
  return { since, errors: group("app.error"), feedback: group("app.feedback") };
}

// Коротко про організацію і продукти — у системний промпт Джері
// Свіже з AI-радару, що Саша взяв, + коротко карта ринку — щоб Джері радив з сьогоднішніх інструментів, а не зі старої памʼяті
export function radarBlock(): string {
  const acc = radarAccepted(60, 12);
  const map = (getSetting("radar.map") ?? "").replace(/\n{2,}/g, "\n").slice(0, 1200);
  if (!acc.length && !map) return "";
  return [`СВІЖЕ В AI (з радару, Розвиток → Радар; новіше за твої знання — довіряй цьому, деталі — ai_radar):`,
    ...acc.map((r) => `- ${r.title}${r.how ? ` — ${r.how.replace(/\s+/g, " ").slice(0, 160)}` : ""}`),
    map && `Карта ринку (${(getSetting("radar.map_at") ?? "").slice(0, 10)}):\n${map}`].filter(Boolean).join("\n");
}

export function orgBlock(): string {
  const org = orgShort();
  const ps = listProducts();
  if (!org && !ps.length) return "";
  return [org && `Організація Саші (вкладка «Розвиток»):\n${org}`, ps.length ? `Наші продукти (вкладка «Продукти», деталі — product_get):\n${ps.map((p) => `- [product_id ${p.id}] ${p.name} — ${PRODUCT_KINDS[p.kind] ?? p.kind}, ${PRODUCT_STATUS[p.status] ?? p.status}${p.summary ? `: ${p.summary.replace(/\s+/g, " ").slice(0, 140)}` : ""}`).join("\n")}` : ""].filter(Boolean).join("\n\n");
}
