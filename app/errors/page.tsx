import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { WHO, plainError } from "@/lib/appErrorText";
import { backfillIncidents, INC_STATUS, listIncidents, recentHits, type Incident } from "@/lib/repo/incidents";
import { listProducts, productClients, type Product } from "@/lib/repo/products";
import { getSetting } from "@/lib/repo/settings";
import { pl } from "@/lib/plural";
import SubmitButton from "@/components/SubmitButton";
import AutoRefresh from "@/components/AutoRefresh";
import { explainErrorsAction, incidentStatusAction } from "../products/actions";
import { ProductPrompt } from "../products/ProductClient";

export const dynamic = "force-dynamic";

// Помилки всіх програм на одному екрані (аудит 30.11): програма — картка з кольором і звʼязком, проблеми — інциденти зі статусом
const kyiv = (utc: string) => new Date(utc.replace(" ", "T") + "Z").toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function ago(utc: string | null): string {
  if (!utc) return "ще не виходила на звʼязок";
  const m = Math.round((Date.now() - Date.parse(utc.replace(" ", "T") + "Z")) / 60000);
  return m < 60 ? `${Math.max(m, 1)} хв тому` : m < 48 * 60 ? `${Math.round(m / 60)} год тому` : `${Math.round(m / 1440)} дн. тому`;
}
const silentLong = (p: Product) => !!p.last_event_at && Date.now() - Date.parse(p.last_event_at.replace(" ", "T") + "Z") > 24 * 3600_000;
const hoursSince = (utc: string) => (Date.now() - Date.parse(utc.replace(" ", "T") + "Z")) / 3600_000;

