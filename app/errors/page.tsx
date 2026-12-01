import Link from "next/link";
import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { WHO, plainError } from "@/lib/appErrorText";
import { archivedIncidents, backfillIncidents, INC_STATUS, listIncidents, recentHits, weekIncidents, type Incident } from "@/lib/repo/incidents";
import { listProducts, productClients, type Product } from "@/lib/repo/products";
import { listLessons } from "@/lib/repo/connectLessons";
import { getSetting } from "@/lib/repo/settings";
import { autoOn } from "@/lib/agent/caps";
import { autoFixError, forClaude } from "@/lib/autoFix";
import { githubToken, repoOf } from "@/lib/github";
import { kitText } from "@/lib/products";
import { pl } from "@/lib/plural";
import SubmitButton from "@/components/SubmitButton";
import AutoRefresh from "@/components/AutoRefresh";
import Markdown from "@/components/Markdown";
import { explainErrorsAction, incidentReadAction, incidentToClaudeAction, lessonAction } from "../products/actions";
import { CopyBig, ProductPrompt } from "../products/ProductClient";
import Projects from "./Projects";

export const dynamic = "force-dynamic";

// Помилки всіх програм (аудит 30.11): програма — картка з кольором і звʼязком; проблема — статус простими словами:
// Нова → Claude лагодить (задача на GitHub) → Виправлено; гроші/ключі — «Потрібно від тебе». «Прочитав» → архів, повтор — знову зверху.
const kyiv = (utc: string) => new Date(utc.replace(" ", "T") + "Z").toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function ago(utc: string | null): string {
  if (!utc) return "ще не виходила на звʼязок";
  const m = Math.round((Date.now() - Date.parse(utc.replace(" ", "T") + "Z")) / 60000);
  return m < 60 ? `${Math.max(m, 1)} хв тому` : m < 48 * 60 ? `${Math.round(m / 60)} год тому` : `${Math.round(m / 1440)} дн. тому`;
}
const silentLong = (p: Product) => !!p.last_event_at && Date.now() - Date.parse(p.last_event_at.replace(" ", "T") + "Z") > 24 * 3600_000;
type Stage = "you" | "new" | "self" | "claude" | "fixed";
const STAGE: Record<Stage, { label: string; tone: string }> = {
  you: { label: "Потрібно від тебе", tone: "warn" }, new: { label: INC_STATUS.open, tone: "bad" },
  self: { label: "Мине само", tone: "" }, claude: { label: INC_STATUS.working, tone: "accent" }, fixed: { label: INC_STATUS.fixed, tone: "ok" },
};
const stageOf = (i: Incident): Stage => (i.status === "fixed" ? "fixed" : i.status === "working" && i.issue_url ? "claude" : forClaude(i) ? "new" : plainError(i.summary)?.who === "you" ? "you" : "self");

