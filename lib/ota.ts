// iPhone: оновлення по повітрю з сервера (deploy/ota.sh), без GitHub Actions. Токен Expo — EXPO_TOKEN у .env.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { setEnvVar } from "./secrets";

const LOG = "/var/lib/client-ops/ota.log";
export const hasExpoToken = () => (process.env.EXPO_TOKEN?.trim().length ?? 0) >= 20;
export const saveExpoToken = (v: string | null) => setEnvVar("EXPO_TOKEN", v);

/** Останні рядки журналу оновлень iPhone. */
export function otaLog(n = 4): string[] {
  try { return fs.readFileSync(LOG, "utf8").trim().split("\n").slice(-n).reverse(); } catch { return []; }
}

/** Запустити оновлення зараз (у фоні; результат — у журналі). */
export function runOta(): boolean {
  const script = path.join(process.cwd(), "deploy", "ota.sh");
  if (!fs.existsSync(script)) return false;
  spawn("bash", [script], { detached: true, stdio: "ignore" }).unref();
  return true;
}
