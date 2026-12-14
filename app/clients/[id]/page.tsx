import LogoMark from "@/components/LogoMark";
import { logoSrc } from "@/lib/repo/logos";
import Link from "next/link";
import Pop from "@/components/Pop";
import Icon from "@/components/Icon";
import TabsScroll from "./TabsScroll";
import { notFound, redirect } from "next/navigation";
import { restoreClientAction, saveNextStep } from "@/app/actions";
import { money } from "@/lib/config";
import { fmtDate } from "@/lib/dates";
import { STAGE_LABEL, STATUS_LABEL, STATUS_TAG } from "@/lib/labels";
import { accountsForClient, kyivDay, totals } from "@/lib/repo/meta";
import { clientFlags, getClientRow, TRASH_DAYS } from "@/lib/repo/clients";
import { mainMetricBrief } from "@/lib/repo/metrics";
import { listPayments } from "@/lib/repo/payments";
import { listServices } from "@/lib/repo/services";
import { SERVICES, type ServiceType } from "@/lib/services";
import FilesTab from "./FilesTab";
import AccessTab from "./AccessTab";
import MailTab from "./MailTab";
import TelegramTab from "./TelegramTab";
import { googleConnected } from "@/lib/google";
import Overview from "./Overview";
import StrategyTab from "./strategy/StrategyTab";
import SalesTab from "./SalesTab";
import MeetingNote from "@/components/MeetingNote";
import BrandTab from "./BrandTab";
import CompetitorsTab from "./CompetitorsTab";
import AuditTab from "./AuditTab";
import ContentTab from "./ContentTab";
import SetupTab from "./SetupTab";
import { clientSections, enableClientTab } from "./sections";
import ServiceTab from "./ServiceTab";
import { HistoryTab, MaterialsTab, MoneyTab, PlaybooksTab, TasksTab } from "./tabs";


