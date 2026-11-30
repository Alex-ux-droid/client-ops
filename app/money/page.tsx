import Link from "next/link";
import DataTable from "@/components/DataTable";
import { makeMonthInvoices, removeExpense, saveExpense, savePayment } from "@/app/actions";
import PaymentRow from "@/components/PaymentRow";
import { CURRENCIES, currency, money } from "@/lib/config";
import { fmtDate, ymd } from "@/lib/dates";
import { monthLabel } from "@/lib/labels";
import { listClients } from "@/lib/repo/clients";
import { myPaidServices } from "@/lib/repo/access";
import { curSign, EXPENSE_CAT, expensesByCurrency, listExpenses, spentByMonth } from "@/lib/repo/expenses";
import { listPayments, moneySummary, receivedByMonth } from "@/lib/repo/payments";

// Гроші за аудитом 30.11: отримано (дата оплати) − витрачено (дата списання) = чистими, в одній валюті.
// Борг — прострочені, «ще очікую» — окремо (прогноз). Продажі клієнтів із CRM сюди не входять.
const fmt = (v: number, cur: string) => { const s = (Math.round(v * 100) / 100).toLocaleString("uk-UA", { maximumFractionDigits: 2 }); return cur === "$" || cur === "€" ? `${cur}${s}` : `${s} ${cur}`; };

