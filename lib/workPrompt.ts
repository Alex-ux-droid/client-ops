// Промпти «Над чим я працюю» і «Що нового по проєкту»: Саша копіює (з телефона чи вебу), вставляє в чат,
// де обговорював роботу (Claude, ChatGPT, Telegram-переписка), той видає блок [CLIENT-OPS:РОБОТА],
// Саша вставляє блок Джері — Джері створює/оновлює проєкти, задачі, зроблене (маршрут у SYSTEM, lib/agent/run.ts).
import { CLIENT_KINDS, getClientRow, listClients } from "./repo/clients";
import { listTasks } from "./repo/tasks";
import { listWork } from "./repo/worklog";

export const WORK_MARK = "[CLIENT-OPS:РОБОТА]";
const KIND_UA: Record<string, string> = { client: "клієнт", partner: "партнер", own_product: "свій", personal: "особисте" };
const STATUS_UA: Record<string, string> = { active: "активний", lead: "лід", paused: "пауза" };
const today = () => new Date().toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv" });

const RULES = `Правила:
- Тільки факти з цього чату. Нічого не вигадуй. Не знаєш — пропусти.
- Коротко, пунктами, конкретно: назви, цифри, дати, хто що робить.
- Назву проєкту пиши ТОЧНО так, як у списку «вже є в системі», якщо це той самий проєкт.
- Ніяких паролів, токенів, ключів — пиши «[ключ]».
- Порожні рядки пропускай. Відповідь — ТІЛЬКИ блок нижче, без вступу.`;

const BLOCK = (extra = "") => `${WORK_MARK}
Дата: ${today()}
## Проєкт: «назва» | категорія: клієнт / партнер / свій / особисте | стан: активний / лід / пауза
Що це: одне речення
Зроблено:
- …${extra}
Відкриті задачі (від найважливішого; [!] — терміново):
- [!] що зробити — до коли (якщо відомо)
Висить / чекаю на когось:
- що — від кого
Наступний крок: …
(повтори «## Проєкт» для кожного проєкту)
[/CLIENT-OPS]`;

// «Над чим я працюю»: усі проєкти з чату — категорія, що зроблено, що висить, пріоритети.
export function workPrompt(): string {
  const known = listClients().filter((c) => c.status !== "archived" && !c.deleted_at)
    .map((c) => `- «${c.name}» — ${KIND_UA[c.kind] ?? "клієнт"}, ${STATUS_UA[c.status] ?? c.status}`);
  return `Пройдись по ВСЬОМУ цьому чату і витягни, над чим я працюю: кожен проєкт окремо — клієнти, партнери, мої власні проєкти, особисте. Для кожного: що вже зроблено, що відкрите, що висить і що найважливіше. Мій помічник Джері запише це в мою систему Client Ops.

Вже є в системі (${known.length}):
${known.join("\n") || "- поки нічого"}

${RULES}

${BLOCK()}`;
}

// «Що нового по проєкту»: що система вже знає + просимо ТІЛЬКИ нове, і які відкриті задачі вже закриті.
export function updatePrompt(clientId: number): string | null {
  const c = getClientRow(clientId);
  if (!c) return null;
  const open = listTasks("all", clientId).filter((t) => t.status !== "done");
  const work = listWork(clientId, 10);
  return `Що нового по проєкту «${c.name}» (${CLIENT_KINDS[c.kind] ?? "Клієнт"}) у цьому чаті? Ось що вже знає моя система Client Ops на ${today()} — НЕ повторюй цього, дай тільки нове або змінене.

Відкриті задачі в системі:
${open.map((t) => `- ${t.title}${t.due_date ? ` (до ${t.due_date})` : ""}`).join("\n") || "- нема"}
Останнє зроблене:
${work.map((w) => `- ${w.done_at.slice(0, 10)}: ${w.what}`).join("\n") || "- нема"}
Наступний крок у системі: ${c.next_step || "—"}

${RULES}
- Якщо з чату видно, що якась відкрита задача вже виконана, — впиши її ДОСЛІВНО в «Закрито».

${BLOCK(`
Закрито (відкриті задачі зі списку вище, які вже виконані — назва дослівно):
- …`).replace("## Проєкт: «назва»", `## Проєкт: «${c.name}»`)}`;
}
