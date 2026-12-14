// Журнал викликів Claude-конектора (MCP): час, tool, параметри, результат.
import { db } from "../db";

export type McpCall = { id: number; at: string; tool: string; params: string; result: string; status: string; ms: number };

const cut = (v: string, max: number) => (v.length > max ? `${v.slice(0, max)}…` : v);

export function logMcpCall(tool: string, params: unknown, result: unknown, status: "ok" | "error" | "preview" | "denied", ms: number): void {
  const p = JSON.stringify(params ?? {});
  const r = typeof result === "string" ? result : JSON.stringify(result ?? null);
  db().prepare("INSERT INTO mcp_calls (tool, params, result, status, ms) VALUES (?, ?, ?, ?, ?)").run(tool, cut(p, 8000), cut(r, 8000), status, Math.round(ms));
}

export function listMcpCalls(opts: { limit?: number; tool?: string; status?: string } = {}): McpCall[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (opts.tool) { where.push("tool = ?"); args.push(opts.tool); }
  if (opts.status) { where.push("status = ?"); args.push(opts.status); }
  args.push(Math.min(500, Math.max(1, opts.limit ?? 50)));
  return db().prepare(`SELECT * FROM mcp_calls ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY id DESC LIMIT ?`).all(...args) as McpCall[];
}

export function mcpCallStats(days = 7): { tool: string; n: number; errors: number }[] {
  return db().prepare(`SELECT tool, COUNT(*) n, SUM(status = 'error') errors FROM mcp_calls WHERE at >= datetime('now', ?) GROUP BY tool ORDER BY n DESC`).all(`-${days} days`) as { tool: string; n: number; errors: number }[];
}
