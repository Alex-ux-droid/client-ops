import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getSetting } from "@/lib/repo/settings";
import { listProducts } from "@/lib/repo/products";
import { EL_PLAN_USD, elevenLabs, elevenTips, mapKey, periodStart, serviceUsage } from "@/lib/svcElevenLabs";
import { voiceConfig, voiceKey } from "@/lib/voice";
import SubmitButton from "@/components/SubmitButton";
import Pop from "@/components/Pop";
import { svcMapAction, svcRefreshAction } from "@/app/actions";

export const dynamic = "force-dynamic";

// Сервіси (аудит витрат 1.12): по кожному платному сервісу — тариф і ресурси → хто скільки їсть → на що саме → що врізати.
// Перший — ElevenLabs. Далі за тим самим шаблоном Claude, OpenAI, телефонія.
const n = (v: number) => Math.round(v).toLocaleString("uk-UA");
const d8 = (ms: number) => new Date(ms).toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit" });
const UNIT: Record<string, string> = { sec: "хв аудіо", chars: "символів", req: "разів", tokens: "токенів" };
const units = (u: number, unit: string) => unit === "sec" ? `${n(u / 60)} ${UNIT.sec}` : `${n(u)} ${UNIT[unit] ?? unit}`;

export default async function ElevenLabsPage() {
  await requireUser();
  const hasKey = !!voiceKey();
  const d = hasKey ? await elevenLabs() : null;
  const s = d?.sub ?? null;
  const since = new Date(s ? periodStart(s.resetAt) : Date.now() - 30 * 864e5).toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
  const ours = serviceUsage("elevenlabs", since);
  const tips = d ? elevenTips(d, ours) : [];
  const price = s ? EL_PLAN_USD[s.tier.toLowerCase()] : undefined;
  const pct = s && s.limit ? Math.min(100, Math.round((s.used / s.limit) * 100)) : 0;
  const start = s ? periodStart(s.resetAt) : 0;
  const perDay = s ? s.used / Math.max(1, (Date.now() - start) / 864e5) : 0;
  const per1k = price && s?.limit ? (price / s.limit) * 1000 : null;
  const products = listProducts().filter((p) => p.kind !== "kit");
  const target = (label: string) => getSetting(mapKey(label)) ?? "";
  const nameOf = (t: string) => (t === "self" ? "Client Ops" : products.find((p) => String(p.id) === t)?.name ?? "");
  const bTotal = d?.breakdown?.rows.reduce((a, r) => a + r.value, 0) ?? 0;
  // Детально: по проєкту → функції
  const groups = new Map<string, typeof ours>();
  for (const r of ours) { const k = r.product_name ?? "Client Ops"; groups.set(k, [...(groups.get(k) ?? []), r]); }
  const dMax = Math.max(1, ...(d?.daily ?? []).map((x) => x.value));

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <Link href="/services" className="mono">← Сервіси</Link>

      <section className="card stack sv-card" style={{ gap: "1rem" }}>
        <div className="inline" style={{ flexWrap: "wrap", gap: "0.5rem" }}>
          <h2 className="grow" style={{ margin: 0 }}>ElevenLabs</h2>
          {s && <span className="tag">{s.tier || "тариф ?"}{price != null ? ` · $${price}/міс` : ""}</span>}
          {s && <span className={`tag ${pct >= 100 ? "bad" : pct >= 80 ? "warn" : "ok"}`}>{pct >= 100 ? "кредити закінчились" : `${pct}% використано`}</span>}
          {hasKey && <form action={svcRefreshAction}><SubmitButton className="ghost small" pendingText="Оновлюю…">Оновити</SubmitButton></form>}
          {d?.breakdown && /api_keys/.test(d.breakdown.type) && (
            <Pop className="pop-trigger pop-inline" title="Налаштування ElevenLabs" closeOnSubmit trigger={<span className="btn ghost small">⚙ Налаштування</span>}>
              <form action={svcMapAction} className="stack" style={{ gap: "0.625rem" }}>
                <span className="mono">Чий кожен ключ ElevenLabs — щоб у розбивці були назви проєктів. Робиться один раз; новий ключ зʼявиться тут сам.</span>
                {d.breakdown.rows.map((r) => (
                  <label key={r.label} className="sv-mapline">
                    <span>{r.label}</span>
                    <input type="hidden" name="label" value={r.label} />
                    <select name="target" defaultValue={target(r.label)}>
                      <option value="">— не вибрано —</option><option value="self">Client Ops</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </label>
                ))}
                <div><SubmitButton className="small">Зберегти</SubmitButton></div>
              </form>
            </Pop>
          )}
        </div>
        <p className="mono">Що живить: голос Джері і диктування в Client Ops{products.some((p) => /oselya|crm/i.test(p.name)) ? "; розшифровка дзвінків у CRM (Oselya, ProVector)" : ""}.</p>

        {!hasKey ? <p>Ключ ElevenLabs не підключено — Налаштування → Конектори.</p> : d?.error ? <p className="bad">Не вдалось отримати дані: {d.error}</p> : null}

        {s && (
          <div className="sv-block">
            <b>Ресурси</b>
            <div className="sv-bar"><i className={pct >= 100 ? "bad" : pct >= 80 ? "warn" : ""} style={{ width: `${pct}%` }} /></div>
            <div className="sv-nums">
              <span><small>використано</small><b>{n(s.used)}</b></span>
              <span><small>ліміт на місяць</small><b>{n(s.limit)}</b></span>
              <span><small>лишилось</small><b className={s.limit - s.used <= 0 ? "bad" : ""}>{n(Math.max(0, s.limit - s.used))}</b></span>
              <span><small>оновиться</small><b>{s.resetAt ? d8(s.resetAt) : "—"}</b></span>
              <span><small>в середньому на день</small><b>{n(perDay)}</b></span>
              <span><small>1000 кредитів ≈</small><b>{per1k != null ? `$${per1k.toFixed(2)}` : "—"}</b></span>
            </div>
          </div>
        )}

        {s && (
          <div className="sv-block">
            <b>Хто скільки зʼїв · з {d8(start)}</b>
            {d?.breakdown?.rows.length ? (
              <>
                <span className="mono">Розбивка ElevenLabs: {/api_keys/.test(d.breakdown.type) ? "по ключах" : d.breakdown.type === "product_type" || d.breakdown.type === "product" ? "по продуктах" : d.breakdown.type}.</span>
                {d.breakdown.rows.map((r) => (
                  <div key={r.label} className="sv-row">
                    <span className="sv-lbl"><b>{nameOf(target(r.label)) || r.label}</b>{nameOf(target(r.label)) ? <small> · ключ «{r.label}»</small> : /api_keys/.test(d.breakdown?.type ?? "") ? <small> · не привʼязаний (⚙ Налаштування)</small> : null}</span>
                    <span className="sv-share"><i style={{ width: `${bTotal ? (r.value / bTotal) * 100 : 0}%` }} /></span>
                    <span className="sv-val">{n(r.value)} · {bTotal ? Math.round((r.value / bTotal) * 100) : 0}%{per1k != null ? ` · ≈$${((r.value / 1000) * per1k).toFixed(2)}` : ""}</span>
                  </div>
                ))}
              </>
            ) : <p className="mono">ElevenLabs не віддав розбивку (або всі проєкти на одному ключі). Окремий ключ на кожен проєкт — і тут буде видно, хто скільки.</p>}
          </div>
        )}

        <div className="sv-block">
          <b>На що саме · з {d8(start || Date.now() - 30 * 864e5)}</b>
          {groups.size ? [...groups].map(([g, rows]) => (
            <div key={g} className="stack" style={{ gap: "0.25rem" }}>
              <span className="mono"><b>{g}</b>{rows.some((r) => r.credits) ? ` · ≈${n(rows.reduce((a, r) => a + (r.credits ?? 0), 0))} кредитів` : ""}</span>
              {rows.map((r) => (
                <div key={r.feature + r.unit} className="sv-row sm">
                  <span className="sv-lbl">{r.feature}</span>
                  <span className="sv-val">{units(r.units, r.unit)}{r.credits ? ` · ≈${n(r.credits)} кредитів` : ""}{r.cost_usd ? ` · $${r.cost_usd.toFixed(2)}` : ""}</span>
                </div>
              ))}
            </div>
          )) : <p className="mono">Облік по функціях почався з цього оновлення — цифри зʼявляться з першими діями. Проєкти додадуть свої, коли почнуть слати звіт (інструкція підключення, розділ 4г).</p>}
          {voiceConfig().model && <span className="mono">Модель голосу Джері: {voiceConfig().model}</span>}
        </div>

        {tips.length > 0 && (
          <div className="sv-block sv-tips">
            <b>Що врізати</b>
            {tips.map((t, i) => (
              <div key={i} className="sv-tip">
                <b>{t.title}</b>
                <span>{t.why}</span>
                {t.save && <span className="ok">Економія: {t.save}</span>}
              </div>
            ))}
          </div>
        )}

        {d && d.daily.length > 0 && (
          <div className="sv-block">
            <b>По днях · 30 днів</b>
            <div className="sv-days">{d.daily.map((x) => <i key={x.day} title={`${x.day}: ${n(x.value)}`} style={{ height: `${(x.value / dMax) * 100}%` }} />)}</div>
          </div>
        )}

        {d && (
          <details className="tm-details"><summary className="mono">Технічне (відповіді ElevenLabs)</summary>
            <div className="stack" style={{ gap: "0.25rem", marginTop: "0.5rem" }}>
              <span className="mono">оновлено {new Date(d.at).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv" })}</span>
              {Object.entries(d.raw).map(([k, v]) => <div key={k} className="mono" style={{ overflowWrap: "anywhere" }}><b>{k}</b>: {v}</div>)}
            </div>
          </details>
        )}
      </section>
      <p className="mono">Попередження на 80% і 100% — у Telegram (Налаштування → <Link href="/settings?tab=caps">Можливості</Link> → «Сервіси: попередження про кредити»).</p>
    </div>
  );
}
