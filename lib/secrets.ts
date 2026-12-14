// Ключі живуть тільки в .env. Сторінка «Налаштування» дописує ключ у .env на сервері
// і одразу кладе його в process.env, без перезапуску.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ENV_FILE = path.join(process.cwd(), ".env");

export function getApiKey(): string | null {
  return process.env.ANTHROPIC_API_KEY?.trim() || null;
}

export function maskKey(key: string | null): string {
  return key ? `${key.slice(0, 10)}…${key.slice(-4)}` : "";
}

// Записати (або прибрати, value = null) змінну в .env і в поточний процес
export function setEnvVar(name: string, value: string | null): void {
  // Перенос рядка у значенні дописав би в .env чужу змінну (напр. APP_PASSWORD)
  if (!/^[A-Z][A-Z0-9_]*$/.test(name) || (value !== null && /[\r\n]/.test(value))) throw new Error("Недопустиме значення ключа");
  const re = new RegExp(`^${name}=.*\\n?`, "m");
  let text = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, "utf8") : "";
  text = text.replace(re, "");
  if (value !== null) text = `${text.replace(/\n?$/, "\n")}${name}=${value}\n`.replace(/^\n/, "");
  fs.writeFileSync(ENV_FILE, text, { mode: 0o600 });
  if (value === null) delete process.env[name];
  else process.env[name] = value;
}

export function saveApiKey(key: string): void {
  setEnvVar("ANTHROPIC_API_KEY", key);
}

export const AGENT_TOKEN_DAYS = 90; // 22.11: Саша попросив довше за 7 днів — 90 днів, вимкнути можна будь-коли
export function hasAgentToken(): boolean {
  const exp = Number(process.env.AGENT_TOKEN_EXPIRES || 0);
  return (process.env.AGENT_TOKEN?.length ?? 0) >= 32 && (!exp || exp > Date.now());
}
export const agentTokenExpires = () => Number(process.env.AGENT_TOKEN_EXPIRES || 0) || null;

export function createAgentToken(): string {
  const token = randomBytes(32).toString("hex");
  setEnvVar("AGENT_TOKEN", token);
  setEnvVar("AGENT_TOKEN_EXPIRES", String(Date.now() + AGENT_TOKEN_DAYS * 86400_000));
  setEnvVar("AGENT_TOKEN_DAYS_SET", String(AGENT_TOKEN_DAYS));
  return token;
}

// Старий ключ без терміну — ставимо термін від сьогодні (раз, при старті)
export function ensureAgentTokenExpiry(): void {
  if ((process.env.AGENT_TOKEN?.length ?? 0) < 32) return;
  const max = Date.now() + AGENT_TOKEN_DAYS * 86400_000;
  const exp = Number(process.env.AGENT_TOKEN_EXPIRES || 0);
  if (!exp || exp > max + 3600_000) setEnvVar("AGENT_TOKEN_EXPIRES", String(max));
  // Один раз: чинний 7-денний ключ продовжуємо до 90 днів, щоб не генерувати новий (маркер AGENT_TOKEN_DAYS_SET у .env)
  else if (process.env.AGENT_TOKEN_DAYS_SET !== String(AGENT_TOKEN_DAYS) && exp > Date.now()) {
    setEnvVar("AGENT_TOKEN_EXPIRES", String(max));
    setEnvVar("AGENT_TOKEN_DAYS_SET", String(AGENT_TOKEN_DAYS));
  }
}

export function revokeAgentToken(): void {
  setEnvVar("AGENT_TOKEN", null);
  setEnvVar("AGENT_TOKEN_EXPIRES", null);
}

// Ключ Claude-конектора (MCP, /mcp): окремий від AGENT_TOKEN, без терміну — вимикається кнопкою або тумблером
export function hasMcpToken(): boolean {
  return (process.env.MCP_TOKEN?.length ?? 0) >= 32;
}
export function createMcpToken(): string {
  const token = `co_mcp_${randomBytes(32).toString("hex")}`;
  setEnvVar("MCP_TOKEN", token);
  return token;
}
export function revokeMcpToken(): void {
  setEnvVar("MCP_TOKEN", null);
}
