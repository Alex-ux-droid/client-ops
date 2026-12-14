// Claude-конектор (MCP): https://ops.alexbentsa.com/mcp. Публічна адреса (пропущена в proxy.ts) — свій ключ MCP_TOKEN.
import { handleMcp } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const POST = (req: Request) => handleMcp(req);
export const GET = (req: Request) => handleMcp(req);
export const DELETE = (req: Request) => handleMcp(req);
