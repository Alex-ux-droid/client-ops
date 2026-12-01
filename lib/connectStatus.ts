// Майстер підключення проєкту до Client Ops: 4 кроки, стан рахується з даних (нічого руками не відмічається)
import { appSecret } from "./products";
import { fileExists, githubToken, repoOf } from "./github";
import { getSetting, setSetting } from "./repo/settings";
import type { Product } from "./repo/products";

export const WORKFLOW_PATH = ".github/workflows/client-ops-fix.yml";
export type Steps = { repo: string | null; secret: boolean; events: boolean; autofix: boolean | null; done: number };

// Workflow у репо: кеш 6 год (settings connect.wf.<id> = "1|0@ISO"); force — кнопка «Перевірити»
export async function workflowState(p: Product, force = false): Promise<boolean | null> {
  const repo = repoOf(p.repo_url);
  if (!repo || !githubToken()) return null;
  const [v, at] = (getSetting(`connect.wf.${p.id}`) ?? "").split("@");
  if (!force && at && Date.now() - Date.parse(at) < 6 * 3600_000) return v === "1";
  try {
    const ok = await fileExists(repo, WORKFLOW_PATH);
    setSetting(`connect.wf.${p.id}`, `${ok ? 1 : 0}@${new Date().toISOString()}`);
    return ok;
  } catch { return v === "1" ? true : v === "0" ? false : null; }
}

export async function projectSteps(p: Product): Promise<Steps> {
  const repo = repoOf(p.repo_url), secret = !!appSecret(p.id), events = !!p.last_event_at;
  const autofix = await workflowState(p).catch(() => null);
  return { repo, secret, events, autofix, done: [!!repo, secret, events, autofix === true].filter(Boolean).length };
}

// Без запиту до GitHub — для плиток у списку проєктів (автолагодження з кешу останньої перевірки)
export function stepsCached(p: Product): number {
  const wf = (getSetting(`connect.wf.${p.id}`) ?? "").startsWith("1");
  return [!!repoOf(p.repo_url), !!appSecret(p.id), !!p.last_event_at, wf].filter(Boolean).length;
}
