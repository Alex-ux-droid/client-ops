import Link from "next/link";
import { confirmDecide, taskFromFlag } from "@/app/actions";
import { CONFIRM_UA, pendingConfirms } from "@/lib/repo/confirm";
import TaskItem from "@/components/TaskItem";
import Icon from "@/components/Icon";
import { crmStats } from "@/lib/crm";
import { openIncidentsByClient, openIncidentsByProduct } from "@/lib/repo/incidents";
import { expensesByCurrency } from "@/lib/repo/expenses";
import { currency } from "@/lib/config";
import { getCrmLink, listCrmLinks } from "@/lib/repo/crm";
import { accountsForClient, kyivDay, totals as metaTotals } from "@/lib/repo/meta";
import { getOrg, listProducts, openRequestCounts, productClients } from "@/lib/repo/products";
import { money } from "@/lib/config";
import { ymd } from "@/lib/dates";
import { monthLabel } from "@/lib/labels";
import { clientFlags, listClients, type Flag } from "@/lib/repo/clients";
import { pl } from "@/lib/plural";
import DebtRemind from "@/components/DebtRemind";
import { listPayments } from "@/lib/repo/payments";
import { mainMetricBrief } from "@/lib/repo/metrics";
import { moneyByClient, moneySummary, receivedByMonth } from "@/lib/repo/payments";
import { listTasks, taskCounts } from "@/lib/repo/tasks";


// «оновлено о 14:20» (сьогодні) або «29.11 14:20»; last_sync_at — UTC з SQLite
function syncLabel(utc: string) {
  const d = new Date(utc.replace(" ", "T") + "Z");
  const k = (o: Intl.DateTimeFormatOptions) => d.toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", ...o });
  const sameDay = k({ day: "2-digit", month: "2-digit" }) === new Date().toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit" });
  return `${sameDay ? "о " : `${k({ day: "2-digit", month: "2-digit" })} `}${k({ hour: "2-digit", minute: "2-digit" })}`;
}

function greeting(h: number) {
  return h < 5 ? "Доброї ночі" : h < 12 ? "Доброго ранку" : h < 18 ? "Доброго дня" : "Доброго вечора";
}

// Гроші і продажі — вище за рекламу і роботу
const score = (fs: Flag[]) => fs.filter((f) => f.level === "bad").length * 10 + (fs.some((f) => f.kind === "money" || f.kind === "sales") ? 5 : 0);

