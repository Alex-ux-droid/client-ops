// Майстер підключення проєкту до Client Ops: 4 кроки, стан рахується з даних (нічого руками не відмічається)
import { appSecret, FIX_WORKFLOW_MARK } from "./products";
import { browse, githubToken, repoOf } from "./github";
import { getSetting, setSetting } from "./repo/settings";
import type { Product } from "./repo/products";

export const WORKFLOW_PATH = ".github/workflows/client-ops-fix.yml";
export type Steps = { repo: string | null; secret: boolean; events: boolean; autofix: boolean | null; autofixOld: boolean; done: number };

// Workflow у репо: кеш 6 год (settings connect.wf.<id> = "1|o|0@ISO": є / старий, без автозлиття / нема); force — «Перевірити»
async function wfRaw(p: Product, force: boolean): Promise<string | null> {
  const repo = repoOf(p.repo_url);
  if (!repo || !githubToken()) return null;
  const [v, at] = (getSetting(`connect.wf.${p.id}`) ?? "").split("@");
  if (!force && at && Date.now() - Date.parse(at) < 6 * 3600_000) return v;
  try {
    const f = await browse(repo, WORKFLOW_PATH);
    const val = "content" in f && typeof f.content === "string" ? (f.content.includes(FIX_WORKFLOW_MARK) ? "1" : "o") : "0";
    setSetting(`connect.wf.${p.id}`, `${val}@${new Date().toISOString()}`);
    return val;
  } catch (e) {
    if (/Не знайдено/.test((e as Error).message)) { setSetting(`connect.wf.${p.id}`, `0@${new Date().toISOString()}`); return "0"; }
    return v || null;
  }
}
export async function workflowState(p: Product, force = false): Promise<boolean | null> {
  const v = await wfRaw(p, force);
  return v == null ? null : v === "1" || v === "o";
}
export const workflowOld = (p: Product) => (getSetting(`connect.wf.${p.id}`) ?? "").startsWith("o");

export async function projectSteps(p: Product): Promise<Steps> {
  const repo = repoOf(p.repo_url), secret = !!appSecret(p.id), events = !!p.last_event_at;
  const autofix = await workflowState(p).catch(() => null);
  return { repo, secret, events, autofix, autofixOld: workflowOld(p), done: [!!repo, secret, events, autofix === true].filter(Boolean).length };
}

// Без запиту до GitHub — для плиток у списку проєктів (автолагодження з кешу останньої перевірки)
export function stepsCached(p: Product): number {
  const wf = /^[1o]/.test(getSetting(`connect.wf.${p.id}`) ?? "");
  return [!!repoOf(p.repo_url), !!appSecret(p.id), !!p.last_event_at, wf].filter(Boolean).length;
}
