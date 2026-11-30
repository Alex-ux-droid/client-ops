// Уроки підключення до Client Ops: дописуються в кінець інструкції Connect (вона «вчиться» на кожному проєкті)
import { db } from "../db";

export type Lesson = { id: number; product_id: number | null; product_name: string | null; title: string; problem: string; fix: string; source: string; created_at: string };
export const listLessons = () => db().prepare("SELECT l.*, p.name product_name FROM connect_lessons l LEFT JOIN products p ON p.id = l.product_id ORDER BY l.id").all() as Lesson[];
// Однакова назва — не дублюємо (повтор оновлює текст)
export function addLesson(l: { product_id?: number | null; title: string; problem?: string; fix?: string; source?: "app" | "manual" }): void {
  const t = l.title.trim().slice(0, 160);
  if (!t) return;
  db().prepare(`INSERT INTO connect_lessons (product_id, title, problem, fix, source) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(title) DO UPDATE SET problem = excluded.problem, fix = excluded.fix`).run(l.product_id ?? null, t, (l.problem ?? "").slice(0, 800), (l.fix ?? "").slice(0, 800), l.source ?? "app");
}
export const deleteLesson = (id: number) => db().prepare("DELETE FROM connect_lessons WHERE id = ?").run(id);
