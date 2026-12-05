import { notFound } from "next/navigation";
import { getClientRow } from "@/lib/repo/clients";
import { clientSpend, spendPeriod } from "@/lib/repo/clientSpend";
import SpendReportView from "../SpendReportView";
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
  return (
    <div className="stack" style={{ gap: "1rem" }}>
      <div className="no-print"><PrintButton /></div>
      <SpendReportView name={c.name ?? ""} from={from} to={to} rows={rows} copy={false} />
    </div>
  );
}
