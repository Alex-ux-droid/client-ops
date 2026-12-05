import { notFound } from "next/navigation";
import { getClientRow } from "@/lib/repo/clients";
import { SPEND_CAT, clientSpend, spendPeriod, totals, type SpendCat } from "@/lib/repo/clientSpend";
import { fmtDate } from "@/lib/dates";
import PrintButton from "./PrintButton";

// Звіт витрат клієнту для друку / «Зберегти як PDF»
export default async function SpendReport({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pf?: string; pt?: string }> }) {
  const id = Number((await params).id);
  const c = getClientRow(id) as { name?: string } | undefined;
  if (!c) notFound();
  const sp = await searchParams;
  const { from, to } = spendPeriod(sp.pf, sp.pt);
  const rows = clientSpend(id, from, to);
  const t = totals(rows);
  const money = (m: Record<string, number>) => Object.entries(m).map(([cur, v]) => `${v.toLocaleString("uk-UA", { maximumFractionDigits: 2 })} ${cur}`).join(" + ") || "0";
  return (
    <div className="spend-print">
      <div className="no-print" style={{ marginBottom: "1rem" }}><PrintButton /></div>
      <h1>Звіт про витрати</h1>
      <p className="spend-print-sub">{c.name} · {fmtDate(from)} – {fmtDate(to)}</p>
      {(Object.keys(SPEND_CAT) as SpendCat[]).filter((k) => rows.some((r) => r.cat === k)).map((k) => {
        const rs = rows.filter((r) => r.cat === k);
        return (
          <section key={k}>
            <h2>{SPEND_CAT[k]} <span>{money(totals(rs))}</span></h2>
            <table><tbody>{rs.map((r, i) => <tr key={i}><td>{r.name}{r.note ? <small> · {r.note}</small> : null}{r.kind === "plan" ? <small> · за тарифом</small> : null}</td><td>{r.amount.toLocaleString("uk-UA", { maximumFractionDigits: 2 })} {r.currency}</td></tr>)}</tbody></table>
          </section>
        );
      })}
      <div className="spend-print-total"><span>Разом</span><b>{money(t)}</b></div>
      {!rows.length && <p>За цей період витрат нема.</p>}
    </div>
  );
}
