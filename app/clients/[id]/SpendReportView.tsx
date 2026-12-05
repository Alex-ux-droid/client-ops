import MdCopy from "@/components/MdCopy";
import { SPEND_CAT, reportText, totals, type SpendCat, type SpendRow } from "@/lib/repo/clientSpend";
import { fmtDate } from "@/lib/dates";

const money = (m: Record<string, number>) => Object.entries(m).map(([cur, v]) => `${v.toLocaleString("uk-UA", { maximumFractionDigits: 2 })} ${cur}`).join(" + ") || "0";

// Звіт витрат клієнту: по категоріях, кожен рядок — за що й коли платили; Meta — по кампаніях
export default function SpendReportView({ name, from, to, rows, copy = true }: { name: string; from: string; to: string; rows: SpendRow[]; copy?: boolean }) {
  return (
    <div className="spend-print">
      <h1>Звіт про витрати</h1>
      <p className="spend-print-sub">{name} · {fmtDate(from)} – {fmtDate(to)}</p>
      {(Object.keys(SPEND_CAT) as SpendCat[]).filter((k) => rows.some((r) => r.cat === k)).map((k) => {
        const rs = rows.filter((r) => r.cat === k);
        return (
          <section key={k}>
            <h2>{SPEND_CAT[k]} <span>{money(totals(rs))}</span></h2>
            <table><tbody>{rs.flatMap((r, i) => [
              <tr key={i}><td><b>{r.name}</b>{r.note ? <small> · {r.note}</small> : null}{r.kind === "plan" ? <small> · за тарифом, оплату не відмічено</small> : null}</td><td><b>{r.amount.toLocaleString("uk-UA", { maximumFractionDigits: 2 })} {r.currency}</b></td></tr>,
              ...(r.items ?? []).map((it, j) => <tr key={`${i}-${j}`} className="spend-sub"><td>{it.label}{it.extra ? <small> · {it.extra}</small> : null}</td><td>{it.amount.toLocaleString("uk-UA", { maximumFractionDigits: 2 })} {r.currency}</td></tr>),
            ])}</tbody></table>
          </section>
        );
      })}
      <div className="spend-print-total"><span>Разом</span><b>{money(totals(rows))}</b></div>
      {!rows.length && <p>За цей період витрат нема.</p>}
      {copy && <div className="no-print" style={{ marginTop: "1.25rem" }}><MdCopy label="Текст для месенджера" text={reportText(name, from, to, rows)} /></div>}
    </div>
  );
}
