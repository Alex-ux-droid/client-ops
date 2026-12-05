import Link from "next/link";
import { Fragment } from "react";
import Pop from "@/components/Pop";
import { accessCheckedAction, accessDeleteAction, accessLogAction, accessPayAction, accessSaveAction } from "@/app/actions";
import { ACCESS_OWNERS, ACCESS_PAYER, ACCESS_PERIOD, ACCESS_STATUS, accessLog, listAccess, monthlyCost, nextPayOf, PERIOD_MONTHS, type Access } from "@/lib/repo/access";
import { fmtDate } from "@/lib/dates";
import { BrandDot } from "@/components/Brand";
import { SPEND_CAT, clientSpend, metaAccounts, spendPeriod, spendPresets, totals, type SpendCat } from "@/lib/repo/clientSpend";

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
  const { from, to } = spendPeriod(pf, pt);
  const rows = clientSpend(clientId, from, to);
  const t = totals(rows);
  const cats = (Object.keys(SPEND_CAT) as SpendCat[]).filter((c) => rows.some((r) => r.cat === c));
  const spentOf = (key: string) => Object.entries(totals(rows.filter((r) => r.key === key))).map(([c, v]) => `${v.toLocaleString("uk-UA")} ${c}`).join(" + ");
  const planned = (key: string) => rows.some((r) => r.key === key && r.kind === "plan");
  const meta = metaAccounts(clientId);
  const total = [sum(m.client) && `клієнт ${sum(m.client)}`, sum(m.mine) && `мої ${sum(m.mine)}`].filter(Boolean).join(" · ");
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
        <Pop className="pop-trigger pop-inline" closeOnSubmit title="Новий сервіс" trigger={<span className="btn small ghost">+ Сервіс</span>}><AccessForm clientId={clientId} /></Pop>
        <button className="small" form="spend-rep">Звіт клієнту</button>
      </div>
      <div className="spend-total">
        <div><span className="mono">Витрачено за {fmtDate(from)} – {fmtDate(to)}</span><b>{rows.length ? Object.entries(t).map(([c, v]) => `${v.toLocaleString("uk-UA")} ${c}`).join(" + ") : "0"}</b></div>
        {cats.map((c) => <div key={c}><span className="mono">{SPEND_CAT[c]}</span><b>{Object.entries(totals(rows.filter((r) => r.cat === c))).map(([cur, v]) => `${v.toLocaleString("uk-UA")} ${cur}`).join(" + ")}</b></div>)}
        {total && <div><span className="mono">Підписки на місяць</span><b style={{ fontSize: "0.9375rem" }}>{total}</b></div>}
      </div>

      <form id="spend-rep" action={`/clients/${clientId}/spend`} target="_blank"><input type="hidden" name="pf" value={from} /><input type="hidden" name="pt" value={to} /></form>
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
                <p style={{ margin: 0 }}>Скільки витратили на рекламу — береться з рекламного кабінету автоматично, нічого вписувати не треба.</p>
                <p className="mono" style={{ margin: 0 }}>За {fmtDate(from)} – {fmtDate(to)}: <b>{spentOf("meta") || "0"}</b></p>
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
      <span className="mono">Галочки — що піде у звіт клієнту (зняв — не піде). «За тарифом» — оплата мала бути, але не відмічена кнопкою «Оплатили».</span>
    </div>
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
