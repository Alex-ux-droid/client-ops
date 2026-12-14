// Аудит клієнта: один робочий аудит на клієнта (останній), фото — файли поруч із базою (audit-photos/<id>.jpg)
import fs from "node:fs";
import path from "node:path";
import { db } from "../db";
import { dbPath } from "../migrate.mjs";
import { normAudit, parseSummary, type AuditData, type AuditSummary } from "../audit";

type Row = { id: number; client_id: number; title: string; status: string; data: string; summary: string; created_at: string; updated_at: string };
export type Audit = Omit<Row, "data" | "summary"> & { data: AuditData; summary: AuditSummary | null };
export type AuditPhoto = { id: number; audit_id: number; file: string; caption: string; area: string; created_at: string };

export const PHOTO_DIR = () => path.join(path.dirname(dbPath()), "audit-photos");

const toAudit = (r: Row): Audit => {
  let data: unknown = {};
  try { data = JSON.parse(r.data); } catch { /* пошкоджений JSON — порожній аудит */ }
  return { ...r, data: normAudit(data), summary: parseSummary(r.summary) };
};

export function latestAudit(clientId: number): Audit | null {
  const r = db().prepare("SELECT * FROM audits WHERE client_id = ? ORDER BY id DESC LIMIT 1").get(clientId) as Row | undefined;
  return r ? toAudit(r) : null;
}
export const getAudit = (id: number) => { const r = db().prepare("SELECT * FROM audits WHERE id = ?").get(id) as Row | undefined; return r ? toAudit(r) : null; };
export const hasAudit = (clientId: number) => !!db().prepare("SELECT 1 FROM audits WHERE client_id = ?").get(clientId);

// Створити, якщо ще нема (перше збереження або перше фото)
export function ensureAudit(clientId: number): Audit {
  const ex = latestAudit(clientId);
  if (ex) return ex;
  const id = Number(db().prepare("INSERT INTO audits (client_id, title) VALUES (?, ?)").run(clientId, `Аудит ${new Date().toISOString().slice(0, 10)}`).lastInsertRowid);
  return getAudit(id)!;
}

export function saveAuditData(clientId: number, raw: unknown): Audit {
  const a = ensureAudit(clientId);
  db().prepare("UPDATE audits SET data = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(normAudit(raw)), a.id);
  return getAudit(a.id)!;
}
export const saveAuditSummary = (id: number, s: AuditSummary) => db().prepare("UPDATE audits SET summary = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(s), id);
export const setAuditStatus = (id: number, status: "draft" | "done") => db().prepare("UPDATE audits SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);

export const listPhotos = (auditId: number) => db().prepare("SELECT * FROM audit_photos WHERE audit_id = ? ORDER BY id").all(auditId) as AuditPhoto[];
export const getPhoto = (id: number) => db().prepare("SELECT * FROM audit_photos WHERE id = ?").get(id) as AuditPhoto | undefined;
export const photoClient = (id: number) => (db().prepare("SELECT a.client_id FROM audit_photos p JOIN audits a ON a.id = p.audit_id WHERE p.id = ?").get(id) as { client_id: number } | undefined)?.client_id;

export async function addPhoto(clientId: number, buf: Buffer, opts: { caption?: string; area?: string } = {}): Promise<AuditPhoto> {
  const a = ensureAudit(clientId);
  const sharp = (await import("sharp")).default;
  // поворот за EXIF (фото з телефона), до 2000px, JPEG — щоб диск не пух
  const jpg = await sharp(buf).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
  const dir = PHOTO_DIR();
  fs.mkdirSync(dir, { recursive: true });
  const id = Number(db().prepare("INSERT INTO audit_photos (audit_id, file, caption, area) VALUES (?, '', ?, ?)").run(a.id, (opts.caption ?? "").slice(0, 300), (opts.area ?? "").slice(0, 30)).lastInsertRowid);
  const file = `${a.client_id}-${id}.jpg`;
  fs.writeFileSync(path.join(dir, file), jpg);
  db().prepare("UPDATE audit_photos SET file = ? WHERE id = ?").run(file, id);
  db().prepare("UPDATE audits SET updated_at = datetime('now') WHERE id = ?").run(a.id);
  return getPhoto(id)!;
}
export function updatePhoto(id: number, p: { caption?: string; area?: string }): void {
  if (p.caption != null) db().prepare("UPDATE audit_photos SET caption = ? WHERE id = ?").run(p.caption.slice(0, 300), id);
  if (p.area != null) db().prepare("UPDATE audit_photos SET area = ? WHERE id = ?").run(p.area.slice(0, 30), id);
}
export function deletePhoto(id: number): void {
  const p = getPhoto(id);
  if (!p) return;
  db().prepare("DELETE FROM audit_photos WHERE id = ?").run(id);
  try { if (p.file) fs.unlinkSync(path.join(PHOTO_DIR(), path.basename(p.file))); } catch { /* файла вже нема */ }
}
export const photoPath = (p: AuditPhoto) => path.join(PHOTO_DIR(), path.basename(p.file));
