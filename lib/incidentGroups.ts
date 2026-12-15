// Моніторинг помилок для iPhone (Саша 15.12): групи за потребою втручання, повтори злиті за системою і причиною.
// critical — горить зараз і треба мені; action — треба зробити мені (є задача); watch — система лагодить або чекає відновлення;
// resolved — вирішені за 30 днів. «Мине само» не кажемо без даних: показуємо, коли востаннє було і скільки разів.
import { db } from "./db";
import { plainError } from "./appErrorText";
import { stageOf } from "./autoFix";
import { listIncidents, type Incident } from "./repo/incidents";

export type ErrLevel = "critical" | "action" | "watch" | "resolved";
export type ErrGroup = {
  key: string; level: ErrLevel; system: string; cause: string; hits: number; count: number;
  last: string; first: string; what: string; todo: string; ids: number[]; note: string;
};

const ago = (s: string) => (Date.now() - Date.parse(s.replace(" ", "T") + "Z")) / 3600_000;
export const causeOf = (i: Incident) => plainError(i.summary)?.title ?? i.summary.replace(/\s+/g, " ").replace(/\d{3,}/g, "N").slice(0, 90);

function levelOf(i: Incident): ErrLevel {
  const st = stageOf(i);
  if (st === "fixed") return "resolved";
  if (st === "you") return i.big || (ago(i.last_at) < 6 && i.hits >= 5) ? "critical" : "action";
  return "watch";
}
const watchNote = (i: Incident) => {
  const st = stageOf(i), h = Math.round(ago(i.last_at));
  const when = h < 1 ? "щойно" : h < 48 ? `${h} год тому` : `${Math.round(h / 24)} дн. тому`;
  return st === "claude" ? `Claude лагодить · востаннє ${when}` : st === "new" ? `Claude візьме в роботу · востаннє ${when}` : `Перевіряємо, чи повториться · востаннє ${when}`;
};

export function errorGroups(): ErrGroup[] {
  const open = listIncidents().filter((i) => i.status !== "fixed");
  const fixed = db().prepare(`SELECT i.*, p.name AS product_name FROM incidents i JOIN products p ON p.id = i.product_id
    WHERE i.status = 'fixed' AND i.fixed_at >= datetime('now', '-30 days') ORDER BY i.fixed_at DESC LIMIT 60`).all() as Incident[];
  const map = new Map<string, ErrGroup>();
  for (const i of [...open, ...fixed]) {
    const level = levelOf(i), cause = causeOf(i);
    const key = `${level}|${i.product_id}|${cause}`;
    const p = plainError(i.summary);
    const g = map.get(key);
    if (g) {
      g.hits += i.hits; g.count += 1; g.ids.push(i.id);
      if (i.last_at > g.last) g.last = i.last_at;
      if (i.first_at < g.first) g.first = i.first_at;
    } else {
      map.set(key, {
        key, level, system: i.product_name, cause, hits: i.hits, count: 1, last: i.last_at, first: i.first_at, ids: [i.id],
        what: p?.impact ?? i.summary.slice(0, 300), todo: p?.action ?? "",
        note: level === "watch" ? watchNote(i) : level === "resolved" ? (i.fix_note ?? "виправлено") : i.fix_note ?? "",
      });
    }
  }
  const order: ErrLevel[] = ["critical", "action", "watch", "resolved"];
  return [...map.values()].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level) || b.last.localeCompare(a.last));
}
