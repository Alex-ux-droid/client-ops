import Link from "next/link";
import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { WHO, plainError, type Plain } from "@/lib/appErrorText";
import { archivedIncidents, backfillIncidents, listIncidents, recentHits, type Incident } from "@/lib/repo/incidents";
import { listProducts, type Product } from "@/lib/repo/products";
import { listLessons } from "@/lib/repo/connectLessons";
import { autoOn } from "@/lib/agent/caps";
import { forClaude } from "@/lib/autoFix";
import { githubToken, repoOf } from "@/lib/github";
import { kitText } from "@/lib/products";
import SubmitButton from "@/components/SubmitButton";
import AutoRefresh from "@/components/AutoRefresh";
import Markdown from "@/components/Markdown";
import Pop from "@/components/Pop";
import { incidentReadAction, incidentToClaudeAction, lessonAction } from "../products/actions";
import { CopyBig, ProductPrompt } from "../products/ProductClient";

export const dynamic = "force-dynamic";

// Помилки всіх програм — компактний список (1.12, Саша: «треш»): однакова проблема в кількох проєктах = ОДИН рядок
// з проєктами-пігулками; групи «Від тебе» → «Нові (Claude)» → «Claude лагодить» → «Виправлено»; «мине само» згорнуто; деталі — у Pop.
const kyiv = (utc: string) => new Date(utc.replace(" ", "T") + "Z").toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const hoursAgo = (utc: string | null) => (utc ? (Date.now() - Date.parse(utc.replace(" ", "T") + "Z")) / 3600_000 : Infinity);
function ago(utc: string | null): string {
  const h = hoursAgo(utc);
  if (h === Infinity) return "ще не було звʼязку";
  return h < 1 ? `${Math.max(1, Math.round(h * 60))} хв тому` : h < 48 ? `${Math.round(h)} год тому` : `${Math.round(h / 24)} дн. тому`;
}
type Stage = "you" | "new" | "claude" | "self" | "fixed";
const stageOf = (i: Incident): Stage => (i.status === "fixed" ? "fixed" : i.needs_owner ? "you" : i.status === "working" && i.issue_url ? "claude" : forClaude(i) ? "new" : plainError(i.summary)?.who === "you" ? "you" : "self");
type Group = { key: string; stage: Stage; plain: Plain | null; title: string; items: Incident[]; day: number; last: string; projects: string[] };

