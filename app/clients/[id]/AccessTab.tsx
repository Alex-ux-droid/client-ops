import Link from "next/link";
import { Fragment } from "react";
import Pop from "@/components/Pop";
import { accessCheckedAction, accessDeleteAction, accessLogAction, accessPayAction, accessSaveAction } from "@/app/actions";
import { ACCESS_OWNERS, ACCESS_PAYER, ACCESS_PERIOD, ACCESS_STATUS, accessLog, listAccess, monthlyCost, nextPayOf, PERIOD_MONTHS, type Access } from "@/lib/repo/access";
import { fmtDate } from "@/lib/dates";
import { BrandDot } from "@/components/Brand";
import MdCopy from "@/components/MdCopy";
import { SPEND_CAT, clientSpend, reportText, spendPeriod, spendPresets, totals, type SpendCat } from "@/lib/repo/clientSpend";
import { getClientRow } from "@/lib/repo/clients";

// Сервіси й доступи клієнта — мінімально: «+ Сервіс», що скоро платити, список; деталі, журнал і правка — по кліку.
// Паролів і повних номерів карт тут нема — система їх не приймає.
const today = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 10);
const daysTo = (d: string) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today()}T12:00:00Z`)) / 864e5);
const sum = (m: Record<string, number>) => Object.entries(m).map(([c, v]) => `${v.toLocaleString("uk-UA")} ${c}`).join(" + ");
const price = (a: Access) => (a.period === "free" ? "безкоштовно" : a.cost != null ? `${a.cost.toLocaleString("uk-UA")} ${a.currency}${a.period === "month" ? "/міс" : a.period === "year" ? "/рік" : a.period === "quarter" ? "/3 міс" : " разово"}` : "");
const dueText = (d: number) => (d < 0 ? `прострочено ${-d} дн.` : d === 0 ? "сьогодні" : `через ${d} дн.`);

export default function AccessTab({ clientId, err, pf, pt }: { clientId: number; err?: string; pf?: string; pt?: string }) {
  const list = listAccess(clientId);
  const m = monthlyCost(list);
  const soon = list.map((a) => ({ ...a, next_pay: a.status !== "off" ? nextPayOf(a) : null })).filter((a) => a.next_pay && daysTo(a.next_pay) <= 14).sort((a, b) => a.next_pay!.localeCompare(b.next_pay!));
  const total = [sum(m.client) && `клієнт ${sum(m.client)}`, sum(m.mine) && `мої ${sum(m.mine)}`].filter(Boolean).join(" · ");
  return (
    <div className="stack" style={{ gap: "0.75rem" }}>
      {err && <div className="mx-warn">{err}</div>}
      <Spend clientId={clientId} pf={pf} pt={pt} />
      <h2 className="svc-h">Підключені сервіси</h2>
      <div className="inline" style={{ flexWrap: "wrap" }}>
        <Pop className="pop-trigger pop-inline" closeOnSubmit title="Новий сервіс" trigger={<span className="btn small">+ Сервіс</span>}><AccessForm clientId={clientId} /></Pop>
        <span className="grow" />
        {total && <span className="mono">на місяць: {total}</span>}
      </div>
      {soon.length > 0 && (
        <div className="svc-soon">
          {soon.map((a) => <span key={a.id} className={daysTo(a.next_pay!) <= 3 ? "bad" : ""}><b>{a.service}</b> · {fmtDate(a.next_pay)} · {dueText(daysTo(a.next_pay!))}{a.cost != null ? ` · ${a.cost.toLocaleString("uk-UA")} ${a.currency}` : ""}</span>)}
        </div>
      )}
      {list.length === 0 ? <p className="mono">Порожньо. Додай, що підключив клієнту, — або напиши Джері: «підключив їм E-chat, 500 грн/міс з карти клієнта 4521».</p> : (
        <div className="svc-list">
          <div className="svc-row svc-cap" aria-hidden><span /><span>Сервіс</span><span>Наступна оплата</span><span>Хто платить · карта</span><span>На кого акаунт</span><span className="svc-price">Ціна</span></div>
          {[...list].sort((x, y) => (x.status === "off" ? 1 : 0) - (y.status === "off" ? 1 : 0) || (x.next_pay ?? "9").localeCompare(y.next_pay ?? "9")).map((a) => {
            const np = a.status !== "off" ? nextPayOf(a) : null;
            const d = np ? daysTo(np) : null;
            const free = a.period === "free";
            return (
              <Pop key={a.id} className={`pop-trigger svc-row${a.status === "off" ? " svc-off" : ""}`} wide title={a.service} trigger={<>
                <BrandDot text={a.service} size={22} />
                <span className="svc-name"><b>{a.service}{a.status !== "active" && <span className="tag" style={{ marginLeft: "0.5rem" }}>{ACCESS_STATUS[a.status]}</span>}</b>{a.purpose && <span className="mono">{a.purpose}</span>}</span>
                <span className="svc-cell" data-l="Оплата">
                  {free ? <span className="mono">не треба</span> : np ? <>
                    <b>{fmtDate(np)}</b>
                    {d != null && <span className={`tag ${d <= 3 ? "bad" : d <= 14 ? "warn" : ""}`}>{dueText(d)}</span>}
                  </> : <span className="svc-miss">вкажи дату</span>}
                </span>
                <span className="svc-cell svc-col" data-l="Платить">
                  <span className={`svc-payer ${a.payer}`}>{a.payer === "mine" ? "Я" : "Клієнт"}</span>
                  {a.pay_method ? <span className="mono">{a.pay_method}</span> : <span className="svc-miss">чия карта?</span>}
                </span>
                <span className="svc-cell" data-l="Акаунт на">{a.account_holder || <span className="svc-miss">не вказано</span>}</span>
                <span className="svc-price">{price(a) || <span className="svc-miss">ціна?</span>}</span>
              </>}>
                <Details a={a} clientId={clientId} />
              </Pop>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Витрати клієнта за період: категорії, рядки, разом, звіт
function Spend({ clientId, pf, pt }: { clientId: number; pf?: string; pt?: string }) {
  const { from, to } = spendPeriod(pf, pt);
  const rows = clientSpend(clientId, from, to);
  const t = totals(rows);
  const name = (getClientRow(clientId) as { name?: string } | undefined)?.name ?? "";
  const cats = (Object.keys(SPEND_CAT) as SpendCat[]).filter((c) => rows.some((r) => r.cat === c));
  const href = (f: string, t2: string) => `/clients/${clientId}?tab=access&pf=${f}&pt=${t2}`;
  return (
    <section className="card stack spend" style={{ gap: "0.875rem" }}>
      <div className="spend-head">
        <h2>Витрати клієнта</h2>
        <div className="spend-per">
          {spendPresets().map((p) => <a key={p.label} href={href(p.from, p.to)} className={`pill-btn${p.from === from && p.to === to ? " on" : ""}`}>{p.label}</a>)}
          <form className="spend-dates">
            <input type="hidden" name="tab" value="access" />
            <input type="date" name="pf" defaultValue={from} aria-label="З" /><span>–</span><input type="date" name="pt" defaultValue={to} aria-label="По" />
            <button className="ghost small">Показати</button>
          </form>
        </div>
      </div>
      <div className="spend-total">
        <div><span className="mono">Разом за {fmtDate(from)} – {fmtDate(to)}</span><b>{rows.length ? Object.entries(t).map(([c, v]) => `${v.toLocaleString("uk-UA")} ${c}`).join(" + ") : "0"}</b></div>
        {cats.map((c) => {
          const ct = totals(rows.filter((r) => r.cat === c));
          return <div key={c}><span className="mono">{SPEND_CAT[c]}</span><b>{Object.entries(ct).map(([cur, v]) => `${v.toLocaleString("uk-UA")} ${cur}`).join(" + ")}</b></div>;
        })}
      </div>
      {rows.length > 0 ? (
        <div className="spend-rows">
          {rows.map((r, i) => (
            <div key={i} className="spend-row">
              <BrandDot text={r.name} size={18} />
              <span className="grow"><b>{r.name}</b> <span className="mono">{SPEND_CAT[r.cat]}{r.note ? ` · ${r.note}` : ""}</span></span>
              {r.kind === "plan" && <span className="tag warn" title="Дата оплати припала на період, але в журналі сервісу оплату не відмічено">за тарифом</span>}
              {r.kind === "meta" && <span className="tag">з кабінету</span>}
              <b className="spend-sum">{r.amount.toLocaleString("uk-UA")} {r.currency}</b>
            </div>
          ))}
        </div>
      ) : <p className="mono">За цей період витрат нема. Реклама Meta підтягується сама, сервіси — з цін і дат оплати нижче.</p>}
      <div className="inline" style={{ flexWrap: "wrap" }}>
        <Pop className="pop-trigger pop-inline" wide title="Звіт клієнту" trigger={<span className="btn small">Звіт клієнту</span>}>
          <div className="stack" style={{ gap: "0.75rem" }}>
            <MdCopy label="Текст для месенджера" text={reportText(name, from, to, rows)} />
            <a className="btn small" href={`/clients/${clientId}/spend?pf=${from}&pt=${to}`} target="_blank" rel="noreferrer">Відкрити для друку / PDF ↗</a>
          </div>
        </Pop>
        <span className="mono">«За тарифом» — оплата мала бути, але не відмічена в журналі сервісу.</span>
      </div>
    </section>
  );
}

function Details({ a, clientId }: { a: Access; clientId: number }) {
  const log = accessLog(a.id);
  const rows: [string, React.ReactNode][] = [
    ["Навіщо", a.purpose], ["Ціна", price(a) && `${price(a)} · ${ACCESS_PAYER[a.payer]}`], ["Чим платимо", a.pay_method],
    ["Наступна оплата", nextPayOf(a) && fmtDate(nextPayOf(a))], ["На кого акаунт", a.account_holder], ["Підключено", a.connected_at && fmtDate(a.connected_at)],
    ["Статус", ACCESS_STATUS[a.status]], ["Логін", a.login], ["Адреса", a.url && <a href={a.url} target="_blank" rel="noreferrer">{a.url} ↗</a>],
    ["Bitwarden", a.vault_url ? <a href={a.vault_url} target="_blank" rel="noreferrer">{a.vault_name || "відкрити запис"} ↗</a> : a.vault_name], ["2FA", a.twofa], ["Нотатка", a.note],
  ];
  return (
    <div className="stack" style={{ gap: "0.75rem" }}>
      {a.period !== "free" && (
        <form action={accessPayAction} className="svc-pay">
          <input type="hidden" name="access_id" value={a.id} />
          <b>Оплатили</b>
          <input type="date" name="day" defaultValue={today()} aria-label="Коли" />
          <select name="months" defaultValue={String(PERIOD_MONTHS[a.period] ?? 1)} aria-label="За скільки місяців">{[1, 3, 6, 12].map((m) => <option key={m} value={m}>за {m} міс.</option>)}</select>
          <input name="amount" inputMode="decimal" placeholder={a.cost != null ? `Сума (за тарифом ${a.cost} ${a.currency})` : `Сума, ${a.currency}`} aria-label="Сума" />
          <input name="note" placeholder="Чим: карта клієнта •••• 4521" aria-label="Нотатка" />
          <button className="small">Записати оплату</button>
          <span className="mono">Знижку проти помісячної ціни й наступну дату оплати CRM порахує сама.</span>
        </form>
      )}
      <dl className="acc-dl" style={{ margin: 0 }}>{rows.filter(([, v]) => v).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
      <div className="svc-log">
        <b className="mono">Журнал</b>
        {log.map((l) => (
          <div key={l.id} className="svc-log-i">
            <span className="mono">{fmtDate(l.day)}</span><span className="grow">{l.text}</span>{l.amount != null && <b>{l.amount.toLocaleString("uk-UA")} {l.currency}</b>}
            <form action={accessLogAction}><input type="hidden" name="access_id" value={a.id} /><input type="hidden" name="log_id" value={l.id} /><button className="ghost small" aria-label="Видалити запис">×</button></form>
          </div>
        ))}
        <form action={accessLogAction} className="svc-log-add">
          <input type="hidden" name="access_id" value={a.id} />
          <input name="text" required placeholder="Інша подія: додав менеджера, змінили тариф…" aria-label="Що сталось" />
          <input type="date" name="day" defaultValue={today()} aria-label="Дата" />
          <input name="amount" inputMode="decimal" placeholder={`Сума, ${a.currency}`} aria-label="Сума" />
          <button className="ghost small">Записати</button>
        </form>
      </div>
      <details className="ct-more"><summary className="mono">Змінити</summary><AccessForm clientId={clientId} a={a} /></details>
      <div className="inline">
        <form action={accessCheckedAction}><input type="hidden" name="access_id" value={a.id} /><button className="ghost small">Доступ перевірено ✓</button></form>
        <span className="grow" />
        <form action={accessDeleteAction}><input type="hidden" name="access_id" value={a.id} /><button className="ghost small" style={{ color: "var(--bad)" }}>Видалити</button></form>
      </div>
    </div>
  );
}

function AccessForm({ clientId, a }: { clientId: number; a?: Access }) {
  return (
    <form action={accessSaveAction} className="svc-form">
      <input type="hidden" name="client_id" value={clientId} />
      {a && <input type="hidden" name="access_id" value={a.id} />}
      <input name="service" required defaultValue={a?.service} placeholder="Сервіс: E-chat, Zadarma, домен…" aria-label="Сервіс" />
      <input name="purpose" defaultValue={a?.purpose} placeholder="Навіщо (необовʼязково)" aria-label="Навіщо" />
      <div className="svc-f3">
        <input name="cost" inputMode="decimal" defaultValue={a?.cost ?? ""} placeholder="Ціна" aria-label="Ціна" />
        <select name="currency" defaultValue={a?.currency ?? "UAH"} aria-label="Валюта">{["UAH", "USD", "EUR"].map((c) => <option key={c}>{c}</option>)}</select>
        <select name="period" defaultValue={a?.period ?? "month"} aria-label="Як часто">{Object.entries(ACCESS_PERIOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <select name="category" defaultValue={a?.category ?? ""} aria-label="Категорія"><option value="">Категорія: вгадати з назви</option>{Object.entries(SPEND_CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <label className="svc-lbl">Наступна оплата / закінчується<input type="date" name="next_pay" defaultValue={a?.next_pay ?? ""} /></label>
      <details>
        <summary className="mono">Хто платить, на кого акаунт, доступ</summary>
        <div className="svc-form" style={{ marginTop: "0.5rem" }}>
          <select name="payer" defaultValue={a?.payer ?? "client"} aria-label="Хто платить">{Object.entries(ACCESS_PAYER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input name="pay_method" defaultValue={a?.pay_method} placeholder="Чим: карта клієнта Моно •••• 4521 (лише 4 цифри)" aria-label="Чим платимо" />
          <input name="account_holder" defaultValue={a?.account_holder} placeholder="На кого акаунт: Оля, директор, я" aria-label="На кого акаунт" />
          <div className="svc-f3">
            <select name="status" defaultValue={a?.status ?? "active"} aria-label="Статус">{Object.entries(ACCESS_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select name="owner" defaultValue={a?.owner ?? "client"} aria-label="Чий акаунт">{Object.entries(ACCESS_OWNERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <input type="date" name="connected_at" defaultValue={a?.connected_at ?? (a ? "" : today())} aria-label="Підключено" title="Підключено" />
          </div>
          <input name="login" defaultValue={a?.login} autoCapitalize="off" placeholder="Логін / email (не пароль)" aria-label="Логін" />
          <input name="url" defaultValue={a?.url} inputMode="url" autoCapitalize="off" placeholder="Адреса входу" aria-label="Адреса входу" />
          <input name="vault_name" defaultValue={a?.vault_name} placeholder="Запис у Bitwarden: Аквавіта — E-chat" aria-label="Bitwarden" />
          <input name="vault_url" defaultValue={a?.vault_url} inputMode="url" autoCapitalize="off" placeholder="Посилання на запис Bitwarden" aria-label="Посилання Bitwarden" />
          <input name="twofa" defaultValue={a?.twofa} placeholder="Де 2FA" aria-label="2FA" />
          <input name="note" defaultValue={a?.note} placeholder="Нотатка" aria-label="Нотатка" />
          {!a && <input name="first_paid" inputMode="decimal" placeholder="Вже сплатили зараз (сума — піде в журнал)" aria-label="Вже сплатили" />}
          <span className="mono">Паролі — лише в Bitwarden. <Link href="/kb?q=Bitwarden">Як →</Link></span>
        </div>
      </details>
      <div><button className="small">{a ? "Зберегти" : "Додати"}</button></div>
    </form>
  );
}