export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; new?: string; m?: string; err?: string; sent?: string; edit?: string; saved?: string; q?: string; n?: string; mv?: string; sv?: string; p?: string; sp?: string; pulled?: string; c?: string; lv?: string; cmp?: string; sel?: string; form?: string; mp?: string; cv?: string; cm?: string; ak?: string; pf?: string; pt?: string; rep?: string; s?: string | string[] }> }) {
  const id = Number((await params).id);
  const c = getClientRow(id);
  if (!c) notFound();
  const sp = await searchParams;
  // Студія креативів переїхала в конструктор кампаній (Meta Ads → Кампанії): креатив тепер частина оголошення
  if (sp.tab === "creatives") redirect(`/clients/${id}?tab=meta_ads&mv=campaigns`);
  const services = listServices(id);
  const google = googleConnected();
  const tabs = clientSections(c, services);
  const tab = tabs.find((t) => t.k === sp.tab)?.k ?? "overview";
  // «+ Розділ»: відкрили схований розділ з add=1 — тепер він завжди в меню клієнта
  if ((sp as { add?: string }).add === "1" && tabs.find((t) => t.k === tab)?.hidden) enableClientTab(id, tab);
  const shown = tabs.filter((t) => !t.hidden || t.k === tab), more = tabs.filter((t) => t.hidden && t.k !== tab);
  const service = services.find((s) => s.type === tab);
  const flags = clientFlags(c);
  const today = kyivDay(0);
  const ns = mainMetricBrief(id);
  const payments = listPayments({ clientId: id });
  const paidTotal = payments.filter((p) => p.paid_at).reduce((s, p) => s + p.amount, 0);
  // ціна ліда за 7 днів — з Meta (ручні періоди більше не ведемо)
  const metaAcc = accountsForClient(id);
  const w7 = metaAcc.length ? totals(id, kyivDay(6), kyivDay(0)) : null;
  const cplText = w7?.leads ? `${(w7.spend / w7.leads).toLocaleString("uk-UA", { maximumFractionDigits: 2 })} ${metaAcc[0].currency}` : null;
  const subtitle = [c.owner_name, c.niche, c.city].filter(Boolean).join(" · ");

  return (
    <>
      {/* Повна шапка з цифрами — тільки на «Огляді»; на інших вкладках компактний рядок, решта місця під роботу */}
      {tab !== "overview" ? (
        <div className="hub-compact phone-only">
          <Link href={`/clients/${id}`} className="hub-compact-name" scroll={false}>
            <span className="kicker">Клієнт</span>
            <b>{c.name}</b>
          </Link>
          <span className={`tag ${STATUS_TAG[c.status]}`}>{STATUS_LABEL[c.status]}</span>
          <MeetingNote clientId={id} clientName={c.name} className="btn ghost small" />
        </div>
      ) : (
      <div className="hub-head">
        <div className="hub-top">
          <div className="ent-head" style={{ minWidth: 0 }}>
            <LogoMark kind="client" id={id} name={c.name} src={logoSrc("client", id)} size={52} editable />
            <div style={{ minWidth: 0 }}>
            <div className="kicker"><Link href="/clients">Клієнти</Link></div>
            <h1>{c.name}</h1>
            {subtitle && <div className="hub-sub">{subtitle}</div>}
            <div className="meta">
              <span className={`tag ${STATUS_TAG[c.status]}`}>{STATUS_LABEL[c.status]}{c.status === "lead" ? ` · ${STAGE_LABEL[c.stage]}` : ""}</span>
              {services.filter((s) => s.status === "active").map((s) => <Link key={s.type} href={`/clients/${id}?tab=${s.type}`} className="tag accent hub-svc">{SERVICES[s.type as ServiceType].short}</Link>)}
              {ns && <span className={`tag ${ns.tone === "bad" ? "bad" : ns.tone === "ok" ? "ok" : ""} ns-tag`} title={ns.title}>★ {ns.text}</span>}
              {flags.map((f, i) => <span key={f.text} className={`tag ${f.level}${i >= 2 ? " hub-more" : ""}`} title={f.reason}>{f.text}</span>)}
              {flags.length > 2 && <span className="tag phone-only" title={flags.slice(2).map((f) => f.text).join("\n")}>+{flags.length - 2}</span>}
            </div>
            </div>
          </div>
          <div className="hub-actions">
            <span className="phone-only"><MeetingNote clientId={id} clientName={c.name} /></span>
            {c.drive_url && <a href={c.drive_url} target="_blank" rel="noreferrer" className="btn ghost">Диск ↗</a>}
            <Link href={`/clients/${id}/edit`} className="btn ghost">Редагувати</Link>
          </div>
        </div>

        {c.deleted_at && (
          <form action={restoreClientAction} className="callout inline" style={{ borderColor: "var(--bad)", flexWrap: "wrap" }}>
            <input type="hidden" name="id" value={id} />
            <span>🗑 Клієнт у кошику з {c.deleted_at.slice(0, 10).split("-").reverse().join(".")} — видалиться сам через {TRASH_DAYS} днів.</span>
            <button className="small">Повернути</button>
          </form>
        )}
        <Pop className="pop-card ns-pill" title="Наступний крок" closeOnSubmit trigger={
          <>
            <span className="ns-pill-k">Далі</span>
            <span className="ns-pill-t">{c.next_step || "що робимо далі з клієнтом? — натисни"}</span>
            {c.next_step_at && <span className={`tag ${c.next_step_at < today ? "bad" : ""}`}>до {c.next_step_at.slice(8, 10)}.{c.next_step_at.slice(5, 7)}</span>}
          </>
        }>
          <form action={saveNextStep} className="stack" style={{ gap: "0.5rem" }}>
            <input type="hidden" name="id" value={id} />
            <textarea name="next_step" defaultValue={c.next_step} rows={3} placeholder="Що робимо далі з цим клієнтом?" aria-label="Наступний крок" />
            <label className="mono">До якої дати <input name="next_step_at" type="date" defaultValue={c.next_step_at ?? ""} /></label>
            <div><button className="small">Зберегти</button></div>
          </form>
        </Pop>

      </div>
      )}

      {/* На телефоні — вкладки; на компʼютері навігація в лівій панелі (ClientNav) */}
      <nav className="subnav hub-tabs phone-only">
        {shown.filter((t) => !t.more || t.k === tab).map((t) => (
          <Link key={t.k} href={`/clients/${id}?tab=${t.k}`} className={`${t.k === tab ? "on" : ""} ${t.svc ? "svc" : ""}`} scroll={false}>
            {t.k === "setup" ? "Налаштування" : t.svc ? SERVICES[t.k as ServiceType].short : t.label}{t.badge ? <b>{t.badge}</b> : null}
          </Link>
        ))}
        <Pop className="pop-trigger pop-inline tab-all" title="Розділи клієнта" closeOnSubmit trigger={<Icon name="grid" size={18} />}>
          <div className="sec-grid">
            {shown.map((t) => (
              <Link key={t.k} href={t.k === "overview" ? `/clients/${id}` : `/clients/${id}?tab=${t.k}`} scroll={false} className={t.k === tab ? "on" : ""}>
                <Icon name={t.ico} size={20} /><span>{t.k === "setup" ? "Налаштування" : t.label}</span>{t.badge ? <b>{t.badge}</b> : null}
              </Link>
            ))}
          </div>
          {more.length > 0 && <>
            <div className="mono" style={{ margin: "0.75rem 0 0.5rem" }}>Сховані (ще без даних) — відкриєш, і розділ лишиться в меню:</div>
            <div className="sec-grid dim">{more.map((m) => <Link key={m.k} href={`/clients/${id}?tab=${m.k}&add=1`} scroll={false}><Icon name={m.ico} size={20} /><span>{m.label}</span></Link>)}</div>
          </>}
        </Pop>
      </nav>
      <TabsScroll tab={tab} />
      {tab !== "overview" && <h1 className="desk-only section-title">{tabs.find((t) => t.k === tab)?.label}</h1>}

      {tab === "overview" && <Overview c={c} services={services} paidTotal={paidTotal} isNew={sp.new === "1"} cplText={cplText} />}
      {tab === "sales" && <SalesTab clientId={id} sp={sp.sp} err={sp.err} pulled={sp.pulled} />}
      {tab === "audit" && <AuditTab clientId={id} />}
      {tab === "brand" && <BrandTab clientId={id} />}
      {tab === "content" && <ContentTab clientId={id} cv={sp.cv} cm={sp.cm} ak={sp.ak} />}
      {tab === "competitors" && <CompetitorsTab clientId={id} sel={sp.c} lv={sp.lv} />}
      {tab === "strategy" && <StrategyTab clientId={id} sv={sp.sv} p={sp.p} />}
      {tab === "setup" && <SetupTab c={c} services={services} />}
      {service && <ServiceTab clientId={id} service={service} edit={sp.edit === "1"} saved={sp.saved === "1"} mv={sp.mv} err={sp.err} cmp={sp.cmp} sel={sp.sel} form={sp.form} mp={sp.mp} />}
      {tab === "tasks" && <TasksTab id={id} />}
      {tab === "history" && <HistoryTab id={id} />}
      {tab === "money" && <MoneyTab id={id} fee={c.fee_monthly} payDay={c.pay_day} paidTotal={paidTotal} />}
      {tab === "access" && <AccessTab clientId={id} err={sp.err} pf={sp.pf} pt={sp.pt} rep={sp.rep} sel={sp.s} />}
      {tab === "files" && <FilesTab clientId={id} driveUrl={c.drive_url} google={google} err={sp.err} />}
      {tab === "telegram" && <TelegramTab clientId={id} q={sp.q} n={sp.n} />}
      {tab === "mail" && <MailTab clientId={id} email={c.email} open={sp.m} err={sp.err} sent={sp.sent === "1"} />}
      {tab === "materials" && <MaterialsTab id={id} />}
      {tab === "playbooks" && <PlaybooksTab id={id} />}
    </>
  );
}
