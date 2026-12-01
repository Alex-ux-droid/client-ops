import { requireUser } from "@/lib/auth";
import { usageSummary } from "@/lib/ai";
import { getSetting } from "@/lib/repo/settings";
import { listProducts } from "@/lib/repo/products";
import { EL_PLAN_USD, elevenLabs, mapKey } from "@/lib/svcElevenLabs";
import { voiceKey } from "@/lib/voice";
import DataTable, { type DTRow } from "@/components/DataTable";

export const dynamic = "force-dynamic";

// Сервіси: таблиця — рядок на платний сервіс з головним (стан, тариф, використано, лишилось, коли оновиться,
// хто найбільше їсть, гроші за місяць). Назва → детальний розбір.
const n = (v: number) => Math.round(v).toLocaleString("uk-UA");
const d8 = (ms: number) => new Date(ms).toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit" });
const PRODUCT: Record<string, string> = { STT: "розпізнавання мови", TTS: "озвучка", Flows: "Flows", "Sound Effects": "звукові ефекти" };

export default async function ServicesPage() {
  await requireUser();
  const el = voiceKey() ? await elevenLabs() : null;
  const s = el?.sub ?? null;
  const pct = s && s.limit ? Math.min(100, Math.round((s.used / s.limit) * 100)) : null;
  const rows = el?.breakdown?.rows ?? [], total = rows.reduce((a, r) => a + r.value, 0), top = rows[0];
  const products = listProducts();
  const whoOf = (label: string) => {
    if (!/api_keys/.test(el?.breakdown?.type ?? "")) return PRODUCT[label] ?? label;
    const t = getSetting(mapKey(label)) ?? "";
    return t === "self" ? "Client Ops" : products.find((p) => String(p.id) === t)?.name ?? `ключ «${label}»`;
  };
  const price = s ? EL_PLAN_USD[s.tier.toLowerCase()] : undefined;
  const ai = usageSummary(), topAi = ai.byFeature[0];

  const data: DTRow[] = [
    {
      key: "el", cells: {
        svc: { v: "ElevenLabs", href: "/services/elevenlabs", sub: "голос, розпізнавання, розшифровка дзвінків" },
        st: pct == null ? { v: el?.error ? "нема доступу" : "не підключено", tag: "warn" } : { v: pct >= 100 ? "закінчились" : pct >= 80 ? "закінчуються" : "ок", tag: pct >= 100 ? "bad" : pct >= 80 ? "warn" : "ok" },
        plan: s ? `${s.tier}${price != null ? ` · $${price}/міс` : ""}` : "—",
        used: s ? { v: pct ?? 0, t: `${pct}% · ${n(s.used)}`, sub: `з ${n(s.limit)}` } : null,
        left: s ? { v: s.limit - s.used, t: n(Math.max(0, s.limit - s.used)), tone: s.limit - s.used <= 0 ? "bad" : undefined } : null,
        reset: s?.resetAt ? { v: s.resetAt, t: d8(s.resetAt) } : null,
        top: top && total ? `${whoOf(top.label)} — ${Math.round((top.value / total) * 100)}%` : "—",
        money: price != null ? { v: price, t: `$${price} (тариф)` } : null,
      },
    },
    {
      key: "claude", cells: {
        svc: { v: "Claude", href: "/settings?tab=usage", sub: "Джері та ШІ в Client Ops" },
        st: { v: "ок", tag: "ok" }, plan: "API · за фактом", used: { v: ai.calls, t: `${n(ai.calls)} викликів` }, left: "без ліміту", reset: "1-го числа",
        top: topAi ? `${topAi.feature} — $${topAi.cost.toFixed(2)}` : "—",
        money: { v: ai.month, t: `$${ai.month.toFixed(2)}` },
      },
    },
    { key: "openai", cells: { svc: { v: "OpenAI", sub: "розбір дзвінків в Oselya" }, st: { v: "скоро", tag: "" }, plan: "—", used: null, left: null, reset: null, top: "—", money: null } },
    { key: "tel", cells: { svc: { v: "Телефонія", sub: "Zadarma, Binotel" }, st: { v: "скоро", tag: "" }, plan: "—", used: null, left: null, reset: null, top: "—", money: null } },
  ];

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <header>
        <h1>Сервіси</h1>
        <p className="mono">Платні сервіси твоїх проєктів. Натисни на назву — розбір: хто скільки зʼїв, на що, що врізати.</p>
      </header>
      <DataTable id="services" maxHeight="none" rows={data} cols={[
        { id: "svc", label: "Сервіс", w: 190, pin: true },
        { id: "st", label: "Стан", w: 115 },
        { id: "plan", label: "Тариф", w: 150 },
        { id: "used", label: "Використано", w: 160 },
        { id: "left", label: "Лишилось", num: true, w: 118 },
        { id: "reset", label: "Оновиться", w: 118 },
        { id: "top", label: "Найбільше їсть", w: 160 },
        { id: "money", label: "За місяць", num: true, w: 118 },
      ]} />
    </div>
  );
}
