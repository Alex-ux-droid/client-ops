// Логотип проєкту/клієнта сам (рішення Саші 15.12: «лого має бути в системі; нема — знайди сам, і так для кожного нового»).
// Порядок: вже є (logos) → брендбук (brand_assets logo) → лого стартапу клієнта → сторінка Facebook клієнта (Meta)
// → сайт клієнта з тексту картки (apple-touch-icon / og:image / icon). Знайшли — файл у `files`, запис у `logos`.
import { db } from "./db";
import { logError } from "./log";
import { metaToken } from "./meta";
import { getClientRow, listClients } from "./repo/clients";
import { logoPng } from "./logoImage";
import { getFile, readFile, saveFile } from "./repo/files";
import { getLogo, setLogo } from "./repo/logos";
import { getSetting, setSetting } from "./repo/settings";

const UA = "Mozilla/5.0 (compatible; ClientOpsLogo/1.0)";
const SKIP_HOST = /(facebook|fb\.com|instagram|t\.me|telegram|google|goo\.gl|youtube|tiktok|wa\.me|viber|linkedin|bitwarden|notion|figma|github)\./i;

async function fetchImage(url: string): Promise<{ data: Buffer; mime: string } | null> {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(10_000) });
    const mime = (r.headers.get("content-type") ?? "").split(";")[0];
    if (!r.ok || !/^image\//.test(mime)) return null;
    const data = Buffer.from(await r.arrayBuffer());
    return data.length > 200 && data.length < 5 * 1024 * 1024 ? { data, mime } : null;
  } catch { return null; }
}

// Сайт: <link rel="apple-touch-icon">, og:image, icon — беремо найбільший сенсовний, інакше /apple-touch-icon.png
async function fromSite(site: string) {
  try {
    const r = await fetch(site, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null;
    const html = (await r.text()).slice(0, 300_000), base = r.url;
    const links = [...html.matchAll(/<link[^>]+>/gi)].map((m) => m[0]);
    const href = (tag: string) => /href=["']([^"']+)["']/i.exec(tag)?.[1];
    const cands = [
      ...links.filter((l) => /rel=["'][^"']*apple-touch-icon/i.test(l)).map(href),
      /<meta[^>]+property=["']og:logo["'][^>]+content=["']([^"']+)/i.exec(html)?.[1],
      ...links.filter((l) => /rel=["'][^"']*icon/i.test(l) && /(192|180|256|512|svg)/i.test(l)).map(href),
      "/apple-touch-icon.png",
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i.exec(html)?.[1],
    ].filter((x): x is string => !!x);
    for (const c of cands) { const img = await fetchImage(new URL(c, base).toString()); if (img) return img; }
  } catch { /* сайт недоступний */ }
  return null;
}

function siteOf(clientId: number): string | null {
  const c = getClientRow(clientId);
  if (!c) return null;
  const text = [c.contacts, c.notes, c.needs, c.offer, c.my_vision, c.client_vision].join("\n");
  for (const m of text.matchAll(/https?:\/\/[^\s"'<>)]+|(?<![@\w.-])(?:[a-z0-9-]+\.)+(?:com\.ua|ua|com|net|org|shop|store|site|online|pro|biz|info|io|app)\b/gi)) {
    const u = m[0].startsWith("http") ? m[0] : `https://${m[0]}`;
    try { const h = new URL(u).hostname; if (!SKIP_HOST.test(h + ".")) return `https://${h}`; } catch { /* не адреса */ }
  }
  return null;
}

export async function ensureLogo(clientId: number): Promise<boolean> {
  if (getLogo("client", clientId)) return true;
  const one = <T,>(sql: string, ...a: unknown[]) => db().prepare(sql).get(...a) as T | undefined;
  // 1) брендбук
  const brand = one<{ file_id: number }>("SELECT file_id FROM brand_assets WHERE client_id = ? AND kind = 'logo' AND file_id IS NOT NULL ORDER BY id DESC LIMIT 1", clientId);
  if (brand) {
    const f = getFile(brand.file_id), raw = f && /svg/i.test(f.mime) ? readFile(f) : null;
    const png = raw ? await logoPng({ data: raw, mime: f!.mime }) : null;
    setLogo("client", clientId, png && png.mime === "image/png" ? saveFile({ name: "logo-brand.png", mime: png.mime, data: png.data, client_id: clientId, source: "logo" }).id : brand.file_id);
    return true;
  }
  // 2) лого стартапу/продукту цього клієнта
  const linked = one<{ file_id: number }>(`SELECT l.file_id FROM logos l WHERE (l.kind = 'startup' AND l.ref_id IN (SELECT id FROM startups WHERE client_id = ?))
    OR (l.kind = 'product' AND l.ref_id IN (SELECT product_id FROM product_clients WHERE client_id = ?)) LIMIT 1`, clientId, clientId);
  if (linked) { setLogo("client", clientId, linked.file_id); return true; }
  const save = async (raw: { data: Buffer; mime: string }, src: string) => {
    const img = await logoPng(raw);
    const ext = img.mime.includes("svg") ? "svg" : img.mime.includes("png") ? "png" : img.mime.includes("webp") ? "webp" : "jpg";
    const f = saveFile({ name: `logo-${src}.${ext}`, mime: img.mime, data: img.data, client_id: clientId, source: "logo" });
    setLogo("client", clientId, f.id);
    return true;
  };
  // 3) сторінка Facebook клієнта
  const page = one<{ page_id: string }>("SELECT page_id FROM meta_pages WHERE client_id = ? LIMIT 1", clientId);
  if (page) {
    const tok = metaToken();
    const img = await fetchImage(`https://graph.facebook.com/${page.page_id}/picture?type=large${tok ? `&access_token=${encodeURIComponent(tok)}` : ""}`);
    if (img) return save(img, "facebook");
  }
  // 4) сайт з картки
  const site = siteOf(clientId);
  if (site) { const img = await fromSite(site); if (img) return save(img, "site"); }
  return false;
}

// Раз на день: усім без лого (і новим теж) пробуємо знайти. Кожного — не частіше раз на добу.
export async function autoLogoTick() {
  if (getSetting("auto.logos") === "off") return;
  const day = new Date().toISOString().slice(0, 10);
  for (const c of listClients().filter((x) => x.status !== "archived" && !x.deleted_at)) {
    if (getLogo("client", c.id) || getSetting(`logo.try.${c.id}`) === day) continue;
    setSetting(`logo.try.${c.id}`, day);
    await ensureLogo(c.id).catch((e) => logError("auto-logo", e));
  }
}
