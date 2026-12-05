import Link from "next/link";
import { Fragment } from "react";
import Pop from "@/components/Pop";
import { accessDeleteAction, accessLogAction, accessPayAction, accessSaveAction } from "@/app/actions";
import { ACCESS_OWNERS, ACCESS_PAYER, ACCESS_PERIOD, ACCESS_STATUS, accessLog, listAccess, monthlyCost, nextPayOf, PERIOD_MONTHS, type Access } from "@/lib/repo/access";
import { fmtDate } from "@/lib/dates";
import { BrandDot } from "@/components/Brand";
import SpendReportView from "./SpendReportView";
import { getClientRow } from "@/lib/repo/clients";
import { SPEND_CAT, clientSpend, metaAccounts, metaCampaigns, spendPeriod, spendPresets, totals, type SpendCat } from "@/lib/repo/clientSpend";

// Сервіси й доступи клієнта — мінімально: «+ Сервіс», що скоро платити, список; деталі, журнал і правка — по кліку.
// Паролів і повних номерів карт тут нема — система їх не приймає.
const today = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
const daysTo = (d: string) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today()}T12:00:00Z`)) / 864e5);
const sum = (m: Record<string, number>) => Object.entries(m).map(([c, v]) => `${v.toLocaleString("uk-UA")} ${c}`).join(" + ");
const price = (a: Access) => (a.period === "free" ? "безкоштовно" : a.cost != null ? `${a.cost.toLocaleString("uk-UA")} ${a.currency}${a.period === "month" ? "/міс" : a.period === "year" ? "/рік" : a.period === "quarter" ? "/3 міс" : " разово"}` : "");
const dueText = (d: number) => (d < 0 ? `прострочено ${-d} дн.` : d === 0 ? "сьогодні" : `через ${d} дн.`);

export default function AccessTab({ clientId, err, pf, pt, rep, sel }: { clientId: number; err?: string; pf?: string; pt?: string; rep?: string; sel?: string | string[] }) {
  const list = listAccess(clientId);
  const m = monthlyCost(list);
  const { from, to } = spendPeriod(pf, pt);
  const rows = clientSpend(clientId, from, to);
  const t = totals(rows);
  const cats = (Object.keys(SPEND_CAT) as SpendCat[]).filter((c) => rows.some((r) => r.cat === c));
  const spentOf = (key: string) => Object.entries(totals(rows.filter((r) => r.key === key))).map(([c, v]) => `${v.toLocaleString("uk-UA")} ${c}`).join(" + ");
  const planned = (key: string) => rows.some((r) => r.key === key && r.kind === "plan");
  const meta = metaAccounts(clientId);
  const total = [sum(m.client) && `клієнт ${sum(m.client)}`, sum(m.mine) && `мої ${sum(m.mine)}`].filter(Boolean).join(" · ");
  const picked = sel ? (Array.isArray(sel) ? sel : [sel]) : undefined;
  const name = getClientRow(clientId)?.name ?? "";
  const camps = metaCampaigns(clientId, from, to);
  const href = (f: string, t2: string) => `/clients/${clientId}?tab=access&pf=${f}&pt=${t2}`;
  const services = [...list].sort((x, y) => (x.status === "off" ? 1 : 0) - (y.status === "off" ? 1 : 0) || (nextPayOf(x) ?? "9").localeCompare(nextPayOf(y) ?? "9"));
  return (
    <div className="stack" style={{ gap: "0.875rem" }}>
      {err && <div className="mx-warn">{err}</div>}
      <div className="spend-head">
        <div className="spend-per">
          {spendPresets().map((p) => <a key={p.label} href={href(p.from, p.to)} className={`pill-btn${p.from === from && p.to === to ? " on" : ""}`}>{p.label}</a>)}
          <form className="spend-dates">
            <input type="hidden" name="tab" value="access" />
            <input type="date" name="pf" defaultValue={from} aria-label="З" /><span>–</span><input type="date" name="pt" defaultValue={to} aria-label="По" />
            <button className="ghost small">Показати</button>
          </form>
        </div>
        <span className="grow" />
        <Pop className="pop-trigger pop-inline" closeOnSubmit wide title="Новий сервіс" trigger={<span className="btn small ghost">+ Сервіс</span>}><ServiceForm clientId={clientId} /></Pop>
        <button className="small" form="spend-rep">Звіт клієнту</button>
      </div>
      <div className="spend-total">
        <div><span className="mono">Витрачено за {fmtDate(from)} – {fmtDate(to)}</span><b>{rows.length ? Object.entries(t).map(([c, v]) => `${v.toLocaleString("uk-UA")} ${c}`).join(" + ") : "0"}</b></div>
        {cats.map((c) => <div key={c}><span className="mono">{SPEND_CAT[c]}</span><b>{Object.entries(totals(rows.filter((r) => r.cat === c))).map(([cur, v]) => `${v.toLocaleString("uk-UA")} ${cur}`).join(" + ")}</b></div>)}
        {total && <div><span className="mono">Підписки на місяць</span><b style={{ fontSize: "0.9375rem" }}>{total}</b></div>}
      </div>

      <form id="spend-rep"><input type="hidden" name="tab" value="access" /><input type="hidden" name="pf" value={from} /><input type="hidden" name="pt" value={to} /><input type="hidden" name="rep" value="1" /></form>
      {rep && (
        <Pop defaultOpen wide className="pop-hidden" title="Звіт клієнту" trigger={<span />}>
          <div className="stack" style={{ gap: "0.75rem" }}>
            <SpendReportView name={name} from={from} to={to} rows={clientSpend(clientId, from, to, picked)} />
            <a className="btn small" href={`/clients/${clientId}/spend?pf=${from}&pt=${to}${(picked ?? []).map((k) => `&s=${k}`).join("")}`} target="_blank" rel="noreferrer">Друк / зберегти PDF ↗</a>
          </div>
        </Pop>
      )}
      <div className="svc-list">
        <div className="svc-line svc-cap-line" aria-hidden><span className="svc-chk" /><div className="svc-row svc-cap"><span /><span>Сервіс</span><span>Наступна оплата</span><span>Хто платить · карта · акаунт</span><span className="svc-price">Ціна</span><span className="svc-price">За період</span></div></div>
        {meta.length > 0 && (
          <div className="svc-line">
            <label className="svc-chk" title="У звіт"><input type="checkbox" name="s" value="meta" form="spend-rep" defaultChecked /></label>
            <Pop className="pop-trigger svc-row" wide title="Meta Ads" trigger={<>
              <BrandDot text="Meta" size={22} />
              <span className="svc-name"><b>Meta Ads</b><span className="mono">Реклама · {meta.map((x) => x.name || x.account_id).join(", ")}</span></span>
              <span className="svc-cell" data-l="Оплата"><span className="mono">списує сам кабінет</span></span>
              <span className="svc-cell svc-col" data-l="Платить"><span className="svc-payer client">Клієнт</span><span className="mono">карта в кабінеті Meta</span></span>
              <span className="svc-price"><span className="mono">за рекламу</span></span>
              <span className="svc-price svc-spent">{spentOf("meta") || "—"}</span>
            </>}>
              <div className="stack" style={{ gap: "0.75rem" }}>
                <p className="mono" style={{ margin: 0 }}>За {fmtDate(from)} – {fmtDate(to)} списано з карти в кабінеті: <b>{spentOf("meta") || "0"}</b>. Береться з кабінету автоматично.</p>
                {camps.length > 0 ? (
                  <div className="svc-hist">
                    {camps.map((c, i) => (
                      <div key={i} className="svc-hist-row">
                        <span className="grow"><b>{c.name}</b>{c.leads ? <span className="mono"> · {c.leads} заявок · {Math.round((c.spend / c.leads) * 100) / 100} {c.currency} за заявку</span> : null}</span>
                        <b>{c.spend.toLocaleString("uk-UA")} {c.currency}</b>
                      </div>
                    ))}
                  </div>
                ) : <p className="mono" style={{ margin: 0 }}>За цей період реклама не крутилась.</p>}
                <a className="btn small" href={`/clients/${clientId}?tab=meta`}>Відкрити Meta Ads →</a>
              </div>
            </Pop>
          </div>
        )}
        {services.map((a) => {
          const np = a.status !== "off" ? nextPayOf(a) : null;
          const d = np ? daysTo(np) : null;
          const free = a.period === "free";
          const sp = spentOf(`a${a.id}`);
          return (
            <div key={a.id} className={`svc-line${a.status === "off" ? " svc-off" : ""}`}>
              <label className="svc-chk" title="У звіт"><input type="checkbox" name="s" value={`a${a.id}`} form="spend-rep" defaultChecked /></label>
              <Pop className="pop-trigger svc-row" wide title={a.service} trigger={<>
                <BrandDot text={a.service} size={22} />
                <span className="svc-name"><b>{a.service}{a.status !== "active" && <span className="tag" style={{ marginLeft: "0.5rem" }}>{ACCESS_STATUS[a.status]}</span>}</b>{a.purpose && <span className="mono">{a.purpose}</span>}</span>
                <span className="svc-cell" data-l="Оплата">
                  {free ? <span className="mono">не треба</span> : np ? <>
                    <b>{fmtDate(np)}</b>
                    {d != null && <span className={`tag ${d <= 3 ? "bad" : d <= 14 ? "warn" : ""}`}>{dueText(d)}</span>}
                  </> : <span className="svc-miss">вкажи дату</span>}
                </span>
                <span className="svc-cell svc-col" data-l="Платить">
                  <span className="inline" style={{ gap: "0.375rem" }}><span className={`svc-payer ${a.payer}`}>{a.payer === "mine" ? "Я" : "Клієнт"}</span>{a.pay_method ? <span className="mono">{a.pay_method}</span> : <span className="svc-miss">чия карта?</span>}</span>
                  <span className="mono svc-holder">акаунт: {a.account_holder || <span className="svc-miss">не вказано</span>}</span>
                </span>
                <span className="svc-price">{price(a) || <span className="svc-miss">ціна?</span>}</span>
                <span className="svc-price svc-spent" title={planned(`a${a.id}`) ? "Оплата мала бути, але не відмічена — рахуємо за тарифом" : undefined}>{sp ? <>{sp}{planned(`a${a.id}`) && <small className="svc-miss"> за тарифом</small>}</> : "—"}</span>
              </>}>
                <Details a={a} clientId={clientId} />
              </Pop>
            </div>
          );
        })}
        {!services.length && !meta.length && <p className="mono" style={{ padding: "1rem" }}>Порожньо. Додай, що підключив клієнту, — або напиши Джері: «підключив їм E-chat, 500 грн/міс з карти клієнта 4521».</p>}
      </div>
      <span className="mono">Галочки — що піде у звіт клієнту (зняв — не піде), далі «Звіт клієнту». «За тарифом» — оплата мала бути, але не відмічена кнопкою «Оплатили».</span>
    </div>
  );
}

// Картка сервісу: зверху все про оплату (правиться тут же), далі історія оплат з «+ оплата», доступ — згорнуто
function Details({ a, clientId }: { a: Access; clientId: number }) {
  const log = accessLog(a.id);
  const np = nextPayOf(a);
  return (
    <div className="stack svc-card" style={{ gap: "1.25rem" }}>
      <ServiceForm clientId={clientId} a={a} />

      {a.period !== "free" && (
        <section className="stack" style={{ gap: "0.5rem" }}>
          <div className="inline"><h4 className="svc-sec">Оплати</h4>{np && <span className="mono">наступна — {fmtDate(np)}</span>}</div>
          <form action={accessPayAction} className="svc-payrow">
            <input type="hidden" name="access_id" value={a.id} />
            <label>Коли<input type="date" name="day" defaultValue={today()} /></label>
            <label>За скільки<select name="months" defaultValue={String(PERIOD_MONTHS[a.period] ?? 1)}>{[1, 3, 6, 12].map((m) => <option key={m} value={m}>{m} міс.</option>)}</select></label>
            <label>Сума, {a.currency}<input name="amount" inputMode="decimal" placeholder={a.cost != null ? String(a.cost) : ""} /></label>
            <label>Карта<input name="note" defaultValue={a.pay_method} placeholder="Visa •••• 6002" /></label>
            <button className="small">+ Оплата</button>
          </form>
          {log.length > 0 && (
            <div className="svc-hist">
              {log.map((l) => (
                <div key={l.id} className="svc-hist-row">
                  <span className="mono">{fmtDate(l.day)}</span>
                  <span className="grow">{l.text}</span>
                  {l.amount != null && <b>{l.amount.toLocaleString("uk-UA")} {l.currency}</b>}
                  <form action={accessLogAction}><input type="hidden" name="access_id" value={a.id} /><input type="hidden" name="log_id" value={l.id} /><button className="ghost small" aria-label="Видалити запис" title="Видалити запис">×</button></form>
                </div>
              ))}
            </div>
          )}
          <span className="mono" style={{ fontSize: "0.8125rem" }}>Сума порожня — візьметься ціна × місяці. Заплатили менше за кілька місяців — знижку й наступну дату CRM порахує сама.</span>
        </section>
      )}

      <form action={accessDeleteAction} style={{ alignSelf: "flex-end" }}><input type="hidden" name="access_id" value={a.id} /><button className="ghost small" style={{ color: "var(--bad)" }}>Видалити сервіс</button></form>
    </div>
  );
}

// Одна форма і для нового сервісу, і для правки: усі поля видно одразу
function ServiceForm({ clientId, a }: { clientId: number; a?: Access }) {
  return (
    <form action={accessSaveAction} className="stack svc-edit" style={{ gap: "0.875rem" }}>
      <input type="hidden" name="client_id" value={clientId} />
      {a && <input type="hidden" name="access_id" value={a.id} />}
      <div className="svc-grid">
        <label className="svc-wide">Сервіс<input name="service" required defaultValue={a?.service} placeholder="E-chat, Zadarma, домен…" /></label>
        <label className="svc-wide">Навіщо<input name="purpose" defaultValue={a?.purpose} placeholder="Конектор месенджерів у CRM" /></label>
        <label>Ціна<input name="cost" inputMode="decimal" defaultValue={a?.cost ?? ""} placeholder="29.99" /></label>
        <label>Валюта<select name="currency" defaultValue={a?.currency ?? "USD"}>{["USD", "UAH", "EUR"].map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Як часто<select name="period" defaultValue={a?.period ?? "month"}>{Object.entries(ACCESS_PERIOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Наступна оплата<input type="date" name="next_pay" defaultValue={a?.next_pay ?? ""} /></label>
        <fieldset className="svc-who">
          <legend>Хто платить</legend>
          <label><input type="radio" name="payer" value="client" defaultChecked={(a?.payer ?? "client") === "client"} /><span>Клієнт</span></label>
          <label><input type="radio" name="payer" value="mine" defaultChecked={a?.payer === "mine"} /><span>Я</span></label>
        </fieldset>
        <label>Чия карта<input name="pay_method" defaultValue={a?.pay_method} placeholder="Карта клієнта Моно •••• 4521" /></label>
        <label>Акаунт на кого<input name="account_holder" defaultValue={a?.account_holder} placeholder="директор / я / менеджер Оля" /></label>
        <label>Категорія<select name="category" defaultValue={a?.category ?? ""}><option value="">вгадати з назви</option>{Object.entries(SPEND_CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Статус<select name="status" defaultValue={a?.status ?? "active"}>{Object.entries(ACCESS_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Підключено<input type="date" name="connected_at" defaultValue={a?.connected_at ?? (a ? "" : today())} /></label>
      </div>
      <details className="svc-access">
        <summary>Доступ: логін, Bitwarden, 2FA{a?.login ? ` · ${a.login}` : ""}</summary>
        <div className="svc-grid" style={{ marginTop: "0.75rem" }}>
          <label>Логін / email<input name="login" defaultValue={a?.login} autoCapitalize="off" placeholder="не пароль" /></label>
          <label>Адреса входу<input name="url" defaultValue={a?.url} inputMode="url" autoCapitalize="off" /></label>
          <label>Запис у Bitwarden<input name="vault_name" defaultValue={a?.vault_name} placeholder="Аквавіта — E-chat" /></label>
          <label>Посилання на запис<input name="vault_url" defaultValue={a?.vault_url} inputMode="url" autoCapitalize="off" /></label>
          <label>Де 2FA<input name="twofa" defaultValue={a?.twofa} /></label>
          <label>Чий акаунт<select name="owner" defaultValue={a?.owner ?? "client"}>{Object.entries(ACCESS_OWNERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {a?.url && <a className="mono" href={a.url} target="_blank" rel="noreferrer">Відкрити {a.url} ↗</a>}
          {a?.vault_url && <a className="mono" href={a.vault_url} target="_blank" rel="noreferrer">Відкрити запис у Bitwarden ↗</a>}
        </div>
        <span className="mono" style={{ fontSize: "0.8125rem" }}>Паролі — лише в Bitwarden. <Link href="/kb?q=Bitwarden">Як →</Link></span>
      </details>
      <label>Нотатка<input name="note" defaultValue={a?.note} /></label>
      {!a && <label>Вже сплатили зараз (сума)<input name="first_paid" inputMode="decimal" placeholder="необовʼязково" /></label>}
      <div><button className="small">{a ? "Зберегти" : "Додати сервіс"}</button></div>
    </form>
  );
}