export default function Home() {
  const confirms = pendingConfirms();
  const todayK = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
  const debts = listPayments({ open: true }).filter((p) => p.due_date < todayK)
    .map((p) => ({ ...p, days: Math.round((Date.parse(todayK) - Date.parse(p.due_date)) / 86400_000) })).sort((a, b) => b.days - a.days);
  const now = new Date();
  const today = ymd(now);
  const t = taskCounts();
  const focus = [...listTasks("overdue"), ...listTasks("today")];
  const clients = listClients();
  const active = clients.filter((c) => c.status === "active");
  const attention = clients
    .filter((c) => c.status === "active" || c.status === "lead")
    .map((c) => ({ c, flags: clientFlags(c) }))
    .filter((x) => x.flags.length)
    .sort((a, b) => score(b.flags) - score(a.flags));
  const m = moneySummary(today.slice(0, 7));
  const byMonth = receivedByMonth(6);
  const monthMax = Math.max(1, ...byMonth.map((x) => x.total));
  const todayTotal = t.today + t.overdue + t.doneToday;
  const planPct = m.mrr ? Math.min(100, Math.round((m.received / m.mrr) * 100)) : 0;
  const monthName = now.toLocaleDateString("uk-UA", { month: "long" });
  // Загальна картина: фокус організації, поломки наших продуктів, продажі клієнтів з CRM
  const orgFocus = (getOrg().focus || "").split("\n")[0].slice(0, 120);
  const reqOpen = openRequestCounts();
  // Поломки — відкриті інциденти (сторінка «Помилки»), а не кількість подій
  let inc = new Map<number, number>();
  try { inc = openIncidentsByProduct(); } catch { /* таблиця зʼявиться з міграцією 179 */ }
  const broken = listProducts().map((p) => ({ id: p.id, name: p.name, n: inc.get(p.id) ?? 0, rq: reqOpen.get(p.id) ?? 0, clients: productClients(p.id).map((c) => c.name).join(", ") })).filter((x) => x.n > 0 || x.rq > 0);
  const since30 = new Date(Date.now() - 30 * 86400_000).toISOString();
  const crm = listCrmLinks().reduce((acc, l) => { const st = crmStats(l.client_id, since30); return { sales: acc.sales + st.sales, revenue: acc.revenue + st.revenue, cur: acc.cur || st.currency }; }, { sales: 0, revenue: 0, cur: "" });

  // «Зараз важливо» — топ-3 з того, що горить: поломки продуктів → борги → червоні тривоги клієнтів → прострочене → Підтверди
  const now3: { t: string; href: string; bad?: boolean; why: string }[] = [
    ...(broken.some((b) => b.n > 0) ? [{ t: `Помилки: ${broken.filter((b) => b.n > 0).map((b) => `${b.name} ${b.n}`).join(", ")}`, href: "/errors", bad: true, why: "Відкриті проблеми в наших програмах — сторінка «Помилки»" }] : []),
    // борг — один пункт на клієнта (сума), а «борг по оплаті» з тривог цього ж клієнта не дублюємо
    ...[...new Map(debts.map((d) => [d.client_id, d])).values()].slice(0, 2).map((d) => {
      const sum = debts.filter((x) => x.client_id === d.client_id).reduce((a, x) => a + x.amount, 0);
      return { t: `${d.client_name}: борг ${money(sum)} · ${d.days} дн.`, href: `/clients/${d.client_id}?tab=money`, bad: true, why: "Прострочені оплати" };
    }),
    ...attention.flatMap((x) => x.flags.filter((f) => f.level === "bad" && !(f.kind === "money" && debts.some((d) => d.client_id === x.c.id))).slice(0, 1).map((f) => ({ t: `${x.c.name}: ${f.text}`, href: `/clients/${x.c.id}`, bad: true, why: f.reason ?? f.text }))),
    ...(t.overdue ? [{ t: `${pl(t.overdue, ["задача", "задачі", "задач"])} прострочено`, href: "/tasks?view=overdue", why: "Прострочені задачі" }] : []),
    ...(confirms.length ? [{ t: `Підтверди: ${confirms.length}`, href: "#confirm", why: "Джері знайшов у переписці — ✓ або ✕" }] : []),
  ].slice(0, 3);

  // Таблиця бізнесів (аудит 30.11): ліди Meta сьогодні/7 дн., ціна ліда, реклама, продажі клієнта (окремо від моїх грошей), мені оплачено, борг, програми
  const cm = moneyByClient(today.slice(0, 7));
  let incC = new Map<number, number>();
  try { incC = openIncidentsByClient(); } catch { /* до міграції 179 */ }
  const delta = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
  const pulse = active.map((c) => {
    const accs = accountsForClient(c.id), hasMeta = accs.length > 0;
    const td = hasMeta ? metaTotals(c.id, kyivDay(0), kyivDay(0)) : null;
    const synced = accs.map((a) => a.last_sync_at).filter(Boolean).sort()[0] ?? null;
    const w = hasMeta ? metaTotals(c.id, kyivDay(6), kyivDay(0)) : null, p = hasMeta ? metaTotals(c.id, kyivDay(13), kyivDay(7)) : null;
    const cpl = w && w.leads ? w.spend / w.leads : null, cplP = p && p.leads ? p.spend / p.leads : null;
    const leadsD = w && p ? delta(w.leads, p.leads) : null, cplD = cpl != null && cplP != null ? delta(cpl, cplP) : null;
    const st = getCrmLink(c.id) ? crmStats(c.id, since30) : null;
    return {
      id: c.id, name: c.name, today: td ? td.leads : null, synced, leads: w ? w.leads : null, leadsD, cpl: cpl != null ? money(cpl) : null, cplD,
      leadsTone: leadsD != null && leadsD <= -20 ? "bad" : leadsD != null && leadsD >= 20 ? "ok" : "",
      cplTone: cplD != null && cplD >= 20 ? "bad" : cplD != null && cplD <= -15 ? "ok" : "",
      sales: st ? st.sales : null, main: mainMetricBrief(c.id), spend: w ? w.spend : null, hasMeta,
      received: cm.get(c.id)?.received ?? 0, debt: cm.get(c.id)?.debt ?? 0, inc: incC.get(c.id) ?? 0,
    };
  });
  const sum = (k: "today" | "leads" | "spend") => pulse.some((r) => r[k] != null) ? pulse.reduce((a, r) => a + (r[k] ?? 0), 0) : null;
  const totLeads = sum("leads"), totSpend = sum("spend");
  let spentMonth = 0;
  try { spentMonth = expensesByCurrency(today.slice(0, 7))[currency()] ?? 0; } catch { /* до міграції 180 */ }

  const todayLeads = sum("today");
  const oldest = pulse.map((r) => r.synced).filter((x): x is string => !!x).sort()[0] ?? null;

  // Одне речення про головне
  const brief = [
    t.overdue ? `${t.overdue} прострочено` : null,
    t.today ? `${t.today} на сьогодні` : "на сьогодні задач нема",
    m.overdue ? `борг ${money(m.overdue)}` : null,
    attention.length ? `${attention.length} клієнтів потребують уваги` : null,
  ].filter(Boolean).join(" · ");

  return (
    <div className="dash">
      <header className="dash-head">
        <div>
          <div className="kicker">{now.toLocaleDateString("uk-UA", { weekday: "long", day: "numeric", month: "long" })}</div>
          <h1>{greeting(now.getHours())}, Саша</h1>
        </div>
        <div className="dash-right">
          {now3.length ? (
            <div className="dash-now" aria-label="Зараз важливо">
              <span className="dash-now-h">Зараз важливо</span>
              {now3.map((x, i) => <Link key={i} href={x.href} className={`dash-now-i${x.bad ? " bad" : ""}`} title={x.why}><b>{i + 1}</b> {x.t}</Link>)}
            </div>
          ) : <div className="dash-brief">{brief} · усе чисто</div>}
          {orgFocus && <Link href="/kb" className="dash-focus" title="Розвиток → Головне зараз"><Icon name="compass" size={15} /> {orgFocus}</Link>}
        </div>
      </header>

      {/* Бізнеси: 0–1 хв ранкового огляду — по рядку на клієнта, внизу разом. Рядок → клієнт */}
      <section className="panel biz" aria-label="Бізнеси">
        <div className="biz-row biz-h">
          <span>Бізнес</span><span title="Ліди Meta за сьогодні (Київ). Заявки з реклами, не унікальні контакти CRM">Ліди сьогодні</span><span>Ліди 7 дн.</span><span>Ціна ліда</span>
          <span title="Витрата на рекламу Meta за 7 днів">Реклама 7 дн.</span><span title="Продажі в CRM клієнта за 30 днів — це гроші клієнта, не твої">Продажі клієнта</span>
          <span title="Скільки клієнт заплатив тобі цього місяця">Мені оплачено</span><span>Борг</span><span title="Відкриті проблеми в програмах клієнта">Програми</span><span>Оновлено</span>
        </div>
        {pulse.map((r) => (
          <Link key={r.id} href={`/clients/${r.id}`} className="biz-row">
            <b className="biz-name" title={r.main?.title}>{r.name}{r.main && <small className={r.main.tone}> ★ {r.main.text}</small>}</b>
            <span data-l="сьогодні" className="biz-n">{r.today ?? <i title="Рекламний кабінет не привʼязаний">—</i>}</span>
            <span data-l="ліди 7 дн." className={`biz-n ${r.leadsTone}`}>{r.leads ?? "—"}{r.leadsD != null && <em>{r.leadsD > 0 ? "↑" : r.leadsD < 0 ? "↓" : ""}{Math.abs(r.leadsD)}%</em>}</span>
            <span data-l="ціна ліда" className={`biz-n ${r.cplTone}`}>{r.cpl ?? "—"}{r.cplD != null && <em>{r.cplD > 0 ? "↑" : r.cplD < 0 ? "↓" : ""}{Math.abs(r.cplD)}%</em>}</span>
            <span data-l="реклама 7 дн." className="biz-n">{r.spend != null ? money(r.spend) : "—"}</span>
            <span data-l="продажі клієнта" className="biz-n">{r.sales ?? <i title="CRM не підключена">—</i>}{r.sales != null && <em>30 дн.</em>}</span>
            <span data-l="мені оплачено" className={`biz-n${r.received ? " ok" : ""}`}>{r.received ? money(r.received) : "—"}</span>
            <span data-l="борг" className={`biz-n${r.debt ? " bad" : ""}`}>{r.debt ? money(r.debt) : "—"}</span>
            <span data-l="програми" className={`biz-n${r.inc ? " bad" : ""}`}>{r.inc ? `${r.inc} пробл.` : "ок"}</span>
            <span data-l="оновлено" className="biz-n biz-dim">{r.synced ? syncLabel(r.synced) : r.hasMeta ? "ще не було" : "без Meta"}</span>
          </Link>
        ))}
        {pulse.length > 1 && (
          <div className="biz-row biz-t">
            <b>Разом</b><span className="biz-n">{todayLeads ?? "—"}</span><span className="biz-n">{totLeads ?? "—"}</span>
            <span className="biz-n">{totLeads && totSpend ? money(totSpend / totLeads) : "—"}</span><span className="biz-n">{totSpend != null ? money(totSpend) : "—"}</span><span className="biz-n biz-dim">не сумую</span>
            <span className="biz-n ok">{money(m.received)}</span><span className={`biz-n${m.overdue ? " bad" : ""}`}>{m.overdue ? money(m.overdue) : "—"}</span>
            <span className={`biz-n${broken.some((b) => b.n) ? " bad" : ""}`}>{broken.reduce((a, b) => a + b.n, 0) || "ок"}</span><span className="biz-n biz-dim">{oldest ? syncLabel(oldest) : ""}</span>
          </div>
        )}
        {!pulse.length && <p className="mono" style={{ padding: "0.75rem 1.125rem", margin: 0 }}>Активних клієнтів ще нема.</p>}
      </section>

      <section className="dash-grid">
        {/* Колонка 1: що робити зараз */}
        <div className="panel panel-tall">
          <div className="panel-head">
            <h2>Фокус на сьогодні</h2>
            <span className="mono">{t.today + t.overdue}{t.overdue ? ` · ${t.overdue} простр.` : ""}</span>
            <Link href="/tasks">всі задачі →</Link>
          </div>
          <div className="panel-body">
            {focus.length ? <div className="list flat">{focus.map((x) => <TaskItem key={x.id} t={x} />)}</div>
              : <div className="panel-empty"><b>Все чисто</b><span>На сьогодні нічого. Подивись план тижня.</span></div>}
          </div>
        </div>

        {/* Колонка 2: тиждень і гроші */}
        <div className="panel-stack">
          {/* Мої гроші за місяць: отримано − витрачено = чистими; борг окремо. Продажі клієнтів сюди не входять */}
          <Link href="/money" className="panel money-mini">
            <div className="panel-head"><h2>Мої гроші · {monthName}</h2><span className="mono">→ Гроші</span></div>
            <div className="money-mini-g">
              <span><small>отримано</small><b className="ok">{money(m.received)}</b></span>
              <span><small>витрачено</small><b>{money(spentMonth)}</b></span>
              <span title={spentMonth ? "" : "Витрат за місяць не записано — дані неповні"}><small>чистими{spentMonth ? "" : " · неповні"}</small><b>{money(m.received - spentMonth)}</b></span>
              <span><small>борг</small><b className={m.overdue ? "bad" : ""}>{money(m.overdue)}</b></span>
            </div>
          </Link>
          <div className="panel panel-grow">
            <div className="panel-head"><h2>Отримано по місяцях</h2><span className="mono">{money(byMonth.reduce((s, x) => s + x.total, 0))} за 6 міс.</span></div>
            {byMonth.every((x) => !x.total) ? <p className="mono" style={{ margin: 0, padding: "0.75rem 1.125rem" }}>Оплат ще не записано. Записуй одним натиском: «💸 Оплатив» у ранковому зведенні в Telegram або скажи Джері «Аква Віта заплатила 450».</p> : <div className="vbars money">
              {byMonth.map((x, i) => (
                <Link key={x.month} href="/money" className={`vb ${i === byMonth.length - 1 ? "on" : ""}`} title={`${monthLabel(x.month)}: ${money(x.total)}`}>
                  <span className="vb-n">{x.total ? money(x.total) : ""}</span>
                  <span className="vb-col"><i style={{ height: `${(x.total / monthMax) * 100}%` }} /></span>
                  <span className="vb-l">{monthLabel(x.month)}</span>
                </Link>
              ))}
            </div>}
          </div>
        </div>

        {/* Колонка 3: увага */}
        <div className="panel-stack">
          <div className="panel panel-grow">
            <div className="panel-head"><h2>Потребують уваги</h2><span className="mono">{attention.length + broken.length}</span></div>
            <div className="panel-body">
              {broken.length > 0 && (
                <div className="list flat">
                  {broken.map((b) => (
                    <Link key={b.id} href={b.n > 0 ? "/errors" : `/products/${b.id}?v=requests`} className="row">
                      <div className="row-main">
                        <div className="row-title"><Icon name="box" size={14} /> {b.name}</div>
                        <div className="meta">{b.rq > 0 && <span className="tag warn">правок: {b.rq}</span>}{b.n > 0 && <span className="tag bad">проблем: {b.n}</span>}{b.clients && <span className="tag">{b.clients}</span>}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
              {debts.length > 0 && (
                <div className="cf-list">
                  <div className="cf-h" title="Прострочені оплати. «Нагадування» — чернетка за шаблоном «Оплата»: копіюєш або собі в Telegram; клієнту само нічого не йде"><Icon name="wallet" size={14} /> Борги <span className="muted">{pl(debts.length, ["оплата", "оплати", "оплат"])}</span></div>
                  {debts.slice(0, 5).map((p) => (
                    <div key={p.id} className="cf-row">
                      <div className="cf-main">
                        <div><Link href={`/clients/${p.client_id}?tab=money`}>{p.client_name}</Link>: <b>{money(p.amount)}</b></div>
                        <div className="cf-ev">прострочено {pl(p.days, ["день", "дні", "днів"])}{p.note ? ` · ${p.note}` : ""}</div>
                      </div>
                      <DebtRemind clientId={p.client_id} clientName={p.client_name} note={`Нагадати про оплату ${money(p.amount)} — мала бути ${p.due_date.split("-").reverse().join(".")} (${pl(p.days, ["день", "дні", "днів"])} тому)${p.note ? `, ${p.note}` : ""}. Ввічливо, без тиску.`} />
                    </div>
                  ))}
                  {debts.length > 5 && <Link href="/money" className="cf-ev">ще {debts.length - 5} → Гроші</Link>}
                </div>
              )}
              {confirms.length > 0 && (
                <div id="confirm" className="cf-list">
                  <div className="cf-h" title="Джері звірив задачі з перепискою груп. ✓ — система зробить, ✕ — відкинути"><Icon name="check" size={14} /> Підтверди <span className="muted">{confirms.length}</span></div>
                  {confirms.slice(0, 6).map((q) => (
                    <div key={q.id} className="cf-row">
                      <div className="cf-main">
                        <div><span className={`tag ${q.kind === "task_new" ? "warn" : q.kind === "task_done" ? "ok" : ""}`}>{CONFIRM_UA[q.kind]}</span> <Link href={`/clients/${q.client_id}`}>{q.client_name}</Link>: {q.title}</div>
                        {q.evidence && <div className="cf-ev">{q.evidence}</div>}
                      </div>
                      <form action={confirmDecide} className="cf-btns">
                        <input type="hidden" name="id" value={q.id} />
                        <button name="op" value="ok" className="small" title={q.kind === "task_done" ? "Закрити задачу + в історію" : q.kind === "task_new" ? "Створити задачу" : "Записати в історію"}>✓</button>
                        <button name="op" value="skip" className="ghost small" title="Не те — відкинути">✕</button>
                      </form>
                    </div>
                  ))}
                  {confirms.length > 6 && <div className="cf-ev">ще {confirms.length - 6} — спитай Джері «що в черзі Підтверди?»</div>}
                </div>
              )}
              {attention.length ? (
                <div className="list flat">
                  {attention.map(({ c, flags }) => (
                    <div key={c.id} className="row att-row">
                      <Link href={`/clients/${c.id}`} className="row-main">
                        <div className="row-title">{c.name}</div>
                        <div className="meta">
                          {(() => { const ns = mainMetricBrief(c.id); return ns ? <span className={`tag ${ns.tone}`} title={ns.title}>★ {ns.text}</span> : null; })()}
                          {flags.map((f) => <span key={f.text} className={`tag ${f.level}`} title={f.reason}>{f.text}</span>)}
                        </div>
                      </Link>
                      <form action={taskFromFlag}>
                        <input type="hidden" name="client_id" value={c.id} />
                        <input type="hidden" name="text" value={flags[0].text} />
                        <input type="hidden" name="reason" value={flags.map((f) => `- ${f.text}${f.reason ? ` — ${f.reason}` : ""}`).join("\n")} />
                        <input type="hidden" name="level" value={flags[0].level} />
                        <button className="ghost small att-task" title={`Створити задачу: «${flags[0].text}»`}>+ задача</button>
                      </form>
                    </div>
                  ))}
                </div>
              ) : broken.length ? null : clients.length ? (
                <div className="panel-empty"><b>Усе під контролем</b><span>Нема прострочок, боргів і клієнтів без руху.</span></div>
              ) : (
                <div className="panel-empty row-empty"><span>Клієнтів ще нема</span><Link href="/clients/new" className="btn small">+ Перший клієнт</Link></div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