export default async function ErrorsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await requireUser();
  backfillIncidents();
  const h = await headers();
  const host = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? ""}`;
  const all = listIncidents(), week = weekIncidents(), archive = archivedIncidents(30);
  const hits = recentHits(24), hits1 = recentHits(1);
  const autoFix = autoOn("auto_fix"), gh = !!githubToken();
  const products = listProducts();
  const cards = products.filter((p) => p.last_event_at || all.some((i) => i.product_id === p.id)).map((p) => {
    const inc = all.filter((i) => i.product_id === p.id).map((i) => ({ i, stage: stageOf(i), plain: plainError(i.summary), h24: hits.get(`${p.id}:${i.sig}`) ?? 0, live: (hits1.get(`${p.id}:${i.sig}`) ?? 0) > 0 }))
      .sort((a, b) => ["you", "new", "claude", "self", "fixed"].indexOf(a.stage) - ["you", "new", "claude", "self", "fixed"].indexOf(b.stage) || b.i.last_at.localeCompare(a.i.last_at));
    const wk = week.filter((i) => i.product_id === p.id).map(stageOf);
    const stats = { total: wk.length, fixed: wk.filter((s) => s === "fixed").length, claude: wk.filter((s) => s === "claude").length, you: wk.filter((s) => s === "you").length, fresh: wk.filter((s) => s === "new").length };
    const active = inc.filter((x) => x.stage !== "fixed");
    const tone = active.some((x) => x.stage === "you" || x.i.reopened || (x.live && x.stage !== "self")) ? "bad" : active.some((x) => x.stage !== "self") ? "warn" : silentLong(p) ? "dim" : "ok";
    return { p, inc, stats, tone, repo: repoOf(p.repo_url), clients: productClients(p.id).map((c) => c.name).join(", ") };
  }).sort((a, b) => "bad warn dim ok".indexOf(a.tone) - "bad warn dim ok".indexOf(b.tone));
  const shown = cards.filter((c) => c.inc.length), fine = cards.filter((c) => !c.inc.length);
  const youN = all.filter((i) => stageOf(i) === "you").length, newN = all.filter((i) => stageOf(i) === "new").length, claudeN = all.filter((i) => stageOf(i) === "claude").length;
  const kit = products.find((p) => p.kit_md.includes("/api/app/"));
  const lessons = listLessons();

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <AutoRefresh every={120_000} />
      <header>
        <h1>Помилки</h1>
        <p className="mono">
          {youN + newN + claudeN ? [youN && `від тебе потрібно: ${youN}`, newN && `нових: ${newN}`, claudeN && `Claude лагодить: ${claudeN}`].filter(Boolean).join(" · ") : "Усі програми працюють без помилок ✓"}
          {` · автолагодження ${autoFix && gh ? "увімкнено" : !autoFix ? "вимкнено (Налаштування → Можливості)" : "чекає GitHub-токен з правом Issues: write (Налаштування → Конектори)"}`}
        </p>
      </header>

      <Projects products={products} kit={kit} host={host} open={Number((await searchParams).p) || undefined} />

      {shown.length > 0 && (
        <div className="err-grid">
          {shown.map(({ p, inc, stats, tone, repo, clients }) => {
            const pending = inc.filter((x) => x.stage === "new").length;
            const err = autoFixError(p.id);
            return (
              <section key={p.id} className={`err-sys ${tone}`}>
                <div className="err-sys-h">
                  <i className={`err-dot ${tone}`} />
                  <Link href={`/products/${p.id}?v=connect`} className="grow"><b>{p.name}</b>{clients && <span className="mono"> · {clients}</span>}</Link>
                  <span className="mono" title="Коли програма востаннє щось надсилала">звʼязок {ago(p.last_event_at)}</span>
                </div>
                <div className="err-week" title="Проблеми, що спрацьовували за 7 днів, і в якому вони стані">
                  За тиждень: <b>{pl(stats.total, ["проблема", "проблеми", "проблем"])}</b>
                  {stats.fixed > 0 && <span className="ok"> · {stats.fixed} вирішено</span>}
                  {stats.claude > 0 && <span> · {stats.claude} лагодить Claude</span>}
                  {stats.you > 0 && <span className="warn-text"> · {stats.you} чекає тебе</span>}
                  {stats.fresh > 0 && <span className="bad"> · {stats.fresh} нових</span>}
                </div>
                {inc.map(({ i, stage, plain, h24, live }) => <Row key={i.id} i={i} stage={stage} plain={plain} h24={h24} live={live} />)}
                <div className="inline" style={{ flexWrap: "wrap", gap: "0.5rem" }}>
                  {pending > 0 && repo && (
                    <form action={incidentToClaudeAction}><input type="hidden" name="product_id" value={p.id} /><SubmitButton className="small" pendingText="Створюю задачу…">Віддати Claude ({pending})</SubmitButton></form>
                  )}
                  <ProductPrompt productId={p.id} mode="fix" label="Промпт вручну" />
                  {inc.some((x) => !x.plain && x.stage !== "fixed") && (
                    <form action={explainErrorsAction}><input type="hidden" name="product_id" value={p.id} /><SubmitButton className="ghost small" pendingText="Пояснюю…">Пояснити простими словами</SubmitButton></form>
                  )}
                  {inc.filter((x) => x.stage === "fixed").length > 1 && (
                    <form action={incidentReadAction}><input type="hidden" name="product_id" value={p.id} /><input type="hidden" name="all" value="1" /><button className="ghost small">Прочитав усі виправлені</button></form>
                  )}
                </div>
                {!repo && pending > 0 && <div className="mono">Щоб Claude лагодив сам — вкажи репозиторій GitHub: <Link href={`/products/${p.id}?v=edit`}>Проєкти → {p.name} → Редагувати</Link>.</div>}
                {err && <div className="mono bad" style={{ overflowWrap: "anywhere" }}>Не вдалось віддати Claude: {err}</div>}
                {getSetting(`app.explain_err.${p.id}`) ? <div className="mono">{getSetting(`app.explain_err.${p.id}`)}</div> : null}
              </section>
            );
          })}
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

      {archive.length > 0 && (
        <details className="card">
          <summary><b>Архів · {archive.length}</b> <span className="mono">прочитане за 30 днів; повториться — повернеться зверху</span></summary>
          <div className="stack" style={{ gap: "0.375rem", marginTop: "0.75rem" }}>
            {archive.map((i) => (
              <div key={i.id} className="inc-row fixed">
                <div className="inc-main">
                  <div className="inc-t">{plainError(i.summary)?.title ?? i.summary.slice(0, 120)}</div>
                  <div className="mono">{i.product_name} · ×{i.hits} · прочитано {i.read_at ? kyiv(i.read_at) : ""}{i.issue_url ? <> · <a href={i.issue_url} target="_blank" rel="noreferrer">задача Claude</a></> : null}</div>
                </div>
              </div>
            ))}
          </div>
        </details>
      )}

      <details className="card" id="connect">
        <summary><b>Інструкція підключення</b> <span className="mono">одна для всіх проєктів · уроків: {lessons.length} · вчиться сама</span></summary>
        <div className="stack" style={{ gap: "0.75rem", marginTop: "0.75rem" }}>
          <p className="mono">Новий проєкт: скопіюй і встав у Claude Code в його репозиторії. PRODUCT_ID і секрет — у Проєкти → програма → «Звʼязок». Якщо проєкт спіткнеться при підключенні, він надішле «урок», і той допишеться сюди сам — наступний проєкт уже не наступить на те саме.</p>
          {kit ? <div className="inline" style={{ flexWrap: "wrap" }}><CopyBig text={kitText(kit, host)} label="Копіювати інструкцію" /><Link href={`/products/${kit.id}?v=kit`} className="mono">повний текст →</Link></div>
            : <p className="mono">Набору «Client Ops Connect» нема в Проєктах.</p>}
          <b>Уроки</b>
          {lessons.map((l) => (
            <div key={l.id} className="inc-row">
              <div className="inc-main">
                <div className="inc-t">{l.title} <span className="tag">{l.source === "app" ? l.product_name ?? "від програми" : "вручну"}</span></div>
                {l.problem && <div className="inc-d"><span className="mono">Було: </span>{l.problem}</div>}
                {l.fix && <div className="inc-d"><span className="mono">Як треба: </span>{l.fix}</div>}
              </div>
              <form action={lessonAction} className="inc-btns"><input type="hidden" name="delete" value={l.id} /><button className="ghost small" title="Прибрати з інструкції">✕</button></form>
            </div>
          ))}
          <form action={lessonAction} className="stack" style={{ gap: "0.5rem" }}>
            <input name="title" placeholder="Новий урок: коротко (напр. «Підпис рахувати від сирого тіла»)" required />
            <input name="problem" placeholder="Що пішло не так" />
            <input name="fix" placeholder="Як правильно" />
            <div><SubmitButton className="small">Додати урок</SubmitButton></div>
          </form>
          {kit && <details className="tm-details"><summary className="mono">Показати інструкцію повністю</summary><Markdown md={kitText(kit, host)} /></details>}
        </div>
      </details>
    </div>
  );
}

function Row({ i, stage, plain, h24, live }: { i: Incident; stage: Stage; plain: ReturnType<typeof plainError>; h24: number; live: boolean }) {
  const st = STAGE[stage];
  return (
    <div className={`inc-row${stage === "you" ? " mine" : ""}${stage === "fixed" ? " fixed" : ""}`}>
      <div className="inc-main">
        <div className="inc-t">
          <span className={`tag ${st.tone}`}>{st.label}</span>
          {plain?.title ?? "Незрозуміла помилка"}
          {i.reopened > 0 && <span className="tag bad">повернулась{i.reopened > 1 ? ` ×${i.reopened}` : ""}</span>}
        </div>
        {stage === "you" && plain ? <div className="inc-d">{plain.action}</div>
          : stage === "claude" ? <div className="inc-d">Claude отримав задачу {i.issue_at ? kyiv(i.issue_at) : ""} — лагодить і зробить PR. {i.issue_url && <a href={i.issue_url} target="_blank" rel="noreferrer">Відкрити задачу</a>}</div>
          : stage === "self" ? <div className="inc-d">{plain?.impact} Claude не віддаю: це не баг у коді. Сиплеться десятками щодня — натисни «Промпт вручну».</div>
          : stage === "fixed" ? <div className="inc-d">Виправлено{i.fixed_at ? ` ${kyiv(i.fixed_at)}` : ""}{i.issue_url ? " (Claude закрив задачу)" : ""}. Прочитай — і в архів.</div>
          : plain ? <div className="inc-d">{plain.impact}</div> : <div className="inc-d mono">{i.summary.slice(0, 200)}</div>}
        <div className="mono">
          {plain && <span className={`tag${plain.who === "you" ? " warn" : ""}`}>{WHO[plain.who]}</span>}{" "}
          {live ? <b className="bad">триває зараз</b> : `останній раз ${kyiv(i.last_at)}`} · за добу ×{h24} · всього ×{i.hits}
        </div>
        <details className="inc-raw"><summary className="mono">текст помилки</summary><div className="mono">{i.summary}</div></details>
      </div>
      <form action={incidentReadAction} className="inc-btns">
        <input type="hidden" name="id" value={i.id} />
        <button className={stage === "fixed" ? "small" : "ghost small"} title={stage === "fixed" ? "В архів" : "Розібрався — в архів. Прийде знову — повернеться зверху"}>Прочитав</button>
      </form>
    </div>
  );
}
