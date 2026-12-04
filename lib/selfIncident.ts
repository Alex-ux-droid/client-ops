// Помилки самого Client Ops → «Помилки» (продукт «Client Ops»), далі той самий шлях, що в CRM:
// робот на GitHub лагодить код; гроші/ключі — Саші в бот один раз на нову помилку.
import { db } from "./db";
import { recordIncident } from "./repo/incidents";
import { plainError } from "./appErrorText";

let pid: number | null | undefined;
const selfId = () => (pid !== undefined ? pid : (pid = (db().prepare("SELECT id FROM products WHERE name = 'Client Ops'").get() as { id: number } | undefined)?.id ?? null));

export async function selfIncident(where: string, message: string): Promise<void> {
  const id = selfId();
  if (!id) return;
  const summary = `Помилка (${where}): ${message}`.slice(0, 300);
  const { kind } = recordIncident(id, summary);
  if (kind === "repeat" || plainError(summary)?.who !== "you") return;
  const { tg, tgOwner } = await import("./telegram");
  const owner = tgOwner();
  if (owner) await tg("sendMessage", { chat_id: owner, text: `✋ Client Ops: ${plainError(summary)!.title}\n${plainError(summary)!.action}` });
}
