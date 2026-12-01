import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { usageSummary } from "@/lib/ai";
import { EL_PLAN_USD, elevenLabs } from "@/lib/svcElevenLabs";
import { voiceKey } from "@/lib/voice";

export const dynamic = "force-dynamic";

// Сервіси: плитка на кожен платний сервіс (скільки зʼїдено, хто головний споживач) → клік = детальний розбір
const n = (v: number) => Math.round(v).toLocaleString("uk-UA");
const d8 = (ms: number) => new Date(ms).toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit" });
const PRODUCT: Record<string, string> = { STT: "розпізнавання мови", TTS: "озвучка", Flows: "Flows", "Sound Effects": "звукові ефекти" };

export default async function ServicesPage() {
  await requireUser();
  const el = voiceKey() ? await elevenLabs() : null;
  const s = el?.sub ?? null;
  const pct = s && s.limit ? Math.min(100, Math.round((s.used / s.limit) * 100)) : null;
  const rows = el?.breakdown?.rows ?? [], total = rows.reduce((a, r) => a + r.value, 0), top = rows[0];
  const ai = usageSummary(), topAi = ai.byFeature[0];
  const price = s ? EL_PLAN_USD[s.tier.toLowerCase()] : undefined;

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <header>
        <h1>Сервіси</h1>
        <p className="mono">Платні сервіси твоїх проєктів: скільки зʼїдено і хто їсть. Натисни — детальний розбір і що врізати.</p>
      </header>
      <div className="sv-grid">
        <Link href="/services/elevenlabs" className="sv-tile">
          <div className="sv-tile-h"><b>ElevenLabs</b>{s && <span className="tag">{s.tier}{price != null ? ` · $${price}/міс` : ""}</span>}</div>
          {pct != null ? <>
            <div className="sv-bar"><i className={pct >= 100 ? "bad" : pct >= 80 ? "warn" : ""} style={{ width: `${pct}%` }} /></div>
            <span className={pct >= 100 ? "bad" : ""}>{pct >= 100 ? "Кредити закінчились" : `${pct}% використано`}{s?.resetAt ? ` · оновиться ${d8(s.resetAt)}` : ""}</span>
            {top && total > 0 && <span className="mono">Найбільше: {PRODUCT[top.label] ?? top.label} — {Math.round((top.value / total) * 100)}%</span>}
          </> : <span className="mono">{el?.error ? "Нема доступу до даних — відкрий, там написано що зробити" : "Ключ не підключено"}</span>}
        </Link>
        <Link href="/settings?tab=usage" className="sv-tile">
          <div className="sv-tile-h"><b>Claude (Client Ops)</b><span className="tag">API</span></div>
          <b className="sv-big">${ai.month.toFixed(2)}<small> цей місяць</small></b>
          <span className="mono">{n(ai.calls)} викликів{topAi ? ` · найбільше: ${topAi.feature} ($${topAi.cost.toFixed(2)})` : ""}</span>
        </Link>
        <div className="sv-tile off">
          <div className="sv-tile-h"><b>OpenAI</b><span className="tag">скоро</span></div>
          <span className="mono">Розбір дзвінків в Oselya. Потрібен адмін-ключ OpenAI — підключимо наступним.</span>
        </div>
        <div className="sv-tile off">
          <div className="sv-tile-h"><b>Телефонія</b><span className="tag">скоро</span></div>
          <span className="mono">Zadarma, Binotel — баланс і витрати по проєктах.</span>
        </div>
      </div>
    </div>
  );
}
