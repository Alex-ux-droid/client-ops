import { db } from "../db";

export type ChatAction = { kind: string; text: string; href?: string };
export type ChatMessage = { id: number; client_id: number | null; role: "user" | "assistant"; content: string; actions: ChatAction[]; created_at: string };

export function listChat(clientId: number | null, limit = 40): ChatMessage[] {
  const rows = db().prepare(`SELECT * FROM (SELECT * FROM chat_messages WHERE client_id IS ? ORDER BY id DESC LIMIT ?) ORDER BY id`)
    .all(clientId, limit) as (Omit<ChatMessage, "actions"> & { actions_json: string })[];
  return rows.map(({ actions_json, ...r }) => ({ ...r, actions: JSON.parse(actions_json) as ChatAction[] }));
}

export function addChat(clientId: number | null, role: "user" | "assistant", content: string, actions: ChatAction[] = []): void {
  db().prepare("INSERT INTO chat_messages (client_id, role, content, actions_json) VALUES (?, ?, ?, ?)")
    .run(clientId, role, content, JSON.stringify(actions));
}

export function clearChat(clientId: number | null): void {
  db().prepare("DELETE FROM chat_messages WHERE client_id IS ?").run(clientId);
}

/** Діалоги: загальний (clientId null) і по проєктах — останнє повідомлення, скільки всього. */
export function chatThreads(): { clientId: number | null; name: string; kind: string; last: string; at: string; count: number }[] {
  const rows = db().prepare(`SELECT m.client_id, c.name, c.kind, COUNT(*) n, MAX(m.id) last_id FROM chat_messages m LEFT JOIN clients c ON c.id = m.client_id
    GROUP BY m.client_id ORDER BY last_id DESC LIMIT 50`).all() as { client_id: number | null; name: string | null; kind: string | null; n: number; last_id: number }[];
  const one = db().prepare("SELECT content, created_at FROM chat_messages WHERE id = ?");
  return rows.map((r) => {
    const m = one.get(r.last_id) as { content: string; created_at: string };
    return { clientId: r.client_id, name: r.client_id ? r.name ?? "Проєкт" : "Загальний", kind: r.client_id ? r.kind || "client" : "personal", last: m.content.replace(/\s+/g, " ").slice(0, 140), at: m.created_at, count: r.n };
  });
}
