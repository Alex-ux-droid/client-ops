import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { plainError } from "@/lib/appErrorText";
import { archivedIncidents, backfillIncidents, listIncidents, type Incident } from "@/lib/repo/incidents";
import { listProducts } from "@/lib/repo/products";
import { listLessons } from "@/lib/repo/connectLessons";
import { stageOf } from "@/lib/autoFix";
import { kitText } from "@/lib/products";
import SubmitButton from "@/components/SubmitButton";
import AutoRefresh from "@/components/AutoRefresh";
import { incidentReadAction, lessonAction } from "../products/actions";
import { CopyBig } from "../products/ProductClient";

export const dynamic = "force-dynamic";

// (історія) Помилки всіх програм — компактний список (1.12, Саша: «треш»): однакова проблема в кількох проєктах = ОДИН рядок
// з проєктами-пігулками; групи «Від тебе» → «Нові (Claude)» → «Claude лагодить» → «Виправлено»; «мине само» згорнуто; деталі — у Pop.
const hoursAgo = (utc: string | null) => (utc ? (Date.now() - Date.parse(utc.replace(" ", "T") + "Z")) / 3600_000 : Infinity);
// «Як вирішено»: рядок про виправлення, без «Що було:» і технічних назв у дужках
const firstLine = (t: string) => {
  const lines = t.split("\n").map((x) => x.replace(/^[-*•\s]+/, "").trim()).filter(Boolean);
  const pick = lines.find((x) => /^(виправ|як |що зроб|зробив|тепер|додав|прибрав)/i.test(x)) ?? lines.find((x) => !/^що було/i.test(x)) ?? lines[0] ?? "";
  return pick.replace(/^(як виправлено|що зроблено|виправлено|що зробив)\s*:\s*/i, "").replace(/\s*\([^)]*[-_./][^)]*\)/g, "").replace(/`[^`]*`/g, "").trim();
};

// 03.12 (Саша: «нічого не розумію»): згори — чи все працює; «Від тебе» — лише коли реально треба;
// далі по кожній системі за 7 днів два стовпці: що за проблема → як вирішено.
export default async function ErrorsPage() {
  await requireUser();
  backfillIncidents();
  const h = await headers();
  const host = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? ""}`;
  const open = listIncidents(), archive = archivedIncidents(7);
  const products = listProducts();
  const week = [...open, ...archive].filter((i) => hoursAgo(i.last_at) < 7 * 24);
  const you = open.filter((i) => stageOf(i) === "you");
  const spent = week.reduce((a, i) => ({ usd: a.usd + (i.cost_usd ?? 0), tok: a.tok + (i.cost_tokens ?? 0), n: a.n + (i.cost_usd ? 1 : 0) }), { usd: 0, tok: 0, n: 0 });
  const lessons = listLessons();
  const kit = products.find((p) => p.kit_md.includes("/api/app/"));
  const systems = products.filter((p) => p.kind !== "kit" && (p.last_event_at || week.some((i) => i.product_id === p.id))).map((p) => {
    const mine = week.filter((i) => i.product_id === p.id);
    const active = open.filter((i) => i.product_id === p.id && stageOf(i) !== "fixed" && stageOf(i) !== "self");
    const quiet = hoursAgo(p.last_event_at) > 24;
    const tone = active.some((i) => stageOf(i) === "you") ? "bad" : active.length ? "warn" : quiet ? "dim" : "ok";
    const state = tone === "bad" ? "потрібно від тебе" : tone === "warn" ? `Claude лагодить: ${active.length}` : quiet ? "мовчить добу — перевірю" : "працює";
    // однакова проблема — один рядок
    const rows = new Map<string, { title: string; how: string; done: boolean; n: number; last: string; usd: number; min: number }>();
    for (const i of mine) {
      const st = stageOf(i), title = plainError(i.summary)?.title ?? i.summary.slice(0, 90);
      const how = st === "fixed" ? (i.fix_note ? firstLine(i.fix_note) : "Виправлено") : st === "self" ? "Тимчасовий збій, минув сам" : st === "you" ? "Чекає тебе (див. згори)" : "Claude лагодить зараз";
      const r = rows.get(title);
      const how2 = i.big && st !== "fixed" ? "🧱 Велика — передав тобі в бот для чату" : how;
      if (!r) rows.set(title, { title, how: how2, done: st === "fixed" || st === "self", n: i.hits, last: i.last_at, usd: i.cost_usd ?? 0, min: i.cost_min ?? 0 });
      else { r.n += i.hits; r.usd += i.cost_usd ?? 0; r.min += i.cost_min ?? 0; if (i.last_at > r.last) { r.last = i.last_at; r.how = how; r.done = st === "fixed" || st === "self"; } }
    }
    return { p, tone, state, rows: [...rows.values()].sort((x, y) => Number(x.done) - Number(y.done) || y.last.localeCompare(x.last)) };
  });

  return (
    <div className="stack" style={{ gap: "1rem" }}>
      <AutoRefresh every={120_000} />
      <header className="eh-head-row">
        <h1>Помилки</h1>
        <span className={`eh-state ${you.length ? "bad" : "ok"}`}>{you.length ? `Потрібно від тебе: ${you.length}` : "✓ Все під контролем — Claude лагодить сам"}</span>
        {spent.n > 0 && <span className="mono eh-spent" title="Робот на підписці Max грошей не бере — це скільки коштувало б на API">лагоджень за тиждень: {spent.n} · ≈${spent.usd.toFixed(2)} · {(spent.tok / 1e6).toFixed(1)} млн токенів</span>}
      </header>
      {systems.some((s) => !s.rows.length) && (
        <div className="eh-quiet">
          {systems.filter((s) => !s.rows.length).map((s) => <span key={s.p.id}><i className={`err-dot ${s.tone}`} /> {s.p.name.replace(/\s*·\s*/, " ")} · {s.state}</span>)}
        </div>
      )}

      {you.length > 0 && (
        <div className="card stack" style={{ gap: "0.5rem" }}>
          {you.map((i) => {
            const pl = plainError(i.summary);
            return (
              <div key={i.id} className="eh-you">
                <div className="eh-text"><b>{pl?.title ?? i.summary.slice(0, 90)}</b><span>{i.fix_note ? firstLine(i.fix_note) : pl?.action}</span><span className="mono">{i.product_name}</span></div>
                <form action={incidentReadAction}><input type="hidden" name="ids" value={i.id} /><button className="small">Зробив</button></form>
              </div>
            );
          })}
        </div>
      )}

      <div className="eh-grid">
        {systems.filter((s) => s.rows.length).map((s) => (
          <div key={s.p.id} className="card eh-sys">
            <div className="eh-head"><i className={`err-dot ${s.tone}`} /><b>{s.p.name.replace(/\s*·\s*/, " ")}</b><span className="mono">{s.state}</span></div>
            <div className="eh-rows">
              <div className="eh-row eh-cap"><span>Що за проблема</span><span>Як вирішено</span></div>
              {s.rows.slice(0, 10).map((r) => (
                <div key={r.title} className="eh-row">
                  <span title={r.title}>{r.title}</span>
                  <span className={r.done ? "eh-done" : "eh-wip"} title={r.how}>{r.done ? "✓ " : "⏳ "}{r.how}{r.usd > 0 && <small className="eh-cost"> · ≈${r.usd.toFixed(2)}, {Math.max(1, Math.round(r.min))} хв</small>}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <details className="card er-fold" id="connect">
        <summary><b>Для розробника: інструкція підключення</b> <span className="mono">уроків: {lessons.length}</span></summary>
        <div className="stack" style={{ gap: "0.75rem", marginTop: "0.75rem" }}>
          {kit ? <div className="inline" style={{ flexWrap: "wrap" }}><CopyBig text={kitText(kit, host)} label="Копіювати загальну інструкцію" /></div> : null}
          {lessons.map((l) => (
            <div key={l.id} className="er-row">
              <span className="er-t">{l.title}</span>
              <span className="mono er-sub">{l.fix || l.problem}</span>
              <form action={lessonAction}><input type="hidden" name="delete" value={l.id} /><button className="ghost small" title="Прибрати урок">✕</button></form>
            </div>
          ))}
          <form action={lessonAction} className="inline" style={{ flexWrap: "wrap" }}>
            <input name="title" placeholder="Новий урок коротко" required style={{ flex: 2, minWidth: "12rem" }} />
            <input name="fix" placeholder="Як правильно" style={{ flex: 3, minWidth: "12rem" }} />
            <SubmitButton className="small ghost">Додати</SubmitButton>
          </form>
        </div>
      </details>
    </div>
  );
}
