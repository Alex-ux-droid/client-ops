"use client";
// Аудит клієнта: картка бізнесу, напрямки (Є / Додати / Покращити / Замінити + питання-підказки), побажання, пропозиції, фото, підсумок Джері.
// Все зберігається само (PUT /api/audit/[id] через 0,8 с після зміни). Той самий API — для iPhone-додатку.
import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import VoiceTextarea from "@/components/VoiceTextarea";
import { APP_SUGGEST, AREAS, BUCKETS, PROFILE_FIELDS, emptyArea, type AuditArea, type AuditData, type AuditSummary, type Bucket } from "@/lib/audit";

type Photo = { id: number; caption: string; area: string; url: string };
type Save = "idle" | "saving" | "saved" | "error";

export default function AuditClient({ clientId, initial, photos: initPhotos, summary: initSummary, updatedAt }: {
  clientId: number; initial: AuditData; photos: Photo[]; summary: AuditSummary | null; updatedAt: string | null;
}) {
  const [d, setD] = useState<AuditData>(initial);
  const [save, setSave] = useState<Save>("idle");
  const [photos, setPhotos] = useState<Photo[]>(initPhotos);
  const [summary, setSummary] = useState<AuditSummary | null>(initSummary);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const dirty = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | null>(null), latest = useRef(d);
  latest.current = d;

  const flush = useCallback(async (keepalive = false) => {
    if (!dirty.current) return;
    dirty.current = false;
    setSave("saving");
    try {
      const r = await fetch(`/api/audit/${clientId}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: latest.current }), keepalive });
      setSave(r.ok ? "saved" : "error");
      if (!r.ok) dirty.current = true;
    } catch { setSave("error"); dirty.current = true; }
  }, [clientId]);

  const upd = (fn: (x: AuditData) => AuditData) => {
    setD((x) => fn(structuredClone(x)));
    dirty.current = true;
    setSave("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 800);
  };
  useEffect(() => {
    const out = () => { if (document.visibilityState === "hidden") void flush(true); };
    document.addEventListener("visibilitychange", out);
    window.addEventListener("pagehide", out);
    return () => { document.removeEventListener("visibilitychange", out); window.removeEventListener("pagehide", out); };
  }, [flush]);

  const area = (k: string): AuditArea => d.areas[k] ?? emptyArea();
  const setArea = (k: string, fn: (a: AuditArea) => void) => upd((x) => { const a = x.areas[k] ?? emptyArea(); fn(a); x.areas[k] = a; return x; });

  async function upload(files: FileList | null, areaKey = "") {
    if (!files?.length) return;
    setBusy("photo"); setErr("");
    const fd = new FormData();
    for (const f of Array.from(files)) fd.append("file", f);
    fd.append("area", areaKey);
    const r = await fetch(`/api/audit/${clientId}/photos`, { method: "POST", body: fd }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { photos?: Photo[]; error?: string } | null;
    if (j?.photos?.length) setPhotos((p) => [...p, ...j.photos!]);
    if (!r?.ok) setErr(j?.error ?? "Фото не завантажилось — перевір інтернет");
    setBusy("");
  }
  async function photoPatch(id: number, patch: Partial<Photo>) {
    setPhotos((p) => p.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    await fetch(`/api/audit/photo/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) }).catch(() => null);
  }
  async function photoDel(id: number) {
    if (!confirm("Видалити фото?")) return;
    setPhotos((p) => p.filter((x) => x.id !== id));
    await fetch(`/api/audit/photo/${id}`, { method: "DELETE" }).catch(() => null);
  }
  async function makeSummary() {
    await flush();
    setBusy("summary"); setErr("");
    const r = await fetch(`/api/audit/${clientId}/summary`, { method: "POST" }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { summary?: AuditSummary; error?: string } | null;
    if (j?.summary) setSummary(j.summary); else setErr(j?.error ?? "Не вийшло — спробуй ще раз");
    setBusy("");
  }
  async function makeTasks() {
    if (!summary?.tasks.length) return;
    setBusy("tasks");
    const r = await fetch(`/api/audit/${clientId}/summary?make=tasks`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tasks: summary.tasks }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { created?: number } | null;
    setBusy("");
    setErr(j?.created ? "" : "Задачі не створились");
    if (j?.created) alert(`Створено задач: ${j.created} (вкладка «Задачі»)`);
  }

  const filled = PROFILE_FIELDS.filter((f) => d.profile[f.k]).length;

  return (
    <div className="au">
      <div className="au-bar">
        <span className={`au-save ${save}`}>{save === "saving" ? "Зберігаю…" : save === "error" ? "Не збереглось — повторю" : save === "saved" ? "Збережено" : updatedAt ? `Збережено ${updatedAt.slice(0, 16).replace("T", " ")}` : "Почни заповнювати — все збережеться само"}</span>
        <div className="au-bar-btns">
          <PhotoButtons onFiles={(f) => upload(f)} busy={busy === "photo"} />
          <button type="button" className="small" onClick={makeSummary} disabled={!!busy}>{busy === "summary" ? "Джері думає…" : "Підсумок від Джері"}</button>
        </div>
      </div>
      {err && <div className="callout au-err">{err}</div>}

      <details className="card au-sec" open>
        <summary><Icon name="file" size={18} /><b>Картка бізнесу</b><span className="au-cnt">{filled}/{PROFILE_FIELDS.length}</span></summary>
        <div className="form-grid au-prof">
          {PROFILE_FIELDS.map((f) => (
            <div className="field" key={f.k}>
              <label>{f.label}</label>
              <input value={d.profile[f.k] ?? ""} placeholder={f.ph} onChange={(e) => upd((x) => { x.profile[f.k] = e.target.value; return x; })} />
            </div>
          ))}
        </div>
        <label>Якими програмами користуються</label>
        <Apps apps={d.apps} onChange={(apps) => upd((x) => { x.apps = apps; return x; })} />
      </details>

      <h2 className="au-h">Напрямки</h2>
      <div className="au-areas">
        {AREAS.map((a) => {
          const x = area(a.k);
          const n = BUCKETS.reduce((s, b) => s + x[b.k].length, 0) + Object.keys(x.qa).length;
          const ph = photos.filter((p) => p.area === a.k);
          return (
            <details key={a.k} className="card au-sec au-area">
              <summary>
                <Icon name={a.ico} size={18} /><b>{a.label}</b>
                <span className="au-sum">{BUCKETS.filter((b) => x[b.k].length).map((b) => <span key={b.k} className={`tag au-b-${b.k}`}>{b.label} {x[b.k].length}</span>)}</span>
                {n === 0 && <span className="au-cnt">порожньо</span>}
              </summary>
              <Items area={x} onChange={(fn) => setArea(a.k, fn)} />
              <div className="au-qs">
                <div className="au-qs-h">Питання-підказки</div>
                {a.q.map((q) => (
                  <div className="au-q" key={q}>
                    <div className="au-q-t">{q}</div>
                    <input value={x.qa[q] ?? ""} placeholder="відповідь" onChange={(e) => setArea(a.k, (y) => { if (e.target.value) y.qa[q] = e.target.value; else delete y.qa[q]; })} />
                  </div>
                ))}
              </div>
              <label>Нотатки</label>
              <VoiceTextarea value={x.note} rows={3} placeholder="Все, що не влізло вище. Можна надиктувати" onChange={(e) => setArea(a.k, (y) => { y.note = e.target.value; })} />
              <div className="au-area-ph">
                {ph.map((p) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer"><img src={`${p.url}?w=240`} alt={p.caption} loading="lazy" /></a>)}
                <PhotoButtons onFiles={(f) => upload(f, a.k)} busy={busy === "photo"} compact />
              </div>
            </details>
          );
        })}
      </div>

      <h2 className="au-h">Побажання клієнта</h2>
      <div className="card au-wishes">
        {([["site", "По сайту", "як має виглядати, що вміти, приклади"], ["system", "По системі (CRM, облік, автоматизація)", "що хочуть бачити, хто працюватиме"], ["other", "Інше", "реклама, бренд, терміни, страхи"]] as const).map(([k, l, ph]) => (
          <div className="field" key={k}>
            <label>{l}</label>
            <VoiceTextarea value={d.wishes[k]} rows={4} placeholder={ph} onChange={(e) => upd((x) => { x.wishes[k] = e.target.value; return x; })} />
          </div>
        ))}
      </div>

      <h2 className="au-h">Мої пропозиції</h2>
      <Proposals items={d.proposals} onChange={(p) => upd((x) => { x.proposals = p; return x; })} />

      <h2 className="au-h">Фото <span className="au-cnt">{photos.length}</span></h2>
      <div className="card">
        {photos.length === 0 && <p className="au-muted">Шоурум, склад, вивіска, як зараз виглядає облік — все, що допоможе потім.</p>}
        <div className="au-photos">
          {photos.map((p) => (
            <div className="au-photo" key={p.id}>
              <a href={p.url} target="_blank" rel="noreferrer"><img src={`${p.url}?w=400`} alt={p.caption} loading="lazy" /></a>
              <input defaultValue={p.caption} placeholder="підпис" onBlur={(e) => e.target.value !== p.caption && void photoPatch(p.id, { caption: e.target.value })} />
              <div className="inline">
                <select value={p.area} onChange={(e) => void photoPatch(p.id, { area: e.target.value })}>
                  <option value="">без напрямку</option>
                  {AREAS.map((a) => <option key={a.k} value={a.k}>{a.label}</option>)}
                </select>
                <button type="button" className="ghost small" onClick={() => void photoDel(p.id)} aria-label="Видалити фото"><Icon name="close" size={16} /></button>
              </div>
            </div>
          ))}
        </div>
        <div className="au-ph-add"><PhotoButtons onFiles={(f) => upload(f)} busy={busy === "photo"} /></div>
      </div>

      <h2 className="au-h">Підсумок від Джері</h2>
      <div className="card au-summary">
        {!summary && <p className="au-muted">Після зустрічі натисни — Джері збере висновок, слабкі місця, швидкі кроки, чернетку пропозиції і задачі (≈2–5 центів).</p>}
        {summary && (
          <>
            <p className="au-sum-text">{summary.summary}</p>
            {([["weak", "Слабкі місця"], ["quick", "Швидкі кроки (1–2 тижні)"], ["proposal", "Чернетка пропозиції"], ["tasks", "Задачі"]] as const).map(([k, l]) => summary[k].length > 0 && (
              <div key={k} className="au-sum-block"><b>{l}</b><ul>{summary[k].map((t, i) => <li key={i}>{t}</li>)}</ul></div>
            ))}
            <div className="au-muted">Зроблено {summary.at.slice(0, 16).replace("T", " ")}</div>
          </>
        )}
        <div className="inline au-sum-btns">
          <button type="button" onClick={makeSummary} disabled={!!busy}>{busy === "summary" ? "Джері думає… (до хвилини)" : summary ? "Оновити підсумок" : "Зробити підсумок"}</button>
          {summary?.tasks.length ? <button type="button" className="ghost" onClick={makeTasks} disabled={!!busy}>{busy === "tasks" ? "Створюю…" : `Створити задачі (${summary.tasks.length})`}</button> : null}
        </div>
      </div>
    </div>
  );
}

// Дві кнопки: камера (на телефоні одразу відкриває камеру) і галерея/файли
function PhotoButtons({ onFiles, busy, compact }: { onFiles: (f: FileList | null) => void; busy: boolean; compact?: boolean }) {
  const cam = useRef<HTMLInputElement>(null), gal = useRef<HTMLInputElement>(null);
  return (
    <span className="au-phbtns">
      <button type="button" className={compact ? "ghost small" : "small"} onClick={() => cam.current?.click()} disabled={busy} title="Зняти камерою">
        <Icon name="camera" size={16} />{compact ? null : busy ? "Завантажую…" : "Зняти"}
      </button>
      <button type="button" className="ghost small" onClick={() => gal.current?.click()} disabled={busy} title="З галереї або файлів">
        <Icon name="paperclip" size={16} />{compact ? null : "З галереї"}
      </button>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
      <input ref={gal} type="file" accept="image/*" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
    </span>
  );
}

// Пункти напрямку: обираєш кошик (Є / Додати / Покращити / Замінити), пишеш рядок, Enter
function Items({ area, onChange }: { area: AuditArea; onChange: (fn: (a: AuditArea) => void) => void }) {
  const [b, setB] = useState<Bucket>("have");
  const [t, setT] = useState("");
  const add = () => { const v = t.trim(); if (!v) return; onChange((a) => { a[b].push(v); }); setT(""); };
  return (
    <div className="au-items">
      {BUCKETS.map((bk) => area[bk.k].length > 0 && (
        <div key={bk.k} className="au-bucket">
          <span className={`tag au-b-${bk.k}`}>{bk.label}</span>
          <ul>
            {area[bk.k].map((it, i) => (
              <li key={i}>
                <span>{it}</span>
                <button type="button" className="ghost small" aria-label="Прибрати" onClick={() => onChange((a) => { a[bk.k].splice(i, 1); })}><Icon name="close" size={14} /></button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="au-add">
        <div className="au-pick" role="radiogroup">
          {BUCKETS.map((bk) => <button key={bk.k} type="button" className={`au-b-${bk.k} ${b === bk.k ? "on" : ""}`} onClick={() => setB(bk.k)} title={bk.hint}>{bk.label}</button>)}
        </div>
        <div className="inline">
          <input value={t} placeholder={`${BUCKETS.find((x) => x.k === b)!.label}: ${BUCKETS.find((x) => x.k === b)!.hint}`} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} enterKeyHint="done" />
          <button type="button" onClick={add} aria-label="Додати"><Icon name="plus" size={18} /></button>
        </div>
      </div>
    </div>
  );
}

function Apps({ apps, onChange }: { apps: string[]; onChange: (a: string[]) => void }) {
  const [t, setT] = useState("");
  const toggle = (a: string) => onChange(apps.includes(a) ? apps.filter((x) => x !== a) : [...apps, a]);
  const add = () => { const v = t.trim(); if (v && !apps.includes(v)) onChange([...apps, v]); setT(""); };
  const extra = apps.filter((a) => !APP_SUGGEST.includes(a));
  return (
    <div className="au-apps">
      <div className="au-chips">
        {[...APP_SUGGEST, ...extra].map((a) => <button key={a} type="button" className={apps.includes(a) ? "on" : ""} onClick={() => toggle(a)}>{a}</button>)}
      </div>
      <div className="inline">
        <input value={t} placeholder="своя програма" onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <button type="button" className="ghost" onClick={add} aria-label="Додати програму"><Icon name="plus" size={18} /></button>
      </div>
    </div>
  );
}

function Proposals({ items, onChange }: { items: AuditData["proposals"]; onChange: (p: AuditData["proposals"]) => void }) {
  const [t, setT] = useState(""), [price, setPrice] = useState("");
  const add = () => { const v = t.trim(); if (!v) return; onChange([...items, { text: v, price: price.trim(), area: "" }]); setT(""); setPrice(""); };
  return (
    <div className="card au-props">
      {items.length > 0 && (
        <ol>
          {items.map((p, i) => (
            <li key={i}>
              <input value={p.text} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
              <input className="au-price" value={p.price} placeholder="ціна" onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
              <button type="button" className="ghost small" aria-label="Прибрати" onClick={() => onChange(items.filter((_, j) => j !== i))}><Icon name="close" size={14} /></button>
            </li>
          ))}
        </ol>
      )}
      <div className="au-prop-add">
        <input value={t} placeholder="Що пропоную: сайт-каталог, CRM, реклама…" onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <input className="au-price" value={price} placeholder="ціна" onChange={(e) => setPrice(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <button type="button" onClick={add} aria-label="Додати пропозицію"><Icon name="plus" size={18} /></button>
      </div>
    </div>
  );
}