export default async function ErrorsPage() {
  await requireUser();
  backfillIncidents();
  const all = listIncidents(7);
  const hits = recentHits(24), hits1 = recentHits(1);
  const active = all.filter((i) => i.status !== "fixed");
  const fixed = all.filter((i) => i.status === "fixed");
  const products = listProducts().filter((p) => p.last_event_at || active.some((i) => i.product_id === p.id));
  const cards = products.map((p) => {
    const inc = active.filter((i) => i.product_id === p.id).map((i) => ({ i, plain: plainError(i.summary), h24: hits.get(`${p.id}:${i.sig}`) ?? 0, live: (hits1.get(`${p.id}:${i.sig}`) ?? 0) > 0 }))
      .sort((a, b) => Number(b.plain?.who === "you") - Number(a.plain?.who === "you") || Number(b.live) - Number(a.live) || b.i.last_at.localeCompare(a.i.last_at));
    const tone = inc.some((x) => x.plain?.who === "you" || x.i.reopened || x.live) ? "bad" : inc.length ? "warn" : silentLong(p) ? "dim" : "ok";
    return { p, inc, tone, clients: productClients(p.id).map((c) => c.name).join(", ") };
  }).sort((a, b) => "bad warn dim ok".indexOf(a.tone) - "bad warn dim ok".indexOf(b.tone));
  const broken = cards.filter((c) => c.inc.length), fine = cards.filter((c) => !c.inc.length);
  const mine = broken.reduce((a, c) => a + c.inc.filter((x) => x.plain?.who === "you").length, 0);

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <AutoRefresh every={120_000} />
      <header>
        <h1>Помилки</h1>
        <p className="mono">
          {active.length ? `${pl(active.length, ["проблема", "проблеми", "проблем"])} у ${pl(broken.length, ["програмі", "програмах", "програмах"])}${mine ? ` · від тебе потрібно: ${mine}` : ""}` : "Усі програми працюють без помилок ✓"}
          {" · однакові помилки — один запис; у Telegram — лише нова або та, що повернулась"}
        </p>
      </header>

      {broken.length > 0 && (
        <div className="err-grid">
          {broken.map(({ p, inc, tone, clients }) => (
            <section key={p.id} className={`err-sys ${tone}`}>
              <div className="err-sys-h">
                <i className={`err-dot ${tone}`} />
                <Link href={`/products/${p.id}?v=connect`} className="grow"><b>{p.name}</b>{clients && <span className="mono"> · {clients}</span>}</Link>
                <span className="mono" title="Коли програма востаннє щось надсилала">звʼязок {ago(p.last_event_at)}</span>
              </div>
              {inc.map(({ i, plain, h24, live }) => <Row key={i.id} i={i} plain={plain} h24={h24} live={live} />)}
              <div className="inline" style={{ flexWrap: "wrap", gap: "0.5rem" }}>
                <ProductPrompt productId={p.id} mode="fix" primary label="Промпт для Claude" />
                {inc.some((x) => !x.plain) && (
                  <form action={explainErrorsAction}>
                    <input type="hidden" name="product_id" value={p.id} />
                    <SubmitButton className="ghost small" pendingText="Пояснюю…">Пояснити простими словами</SubmitButton>
                    {getSetting(`app.explain_err.${p.id}`) ? <span className="mono"> {getSetting(`app.explain_err.${p.id}`)}</span> : null}
                  </form>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {fine.length > 0 && (
        <div className="err-fine">
          {fine.map(({ p, tone }) => (
            <Link key={p.id} href={`/products/${p.id}?v=connect`} className="err-fine-i" title={tone === "dim" ? "Програма мовчить понад добу — стан невідомий" : "Помилок нема"}>
              <i className={`err-dot ${tone}`} /> <b>{p.name}</b> <span className="mono">{tone === "dim" ? `мовчить · ${ago(p.last_event_at)}` : `працює · ${ago(p.last_event_at)}`}</span>
            </Link>
          ))}
        </div>
      )}

      {fixed.length > 0 && (
        <details className="card">
          <summary><b>Виправлено за 7 днів · {fixed.length}</b> <span className="mono">повториться — відкриється сама</span></summary>
          <div className="stack" style={{ gap: "0.375rem", marginTop: "0.75rem" }}>
            {fixed.map((i) => {
              const quiet = i.fixed_at && hoursSince(i.fixed_at) >= 24;
              return (
                <div key={i.id} className="inc-row fixed">
                  <div className="inc-main">
                    <div className="inc-t">{plainError(i.summary)?.title ?? i.summary.slice(0, 120)}</div>
                    <div className="mono">{i.product_name} · виправлено {i.fixed_at ? kyiv(i.fixed_at) : ""} · {quiet ? "✓ добу тихо — підтверджено" : "чекаю добу тиші"}</div>
                  </div>
                  <form action={incidentStatusAction}><input type="hidden" name="id" value={i.id} /><button name="status" value="open" className="ghost small">Відкрити знову</button></form>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
}

function Row({ i, plain, h24, live }: { i: Incident; plain: ReturnType<typeof plainError>; h24: number; live: boolean }) {
  return (
    <div className={`inc-row${plain?.who === "you" ? " mine" : ""}`}>
      <div className="inc-main">
        <div className="inc-t">
          {plain?.title ?? "Незрозуміла помилка"}
          {i.reopened > 0 && <span className="tag bad">повернулась{i.reopened > 1 ? ` ×${i.reopened}` : ""}</span>}
          {i.status === "working" && <span className="tag accent">{INC_STATUS.working}</span>}
        </div>
        {plain ? <div className="inc-d">{plain.action}</div> : <div className="inc-d mono">{i.summary.slice(0, 200)}</div>}
        <div className="mono">
          <span className={`tag${plain?.who === "you" ? " warn" : ""}`}>{plain ? WHO[plain.who] : "ще не пояснено"}</span>
          {" "}{live ? <b className="bad">триває зараз</b> : `останній раз ${kyiv(i.last_at)}`} · за добу ×{h24} · з {kyiv(i.first_at)}
        </div>
        {plain && <details className="inc-raw"><summary className="mono">текст помилки</summary><div className="mono">{i.summary}</div></details>}
      </div>
      <form action={incidentStatusAction} className="inc-btns">
        <input type="hidden" name="id" value={i.id} />
        {i.status === "open" && <button name="status" value="working" className="ghost small" title="Взяв у роботу — щоб бачити, що вже займаєшся">Беру</button>}
        <button name="status" value="fixed" className="small" title="Виправлено. Прийде знову — відкриється сама з позначкою «повернулась»">Виправлено</button>
      </form>
    </div>
  );
}
