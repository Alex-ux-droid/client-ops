import { notFound } from "next/navigation";
import { getClientRow } from "@/lib/repo/clients";
import { SPEND_CAT, clientSpend, reportText, spendPeriod, totals, type SpendCat } from "@/lib/repo/clientSpend";
import MdCopy from "@/components/MdCopy";
import { fmtDate } from "@/lib/dates";
import PrintButton from "./PrintButton";

// Звіт витрат клієнту для друку / «Зберегти як PDF»
export default async function SpendReport({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pf?: string; pt?: string; s?: string | string[] }> }) {
  const id = Number((await params).id);
  const c = getClientRow(id) as { name?: string } | undefined;
  if (!c) notFound();
  const sp = await searchParams;
  const { from, to } = spendPeriod(sp.pf, sp.pt);
  const only = sp.s ? (Array.isArray(sp.s) ? sp.s : [sp.s]) : undefined;
  const rows = clientSpend(id, from, to, only);
  const t = totals(rows);
  const money = (m: Record<string, number>) => Object.entries(m).map(([cur, v]) => `${v.toLocaleString("uk-UA", { maximumFractionDigits: 2 })} ${cur}`).join(" + ") || "0";
  return (
    <div className="spend-print">
      <div className="no-print stack" style={{ marginBottom: "1.5rem", gap: "0.75rem" }}><div className="inline"><PrintButton /><span className="mono">або скопіюй текст у месенджер:</span></div><MdCopy label="Текст для клієнта" text={reportText(c.name ?? "", from, to, rows)} /></div>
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