export default function MoneyPage() {
  const month = ymd().slice(0, 7), cur = currency();
  const m = moneySummary(month);
  const open = listPayments({ open: true });
  const paid = listPayments({ month }).filter((p) => p.paid_at);
  const clients = listClients().filter((c) => c.status !== "archived");
  const payers = clients.filter((c) => c.status === "active" && c.fee_monthly > 0);
  const byMonth = receivedByMonth(12);
  const spentM = spentByMonth(byMonth.map((x) => x.month), cur);
  const monthMax = Math.max(1, ...byMonth.map((x) => Math.max(x.total, spentM.get(x.month) ?? 0)));
  const exp = listExpenses(month), spent = expensesByCurrency(month);
  const spentMain = spent[cur] ?? 0;
  const otherCur = Object.entries(spent).filter(([c]) => c !== cur);
  const mySvc = myPaidServices();
  const svcByCur = mySvc.reduce<Record<string, number>>((a, s) => { const c = curSign(s.currency); a[c] = Math.round(((a[c] ?? 0) + s.monthly) * 100) / 100; return a; }, {});
  const net = m.received - spentMain;

  return (
    <>
      <div className="head">
        <div><div className="kicker">{new Date().toLocaleDateString("uk-UA", { month: "long", year: "numeric" })}</div><h1>Гроші</h1></div>
        <form action={makeMonthInvoices}>
          <input type="hidden" name="month" value={month} />
          <button className="ghost" title="Створити очікувані оплати для всіх активних клієнтів з щомісячною оплатою">Рахунки на місяць</button>
        </form>
      </div>

      <div className="stats five">
        <div className="stat" style={{ "--c": "var(--ok)" } as React.CSSProperties} title="Оплати клієнтів, отримані цього місяця (за датою оплати)"><div className="n">{money(m.received)}</div><div className="l">Отримано</div></div>
        <div className="stat" title="Твої витрати цього місяця (за датою списання)"><div className="n">{money(spentMain)}</div><div className="l">Витрачено{otherCur.length ? ` · ще ${otherCur.map(([c, v]) => fmt(v, c)).join(", ")}` : ""}</div></div>
        <div className="stat" style={{ "--c": exp.length ? (net >= 0 ? "var(--ok)" : "var(--bad)") : undefined } as React.CSSProperties} title="Отримано мінус витрачено в одній валюті"><div className="n">{money(net)}</div><div className="l">Чистими{exp.length ? "" : <> · <b className="warn-text">дані неповні</b>: витрат не записано</>}</div></div>
        <div className="stat" style={{ "--c": m.overdue ? "var(--bad)" : undefined } as React.CSSProperties} title="Залишок прострочених оплат"><div className="n">{money(m.overdue)}</div><div className="l">Борг{m.overdueCount ? ` · ${m.overdueCount} опл.` : ""}</div></div>
        <div className="stat" style={{ "--c": "var(--link)" } as React.CSSProperties} title="Прогноз: рахунки цього місяця, строк яких ще не настав"><div className="n">{money(m.expected)}</div><div className="l">Ще очікую</div></div>
      </div>
      <p className="mono" style={{ marginTop: "0.5rem" }}>За договорами: {money(m.mrr)} на місяць (сума абонплат, не отримані гроші). Продажі клієнтів із CRM сюди не входять — це гроші клієнта, не твої.</p>

      <div className="split section">
        <div>
          <h2 style={{ marginBottom: 10 }}>Чекаю оплати</h2>
          <div className="list">
            {open.length ? open.map((p) => <PaymentRow key={p.id} p={p} />) : <div className="empty">Ніхто нічого не винен. Натисни «Рахунки на місяць», щоб створити очікувані оплати.</div>}
          </div>

          <h2 style={{ margin: "24px 0 10px" }}>Отримано цього місяця</h2>
          <div className="list">
            {paid.length ? paid.map((p) => <PaymentRow key={p.id} p={p} />) : <div className="empty">Поки нічого.</div>}
          </div>

          <h2 style={{ margin: "24px 0 10px" }}>Витрачено цього місяця</h2>
          <div className="list">
            {exp.length ? exp.map((e) => (
              <div key={e.id} className="row">
                <div className="row-main">
                  <div className="row-title">{fmt(e.amount, e.currency)} <span className="mono">· {e.note || EXPENSE_CAT[e.category]}</span></div>
                  <div className="meta">
                    <span className="tag">{fmtDate(e.spent_at)}</span><span className="tag">{EXPENSE_CAT[e.category]}</span>
                    {e.client_id && <Link href={`/clients/${e.client_id}?tab=money`} className="tag">{e.client_name}</Link>}
                  </div>
                </div>
                <form action={removeExpense}><input type="hidden" name="id" value={e.id} /><button className="ghost small" title="Видалити">✕</button></form>
              </div>
            )) : <div className="empty">Витрат не записано — «Чистими» поки неповні. Додай праворуч або скажи Джері: «витратив 30$ на Claude».</div>}
          </div>
        </div>

        <div>
          <h2 style={{ marginBottom: 10 }}>Додати оплату</h2>
          <form action={savePayment} className="card stack">
            <select name="client_id" required defaultValue="" aria-label="Клієнт">
              <option value="">Клієнт…</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <div className="inline">
              <input name="amount" inputMode="decimal" placeholder="Сума" required />
              <input type="date" name="due_date" defaultValue={ymd()} />
            </div>
            <label className="check-line"><input type="checkbox" name="paid" value="1" defaultChecked /> Вже отримав</label>
            <input name="note" placeholder="Коментар" />
            <button>Зберегти</button>
          </form>

          <h2 style={{ margin: "24px 0 10px" }}>Додати витрату</h2>
          <form action={saveExpense} className="card stack">
            <div className="inline">
              <input name="amount" inputMode="decimal" placeholder="Сума" required />
              <select name="currency" defaultValue={cur} aria-label="Валюта" style={{ width: "5rem" }}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
              <input type="date" name="spent_at" defaultValue={ymd()} aria-label="Коли списали" />
            </div>
            <div className="inline">
              <select name="category" defaultValue="services" aria-label="На що">{Object.entries(EXPENSE_CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <select name="client_id" defaultValue="" aria-label="Клієнт"><option value="">Загальне</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            </div>
            <input name="note" placeholder="На що (Claude, Hetzner, дизайнер…)" />
            <button>Зберегти</button>
          </form>

          {mySvc.length > 0 && (
            <>
              <h2 style={{ margin: "24px 0 10px" }}>Мої сервіси щомісяця</h2>
              <p className="mono" style={{ marginBottom: 8 }}>З «Сервіси й доступи», де платиш ти: ≈ {Object.entries(svcByCur).map(([c, v]) => fmt(v, c)).join(" + ")} на місяць. Це прогноз — коли спишеться, запиши витратою.</p>
              <div className="list">
                {mySvc.map((s) => (
                  <Link key={s.id} href={`/clients/${s.client_id}?tab=access`} className="row">
                    <div className="row-main">
                      <div className="row-title">{s.service} <span className="mono">· {fmt(s.monthly, curSign(s.currency))}/міс</span></div>
                      <div className="meta"><span className="tag">{s.client_name}</span>{s.next_pay && <span className="tag">оплата {fmtDate(s.next_pay)}</span>}</div>
                    </div>
                  </Link>
                ))}
              </div>
            </>
          )}

          <h2 style={{ margin: "24px 0 10px" }}>Хто скільки платить</h2>
          <DataTable id="money-payers" cols={[{ id: "c", label: "Клієнт", w: 220, pin: true }, { id: "fee", label: "Щомісяця", num: true, w: 130 }, { id: "day", label: "День", num: true, w: 90 }]}
            rows={payers.map((c) => ({ key: String(c.id), cells: { c: { v: c.name, href: `/clients/${c.id}?tab=money` }, fee: { v: c.fee_monthly, t: money(c.fee_monthly) }, day: c.pay_day } }))}
            empty="Вкажи щомісячну оплату в картці клієнта." />
        </div>
      </div>

      <div className="panel section">
        <div className="panel-head"><h2>Отримано і витрачено за 12 місяців</h2><span className="mono">отримано {money(byMonth.reduce((s, x) => s + x.total, 0))} · витрачено {money([...spentM.values()].reduce((a, b) => a + b, 0))}</span></div>
        <div className="vbars money" style={{ height: "13rem" }}>
          {byMonth.map((x, i) => {
            const sp = spentM.get(x.month) ?? 0;
            return (
              <div key={x.month} className={`vb ${i === byMonth.length - 1 ? "on" : ""}`} title={`${monthLabel(x.month)} ${x.month.slice(0, 4)}: отримано ${money(x.total)}, витрачено ${money(sp)}`}>
                <span className="vb-n">{x.total ? money(x.total) : "·"}</span>
                <span className="vb-col vb-pair"><i style={{ height: `${(x.total / monthMax) * 100}%` }} /><b style={{ height: `${(sp / monthMax) * 100}%` }} /></span>
                <span className="vb-l">{monthLabel(x.month)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