export default async function ErrorsPage() {
  await requireUser();
  backfillIncidents();
  const h = await headers();
  const host = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? ""}`;
  const all = listIncidents(), archive = archivedIncidents(30), hits = recentHits(24);
  const products = listProducts();
  // Групуємо: однакова назва людською мовою (або однаковий текст) + та сама стадія = один рядок
  const groups = new Map<string, Group>();
  for (const i of all) {
    const plain = plainError(i.summary), stage = stageOf(i), title = plain?.title ?? i.summary.slice(0, 110);
    const key = `${stage}|${title}|${i.fix_note ?? ""}`;
    const g = groups.get(key) ?? { key, stage, plain, title, items: [], day: 0, last: "", projects: [] };
    g.items.push(i); g.day += hits.get(`${i.product_id}:${i.sig}`) ?? 0;
    if (i.last_at > g.last) g.last = i.last_at;
    if (!g.projects.includes(i.product_name)) g.projects.push(i.product_name);
    groups.set(key, g);
  }
  const by = (st: Stage) => [...groups.values()].filter((g) => g.stage === st).sort((a, b) => b.day - a.day || b.last.localeCompare(a.last));
  const you = by("you"), fresh = by("new"), claude = by("claude"), self = by("self"), fixed = by("fixed");
  // Стан програм — одна смужка
  const status = products.filter((p) => p.kind !== "kit" && (p.last_event_at || all.some((i) => i.product_id === p.id))).map((p) => {
    const mine = all.filter((i) => i.product_id === p.id && i.status !== "fixed");
    const tone = mine.some((i) => stageOf(i) === "you" || stageOf(i) === "new") ? "bad" : mine.length ? "warn" : hoursAgo(p.last_event_at) > 24 ? "dim" : "ok";
    return { p, n: mine.length, tone };
  });
  const autoFix = autoOn("auto_fix") && !!githubToken();
  const kit = products.find((p) => p.kit_md.includes("/api/app/"));
  const lessons = listLessons();
  const noRepo = (pids: number[]) => pids.filter((id) => !repoOf(products.find((p) => p.id === id)?.repo_url)).length > 0;

  return (
    <div className="stack" style={{ gap: "1rem" }}>
      <AutoRefresh every={120_000} />
      <header>
        <h1>Помилки</h1>
        <div className="er-status">
          {status.map(({ p, n, tone }) => (
            <Link key={p.id} href={`/products/${p.id}?v=connect`} className="er-prog" title={`звʼязок ${ago(p.last_event_at)}`}>
              <i className={`err-dot ${tone}`} /> {p.name.replace(/\s*·\s*/, " ")} <span className="mono">{n ? n : tone === "dim" ? "мовчить" : "ок"}</span>
            </Link>
          ))}
        </div>
      </header>

      {!you.length && !fresh.length && !claude.length && !fixed.length && <p className="mono">Усе чисто ✓</p>}
      <Section title="Від тебе" hint="гроші, ключі, кабінети сервісів — кодом не лагодиться" groups={you} />
      <Section title="Нові" hint={autoFix ? "Claude візьме сам за 10 хв (якщо в проєкта є GitHub-репо)" : "автолагодження чекає GitHub-токен — поки «Промпт вручну»"} groups={fresh} products={products} noRepo={noRepo} />
      <Section title="Claude лагодить" groups={claude} />
      <Section title="Виправлено" hint="прочитай — і в архів" groups={fixed} />

      {self.length > 0 && (
        <details className="card er-fold">
          <summary><b>Мине само · {self.length}</b> <span className="mono">тимчасові збої; сиплються десятками — відкрий і віддай Claude</span></summary>
          <Section groups={self} />
        </details>
      )}
      {archive.length > 0 && (
        <details className="card er-fold">
          <summary><b>Архів · {archive.length}</b> <span className="mono">прочитане за 30 днів</span></summary>
          <div className="er-list">
            {archive.map((i) => <div key={i.id} className="er-row arch"><span className="er-t">{plainError(i.summary)?.title ?? i.summary.slice(0, 100)}</span><span className="er-pr">{i.product_name}</span><span className="mono">{i.read_at ? kyiv(i.read_at) : ""}</span></div>)}
          </div>
        </details>
      )}
      <details className="card er-fold" id="connect">
        <summary><b>Інструкція підключення</b> <span className="mono">уроків: {lessons.length} · вчиться сама</span></summary>
        <div className="stack" style={{ gap: "0.75rem", marginTop: "0.75rem" }}>
          {kit ? <div className="inline" style={{ flexWrap: "wrap" }}><CopyBig text={kitText(kit, host)} label="Копіювати загальну інструкцію" /><span className="mono">Під конкретну систему — Проєкти → проєкт → «Звʼязок».</span></div> : null}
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
          {kit && <details className="tm-details"><summary className="mono">Показати інструкцію</summary><Markdown md={kitText(kit, host)} /></details>}
        </div>
      </details>
    </div>
  );
}

function Section({ title, hint, groups, products, noRepo }: { title?: string; hint?: string; groups: Group[]; products?: Product[]; noRepo?: (pids: number[]) => boolean }) {
  if (!groups.length) return null;
  return (
    <section className="er-sec">
      {title && <div className="er-h"><b>{title} · {groups.length}</b>{hint && <span className="mono">{hint}</span>}</div>}
      <div className="er-list">
        {groups.map((g) => {
          const ids = g.items.map((i) => i.id).join(","), pids = [...new Set(g.items.map((i) => i.product_id))];
          return (
            <div key={g.key} className={`er-row s-${g.stage}`}>
              <Pop className="pop-trigger er-main" title={g.title} trigger={
                <span className="er-main-in">
                  <span className="er-t">{g.title}</span>
                  {g.items[0].fix_note ? <span className="er-sub">{g.stage === "fixed" ? "✓ " : "Claude: "}{g.items[0].fix_note.split("\n").slice(0, 2).join(" · ")}</span>
                    : g.plain && g.stage === "you" && <span className="er-sub">{g.plain.action}</span>}
                </span>
              }>
                <div className="stack" style={{ gap: "0.5rem" }}>
                  {g.items[0].fix_note && <div style={{ whiteSpace: "pre-line" }}><span className="mono">{g.stage === "fixed" ? "Як вирішилось:" : "Claude не злив сам:"}</span>{"\n"}{g.items[0].fix_note}</div>}
                  {g.plain && <><div>{g.plain.impact}</div><div><span className="mono">Що зробити: </span>{g.plain.action}</div><div className="mono">Хто: {WHO[g.plain.who]}</div></>}
                  {g.items.map((i) => (
                    <div key={i.id} className="stack" style={{ gap: "0.125rem" }}>
                      <b>{i.product_name}</b>
                      <span className="mono">×{i.hits} всього · з {kyiv(i.first_at)} · востаннє {kyiv(i.last_at)}{i.reopened ? ` · повернулась ×${i.reopened}` : ""}</span>
                      {i.issue_url && <a href={i.issue_url} target="_blank" rel="noreferrer">задача для Claude ↗</a>}
                      <span className="mono" style={{ overflowWrap: "anywhere" }}>{i.summary}</span>
                    </div>
                  ))}
                  {g.stage === "new" && pids.map((pid) => <ProductPrompt key={pid} productId={pid} mode="fix" label={`Промпт вручну · ${products?.find((p) => p.id === pid)?.name ?? ""}`} />)}
                </div>
              </Pop>
              <span className="er-prs">{g.projects.map((n) => <span key={n} className="er-pr">{n.replace(/\s*·\s*/, " ")}</span>)}</span>
              <span className="mono er-n" title="спрацювань за добу · коли востаннє">{g.day ? `×${g.day} за добу · ` : ""}{kyiv(g.last)}</span>
              <span className="er-act">
                {g.stage === "new" && noRepo && !noRepo(pids) && pids.map((pid) => <form key={pid} action={incidentToClaudeAction}><input type="hidden" name="product_id" value={pid} /><SubmitButton className="small ghost" pendingText="…">Claude</SubmitButton></form>)}
                <form action={incidentReadAction}><input type="hidden" name="ids" value={ids} /><button className={g.stage === "fixed" ? "small" : "ghost small"}>Прочитав</button></form>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
