import { pathLabel, topClicks, topViews, trackingSince, unusedSections } from "@/lib/repo/pageViews";
import type { ReactNode } from "react";
import Anthropic from "@anthropic-ai/sdk";
import Link from "next/link";
import SubmitButton from "@/components/SubmitButton";
import AgentAccess from "./AgentAccess";
import InstallApp from "@/components/InstallApp";
import { connectMetaAction, disconnectMetaAction, linkMetaAccountAction, logoutEverywhereAction, saveUsageLimitAction, syncMetaAction, tgConfirmToggleAction } from "./actions";
import { tgConfirmOn } from "@/lib/loginConfirm";
import { lastBackupCheck } from "@/lib/housekeeping";
import { usageSummary } from "@/lib/ai";
import { lastSync, metaToken, metaTokenCheck, tokenAgeDays, tokenNever } from "@/lib/meta";
import Pop from "@/components/Pop";
import { ACCOUNT_STATUS, listAccounts } from "@/lib/repo/meta";
import { fmtDate } from "@/lib/dates";
import { connectTelegramAction, disconnectTelegramAction, disconnectVoiceAction, linkTelegramChatAction, saveVoiceChoiceAction, saveVoiceKeyAction } from "./actions";
import { ownerLinkCode, tg, tgOwner, tgToken, type BotInfo, type WebhookInfo } from "@/lib/telegram";
import { listChats } from "@/lib/repo/telegram";
import { listClients } from "@/lib/repo/clients";
import { getSetting } from "@/lib/repo/settings";
import { listVoices, VOICE_MODELS, voiceConfig, type Voice } from "@/lib/voice";
import { AUTO, AUTO_GROUPS, CAPS, autoOn, capOn, paid } from "@/lib/agent/caps";
import { TIP_EVERY, tipEvery, tipStats } from "@/lib/repo/tips";
import { TipNowButton } from "@/components/JerryTip";
import { runOtaAction, saveCapsAction, saveExpoTokenAction } from "./actions";
import { hasExpoToken, otaLog } from "@/lib/ota";
import { connectGithubAction, disconnectGithubAction } from "./actions";
import { githubLogin, githubToken } from "@/lib/github";
import { backupNowAction, saveDigestAction, sendAvatarsAction, sendDigestNowAction } from "./actions";
import { backupFolderUrl, backupInfo } from "@/lib/backup";
import { digestEnabled, digestTime } from "@/lib/digest";
import { disconnectGoogleAction, driveFullAction, saveAgentAction, saveMemoryAction, saveGeneralAction, saveGoogleClientAction, saveKeyAction, testKeyAction } from "./actions";
import { headers } from "next/headers";
import { googleStatus } from "@/lib/google";
import { addToolAction, deleteToolAction } from "@/app/actions";
import { listTools } from "@/lib/repo/services";
import { TOOL_CATEGORY_LABEL, type ToolCategory } from "@/lib/services";
import { agentConfig, agentMemory, EFFORT_LABEL, EFFORTS, KNOWN_MODELS, MEMORY_MAX } from "@/lib/agent/config";
import { currency, CURRENCIES } from "@/lib/config";
import { AGENT_TOKEN_DAYS, agentTokenExpires, getApiKey, hasAgentToken, hasMcpToken, maskKey } from "@/lib/secrets";
import { systemInfo } from "@/lib/system";
import VoiceTextarea from "@/components/VoiceTextarea";
import LeadsSync from "@/components/LeadsSync";
import { listPages } from "@/lib/repo/leads";
import { missingLeadPerms } from "@/lib/metaLeads";
import { hideMetaAccountAction, hidePageAction, leadsCopyOwnerAction, savePageAction } from "@/app/leads/actions";
import { MSG_RULES_DEFAULT } from "@/lib/clientMessage";
import { listMsgTemplates, type MsgTemplate } from "@/lib/repo/msgTemplates";
import { deleteMsgTemplateAction, saveMsgRulesAction, saveMsgTemplateAction } from "@/app/messages/actions";

const TABS = [
  { k: "general", label: "Загальне" },
  { k: "agent", label: "Джері" },
  { k: "caps", label: "Можливості" },
  { k: "messages", label: "Повідомлення" },
  { k: "connectors", label: "Конектори" },
  { k: "catalog", label: "Довідники" },
  { k: "access", label: "Доступи" },
  { k: "usage", label: "Витрати" },
  { k: "use", label: "Користування" },
  { k: "system", label: "Система" },
] as const;
type Tab = (typeof TABS)[number]["k"];

const TABLE_LABEL: Record<string, string> = {
  clients: "Клієнти", tasks: "Задачі", work_log: "Історія робіт", payments: "Оплати", ad_stats: "Періоди реклами",
  materials: "Матеріали", ideas: "Ідеї", playbooks: "Плейбуки", chat_messages: "Повідомлення Джері",
};

// Список моделей з API (якщо є ключ), інакше — відомі моделі
async function modelOptions(key: string | null): Promise<{ id: string; name: string; note?: string }[]> {
  if (!key) return KNOWN_MODELS;
  try {
    const out: { id: string; name: string; note?: string }[] = [];
    for await (const m of new Anthropic({ apiKey: key, timeout: 5000, maxRetries: 0 }).models.list()) {
      out.push({ id: m.id, name: m.display_name, note: KNOWN_MODELS.find((k) => k.id === m.id)?.note });
    }
    return out.length ? out : KNOWN_MODELS;
  } catch {
    return KNOWN_MODELS;
  }
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string; c?: string; m?: string; msg?: string; ok?: string }> }) {
  const sp = await searchParams;
  // старі посилання ?tab=google ведуть у конектор Google
  const conn = sp.tab === "google" ? "google" : sp.c;
  const tab = (sp.tab === "google" ? "connectors" : TABS.find((t) => t.k === sp.tab)?.k ?? "general") as Tab;
  return (
    <>
      <div className="head"><h1>Налаштування</h1></div>
      <nav className="subnav">
        {TABS.map((t) => <Link key={t.k} href={`/settings?tab=${t.k}`} className={t.k === tab ? "on" : ""}>{t.label}</Link>)}
      </nav>
      {sp.msg && <div className="card" style={{ marginBottom: 16, borderColor: sp.ok ? "var(--ok)" : "var(--bad)" }}>{sp.msg}</div>}
      {tab === "general" && <General />}
      {tab === "agent" && <div className="stack" style={{ gap: "1rem" }}><Agent /><AgentMemory /></div>}
      {tab === "connectors" && (conn === "google" ? <GoogleTab /> : conn === "voice" ? <VoiceTab /> : conn === "telegram" ? <TelegramTab /> : conn === "meta" ? <MetaTab view={sp.m} /> : conn === "github" ? <GithubTab /> : <Connectors />)}
      {tab === "caps" && <Caps />}
      {tab === "messages" && <Messages />}
      {tab === "catalog" && <Catalog />}
      {tab === "access" && <Access />}
      {tab === "usage" && <Usage />}
      {tab === "use" && <Use />}
      {tab === "system" && <System />}
    </>
  );
}

function General() {
  const cur = currency();
  return (
    <div className="grid2">
      <form action={saveGeneralAction} className="card stack">
        <h2>Гроші</h2>
        <div className="field">
          <label htmlFor="currency">Валюта всієї системи</label>
          <select id="currency" name="currency" defaultValue={cur}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="mono" style={{ color: "var(--dim)" }}>Суми не перераховуються — міняється тільки знак. Тримай усі суми в одній валюті.</div>
        <div><button>Зберегти</button></div>
      </form>
      <div className="card stack">
        <h2>Застосунок на телефоні</h2>
        <div className="mono" style={{ color: "var(--dim)" }}>Іконка на головному екрані, відкривається на весь екран без панелей браузера.</div>
        <InstallApp />
      </div>
      <div className="card stack">
        <h2>Вхід</h2>
        <div className="mono">Пароль входу задається на сервері (змінна APP_PASSWORD у .env). Сесія живе 30 днів.</div>
        <div className="mono" style={{ color: "var(--dim)" }}>Зміна пароля з інтерфейсу — пізніше, разом з повноцінним етапом безпеки.</div>
      </div>
    </div>
  );
}

async function Agent() {
  const key = getApiKey();
  const cfg = agentConfig();
  const models = await modelOptions(key);
  if (!models.some((m) => m.id === cfg.model)) models.unshift({ id: cfg.model, name: cfg.model });
  return (
    <form action={saveAgentAction} className="card stack" style={{ maxWidth: "48rem" }}>
      {!key && <div className="mono" style={{ color: "var(--warn)" }}>Ключ API не задано — додай його у вкладці <Link href="/settings?tab=access" style={{ color: "var(--link)" }}>Доступи</Link>.</div>}
      <div>
        <div className="field">
          <label htmlFor="model">Модель</label>
          <select id="model" name="model" defaultValue={cfg.model}>
            {KNOWN_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name} — {m.note}</option>)}
            {models.some((m) => !KNOWN_MODELS.some((k) => k.id === m.id)) && (
              <optgroup label="Старі моделі (не радимо)">
                {models.filter((m) => !KNOWN_MODELS.some((k) => k.id === m.id)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </optgroup>
            )}
          </select>
        </div>
        <div className="field">
          <label htmlFor="effort">Глибина думання</label>
          <select id="effort" name="effort" defaultValue={cfg.effort}>
            {EFFORTS.map((e) => <option key={e} value={e}>{EFFORT_LABEL[e]}</option>)}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="instructions">Твої інструкції для Джері</label>
        <VoiceTextarea id="instructions" name="instructions" defaultValue={cfg.instructions} style={{ minHeight: 200 }}
          placeholder={"Напр.: Відповідай максимально коротко.\nЗвіти клієнтам пиши на «Ви», без води.\nЦіна моєї години — $30, враховуй у пропозиціях."} />
      </div>
      <div className="mono" style={{ color: "var(--dim)" }}>
        Ціни — $ за 1 млн токенів (вхід / вихід). {cfg.fallback ? "Якщо модель відмовить з міркувань безпеки — API автоматично спробує іншу." : "Для цієї моделі автоматичного запасного варіанту нема."}
      </div>
      <div><button>Зберегти</button></div>
    </form>
  );
}

function AgentMemory() {
  const memory = agentMemory();
  return (
    <form action={saveMemoryAction} className="card stack" style={{ maxWidth: "48rem" }}>
      <h2>Пам'ять Джері</h2>
      <div className="mono">Після кожної розмови Джері сам перечитує її і оновлює пам'ять: факти про тебе, правила, уроки з виправлень, цілі. Можеш поправити або стерти. {memory.length}/{MEMORY_MAX}</div>
      <textarea name="memory" defaultValue={memory} style={{ minHeight: 220 }} placeholder="Поки порожньо — скажи Джері: «запам'ятай, що…»" aria-label="Пам'ять Джері" />
      <div><button className="ghost">Зберегти пам'ять</button></div>
    </form>
  );
}

// Зовнішні сервіси, до яких підключається система і помічник
function Connectors() {
  const g = googleStatus();
  const v = voiceConfig();
  const list = [
    {
      id: "google", name: "Google", ico: "G", desc: "Gmail, Google Диск і Календар: пошта клієнтів у картці, папки клієнтів на Диску, задачі в календар.",
      agent: "Джері: шукає і читає листи, створює папки, ставить задачі в календар.",
      status: g.connected && g.calendar ? "ok" : g.configured ? "warn" : "off",
      label: g.connected ? (g.calendar ? "Підключено" : "Перепідключи для Календаря") : g.configured ? "Не підключено" : "Не налаштовано",
    },
    {
      id: "voice", name: "ElevenLabs", ico: "🎙", desc: "Голос Джері і точне розпізнавання того, що ти диктуєш.",
      agent: "Джері: говорить відповіді вголос, чує диктування без пропусків.",
      status: v.configured && v.voiceId ? "ok" : v.configured ? "warn" : "off",
      label: v.configured && v.voiceId ? "Підключено" : v.configured ? "Обери голос" : "Не налаштовано",
    },
    {
      id: "telegram", name: "Telegram", ico: "✈", desc: "Бот у групах з клієнтами мовчки збирає переписку в картку. В особистих — Джері.",
      agent: "Джері: читає переписку клієнта, відповідає тобі в Telegram, розбирає голосові.",
      status: tgToken() && tgOwner() ? "ok" : tgToken() ? "warn" : "off",
      label: tgToken() && tgOwner() ? "Підключено" : tgToken() ? "Прив'яжи свій Telegram" : "Не налаштовано",
    },
    {
      id: "meta", name: "Meta Ads", ico: "f", desc: "Цифри з рекламних кабінетів Facebook / Instagram самі підтягуються в картки клієнтів (тільки читання).",
      agent: "Джері: бачить витрати, ліди, ціну ліда, кампанії і креативи; помічає, коли щось іде не так.",
      status: metaToken() ? "ok" : "off",
      label: metaToken() ? "Підключено" : "Не налаштовано",
    },
    {
      id: "github", name: "GitHub", ico: "⌥", desc: "Твої репозиторії, і приватні — тільки читання.",
      agent: "Джері: дивиться файли і код, шукає по коду, читає задачі, PR і коміти.",
      status: githubToken() ? "ok" : "off",
      label: githubToken() ? `Підключено${githubLogin() ? ` · ${githubLogin()}` : ""}` : "Не налаштовано",
    },
  ];
  return (
    <div className="conn-grid">
      {list.map((c) => {
        const body = (
          <>
            <div className="conn-head">
              <span className="conn-ico">{c.ico}</span>
              <b className="grow">{c.name}</b>
              <span className={`tag ${c.status === "ok" ? "ok" : c.status === "warn" ? "warn" : ""}`}>{c.label}</span>
            </div>
            <div className="mono">{c.desc}</div>
            {c.agent && <div className="mono" style={{ color: "var(--dim)" }}>{c.agent}</div>}
          </>
        );
        return c.status === "soon"
          ? <div key={c.id} className="card stack conn soon">{body}</div>
          : <Link key={c.id} href={`/settings?tab=connectors&c=${c.id}`} className="card stack conn">{body}</Link>;
      })}
    </div>
  );
}

// Конектор Meta: компактна шапка + дві вкладки (?m=accounts|leads); зайві кабінети і сторінки — «Сховати»
// Перевірка токена прямо тут (без сервера і SSH): живий / вічний, дозволи, сторінки з Instagram
async function TokenCheckCard() {
  const c = await metaTokenCheck();
  if (!c.ok) return <div className="mx-warn">Токен не пройшов перевірку: {c.error}. Встав новий: «Токен» праворуч угорі.</div>;
  const pages = c.pages ?? [];
  return (
    <div className="card stack" style={{ gap: "0.375rem" }}>
      <div className="inline" style={{ flexWrap: "wrap" }}>
        <b>Перевірка токена</b>
        <span className="tag ok">працює</span>
        <span className="tag">{c.never ? "термін: вічний" : `діє до ${fmtDate(c.expires!)}`}</span>
        <Pop className="pop-trigger pop-inline" title="Дозволи токена" trigger={<span className="h-link mono">дозволів: {c.scopes?.length ?? 0} →</span>}><p className="mono" style={{ margin: 0 }}>{(c.scopes ?? []).join(", ") || "—"}</p></Pop>
      </div>
      <div className="mono">{pages.length ? `Сторінки: ${pages.map((p) => `${p.name}${p.ig ? ` (Instagram${p.igUser ? ` @${p.igUser}` : ""}, ID ${p.ig})` : " (без Instagram)"}`).join(" · ")}` : "Сторінок токен не бачить — признач їх системному користувачу в Business Manager."}</div>
    </div>
  );
}

async function MetaTab({ view }: { view?: string }) {
  const token = metaToken();
  const accounts = token ? listAccounts() : [];
  const pages = token ? listPages() : [];
  const clients = listClients().filter((c) => c.status !== "archived");
  const synced = lastSync();
  const m = view === "leads" ? "leads" : "accounts";
  const linked = accounts.filter((a) => a.client_id), free = accounts.filter((a) => !a.client_id && !a.hidden), hiddenA = accounts.filter((a) => !a.client_id && a.hidden);
  const base = "/settings?tab=connectors&c=meta";
  if (!token) return (
    <div className="stack" style={{ gap: "1rem" }}>
      <Link href="/settings?tab=connectors" className="h-link">← Конектори</Link>
      <div className="card stack">
        <h2>Meta Ads — тільки читання</h2>
        <div className="mono">Інструкція з усіма дозволами — у Базі знань «Заявки з лід-форм Meta → Telegram». Коротко: developers.facebook.com/tools/explorer → застосунок Client Ops → «Маркер користувача» → дозволи ads_read, business_management, pages_show_list, pages_read_engagement, pages_manage_ads, leads_retrieval → «Згенерувати» → debug/accesstoken → «Продовжити маркер» → встав сюди.</div>
        <form action={connectMetaAction} className="inline">
          <input name="token" type="password" placeholder="EAAG…" autoComplete="off" aria-label="Токен Meta" />
          <button>Підключити</button>
        </form>
        <div className="mono" style={{ color: "var(--dim)" }}>Система нічого не змінює в кабінетах — лише читає. Токен лежить тільки в .env на сервері.</div>
      </div>
    </div>
  );
  const pagesOn = pages.filter((p) => p.leads_on).length;
  return (
    <div className="stack" style={{ gap: "1rem" }}>
      <Link href="/settings?tab=connectors" className="h-link">← Конектори</Link>
      <div className="card mc-head">
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="inline" style={{ flexWrap: "wrap" }}>
            <h2 style={{ margin: 0 }}>Meta Ads</h2>
            <span className="tag ok">Підключено</span>
            {tokenNever() ? <span className="tag ok">токен вічний</span> : (tokenAgeDays() ?? 0) >= 50 && <span className="tag warn">токену {tokenAgeDays()} дн. — онови (живе ~60)</span>}
          </div>
          <div className="mono">Оновлення кожні 2 год{synced ? ` · востаннє ${fmtDate(synced)} ${new Date(synced).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Kyiv" })}` : ""}</div>
        </div>
        <div className="inline" style={{ flexWrap: "wrap" }}>
          <form action={syncMetaAction}><SubmitButton className="ghost small">Оновити зараз</SubmitButton></form>
          <details className="mc-more">
            <summary className="btn ghost small">Токен</summary>
            <div className="card mc-pop stack">
              <form action={connectMetaAction} className="inline">
                <input name="token" type="password" placeholder="новий маркер EAAG…" autoComplete="off" aria-label="Новий токен Meta" />
                <button className="ghost small">Зберегти</button>
              </form>
              <form action={disconnectMetaAction}><button className="ghost small danger-text">Відключити Meta</button></form>
            </div>
          </details>
        </div>
      </div>
      <TokenCheckCard />
      <nav className="mx-tabs">
        <Link href={base} className={m === "accounts" ? "on" : ""}>Кабінети <span className="mono">{linked.length} привʼязано</span></Link>
        <Link href={`${base}&m=leads`} className={m === "leads" ? "on" : ""}>Заявки <span className="mono">{pagesOn} надсилають</span></Link>
      </nav>
      {m === "accounts" ? (
        <div className="card stack">
          <div className="mono" style={{ color: "var(--dim)" }}>Привʼяжи кабінет до клієнта — цифри зʼявляться у вкладці Meta клієнта. Цифри тягнуться тільки для привʼязаних. Зайві — «Сховати».</div>
          {linked.length > 0 && <div className="mc-group"><b>Привʼязані до клієнтів</b>{linked.map((a) => <AccountRow key={a.account_id} a={a} clients={clients} />)}</div>}
          {free.length > 0 && <details className="mc-group" open={!linked.length}><summary className="h-link">Не привʼязані ({free.length}) — привʼяжи або сховай</summary>{free.map((a) => <AccountRow key={a.account_id} a={a} clients={clients} />)}</details>}
          {!accounts.length && <div className="empty">Кабінетів не видно. Перевір, що токен має ads_read і доступ до кабінетів.</div>}
          {hiddenA.length > 0 && <details className="mc-group"><summary className="h-link">Приховані ({hiddenA.length})</summary>{hiddenA.map((a) => <AccountRow key={a.account_id} a={a} clients={clients} />)}</details>}
        </div>
      ) : <LeadsCard clients={clients} />}
    </div>
  );
}

function AccountRow({ a, clients }: { a: ReturnType<typeof listAccounts>[number]; clients: { id: number; name: string }[] }) {
  return (
    <div className="tg-chat">
      <div style={{ minWidth: 0 }}>
        <b>{a.name}</b>
        <div className="mono" style={{ color: a.last_error || (a.account_status && a.account_status !== 1) ? "var(--warn)" : "var(--dim)" }}>
          {a.account_id.replace("act_", "")} · {a.currency}{a.account_status && a.account_status !== 1 ? ` · ${ACCOUNT_STATUS[a.account_status] ?? "проблема"}` : ""}{a.last_error ? ` · ${a.last_error}` : ""}
        </div>
      </div>
      <div className="inline">
        <form action={linkMetaAccountAction} className="inline">
          <input type="hidden" name="account_id" value={a.account_id} />
          <select name="client_id" defaultValue={a.client_id ?? ""} aria-label="Клієнт">
            <option value="">— не привʼязано —</option>
            {clients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <SubmitButton className="ghost small">Ок</SubmitButton>
        </form>
        {!a.client_id && <form action={hideMetaAccountAction}><input type="hidden" name="account_id" value={a.account_id} /><input type="hidden" name="hidden" value={a.hidden ? "0" : "1"} /><button className="ghost small">{a.hidden ? "Показати" : "Сховати"}</button></form>}
      </div>
    </div>
  );
}

async function LeadsCard({ clients }: { clients: { id: number; name: string }[] }) {
  const pages = listPages();
  const missing = await missingLeadPerms();
  const err = getSetting("leads.last_error");
  const last = getSetting("leads.last_sync");
  const active = pages.filter((p) => p.client_id || p.leads_on), other = pages.filter((p) => !p.client_id && !p.leads_on && !p.hidden), hidden = pages.filter((p) => !p.client_id && !p.leads_on && p.hidden);
  const row = (p: (typeof pages)[number]) => (
    <div key={p.page_id} className="tg-chat">
      <div style={{ minWidth: 0 }}>
        <b>{p.name}</b>
        <div className="mono" style={{ color: p.last_error ? "var(--warn)" : "var(--dim)" }}>{p.last_error || (p.hidden ? "схована — заявки не перевіряються" : p.last_lead_time ? "заявки тягнуться" : "ще не перевірялась")}</div>
      </div>
      <div className="inline">
        <form action={savePageAction} className="inline">
          <input type="hidden" name="page_id" value={p.page_id} />
          <select name="client_id" defaultValue={p.client_id ?? ""} aria-label="Клієнт">
            <option value="">— клієнт —</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <label className="lp-check"><input type="checkbox" name="leads_on" defaultChecked={!!p.leads_on} /> надсилати</label>
          <button className="ghost small">Зберегти</button>
        </form>
        {!p.client_id && !p.leads_on && <form action={hidePageAction}><input type="hidden" name="page_id" value={p.page_id} /><input type="hidden" name="hidden" value={p.hidden ? "0" : "1"} /><button className="ghost small">{p.hidden ? "Показати" : "Сховати"}</button></form>}
      </div>
    </div>
  );
  return (
    <div className="card stack">
      <div className="mono" style={{ color: "var(--dim)" }}>Раз на хвилину система забирає нові заявки з форм Meta. Обери клієнта для сторінки і постав «надсилати» — заявки підуть у його Telegram-групу і/або в бота клієнта (це налаштовується в клієнта: Meta → «Заявки» → «Куди йдуть заявки»).</div>
      {missing && missing.length > 0 && (
        <div className="callout" style={{ borderColor: "var(--warn)" }}>
          <b>Токену бракує дозволів: {missing.join(", ")}.</b> Інструкція — База знань «Заявки з лід-форм Meta → Telegram».
        </div>
      )}
      {err && <div className="callout" style={{ borderColor: "var(--warn)" }}>{err}</div>}
      <div className="inline" style={{ flexWrap: "wrap", justifyContent: "space-between" }}>
        <span className="mono">{last ? `Перевірено ${new Date(last).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "Ще не перевіряли"} · перша перевірка сторінки тягне 30 днів у базу без надсилання</span>
        <LeadsSync />
      </div>
      {!pages.length && <div className="empty">Сторінок ще не видно — натисни «Перевірити заявки зараз».</div>}
      {active.length > 0 && <div className="mc-group"><b>Сторінки клієнтів</b>{active.map(row)}</div>}
      {other.length > 0 && <details className="mc-group" open={!active.length}><summary className="h-link">Інші сторінки ({other.length}) — обери клієнта або сховай</summary>{other.map(row)}</details>}
      {hidden.length > 0 && <details className="mc-group"><summary className="h-link">Приховані ({hidden.length})</summary>{hidden.map(row)}</details>}
      <form action={leadsCopyOwnerAction} className="inline">
        <label className="lp-check"><input type="checkbox" name="copy" defaultChecked={getSetting("leads.copy_owner") === "on"} /> Копію кожної заявки — мені в Telegram</label>
        <button className="ghost small">Зберегти</button>
      </form>
    </div>
  );
}

async function TelegramTab() {
  const token = tgToken();
  let me: BotInfo | null = null;
  let hook: WebhookInfo | null = null;
  let err = "";
  if (token) {
    try { [me, hook] = await Promise.all([tg<BotInfo>("getMe"), tg<WebhookInfo>("getWebhookInfo")]); } catch (e) { err = e instanceof Error ? e.message : "Помилка"; }
  }
  const owner = tgOwner();
  const chats = token ? listChats() : [];
  const clients = listClients().filter((c) => c.status !== "archived");
  return (
    <div className="stack" style={{ gap: "1rem" }}>
      <Link href="/settings?tab=connectors" className="h-link">← Конектори</Link>
      <div className="grid2">
        <div className="card stack">
          <h2>Telegram-бот</h2>
          {!token ? (
            <>
              <ol className="steps">
                <li>У Telegram відкрий <b>@BotFather</b> → <b>/newbot</b> → будь-яка назва → юзернейм на <b>bot</b>.</li>
                <li>Скопіюй токен і встав сюди. Ім'я «Джері» і опис система поставить сама.</li>
              </ol>
              <form action={connectTelegramAction} className="inline">
                <input name="token" type="password" placeholder="123456789:AAE…" autoComplete="off" aria-label="Токен бота" />
                <button>Підключити</button>
              </form>
            </>
          ) : (
            <>
              {err && <div className="mono" style={{ color: "var(--bad)" }}>{err}</div>}
              {me && (
                <div className="inline" style={{ flexWrap: "wrap" }}>
                  <span className="tag ok">@{me.username}</span>
                  {me.can_read_all_group_messages
                    ? <span className="tag ok">бачить усі повідомлення в групах</span>
                    : <span className="tag bad">в групах бачить тільки команди</span>}
                </div>
              )}
              {me && !me.can_read_all_group_messages && (
                <div className="callout">
                  <b>Один крок руками</b> (Telegram не дає зробити це з системи): у <b>@BotFather</b> надішли <b>/setprivacy</b> → обери <b>@{me.username}</b> → <b>Disable</b>. Потім онови цю сторінку. Якщо бот уже в групах — видали його звідти і додай знову.
                </div>
              )}
              {hook && (hook.last_error_message
                ? <div className="mono" style={{ color: "var(--warn)" }}>Остання помилка доставки: {hook.last_error_message}</div>
                : <div className="mono" style={{ color: "var(--dim)" }}>Зв'язок з Telegram: ок{hook.pending_update_count ? `, у черзі ${hook.pending_update_count}` : ""}.</div>)}
              {owner ? (
                <>
                  <div className="mono">Твій Telegram прив'язаний: <b>{getSetting("tg.owner_name") || owner}</b>. Пиши або надиктовуй боту в особисті — відповідатиме Джері.</div>
                  <div className="card stack" style={{ background: "var(--bg-input)" }}>
                    <b>Ранкове зведення</b>
                    <div className="mono" style={{ color: "var(--dim)" }}>Щодня в Telegram: прострочені і сьогоднішні задачі, оплати, реклама за вчора, хто потребує уваги. Без ШІ — безкоштовно.</div>
                    <form action={saveDigestAction} className="inline" style={{ flexWrap: "wrap" }}>
                      <label className="inline" style={{ gap: "0.375rem" }}><input type="checkbox" name="on" defaultChecked={digestEnabled()} style={{ width: "auto" }} /> надсилати</label>
                      <input type="time" name="time" defaultValue={digestTime()} style={{ width: "auto" }} aria-label="Час" />
                      <button className="ghost small">Зберегти</button>
                    </form>
                    <div className="inline" style={{ flexWrap: "wrap" }}>
                      <form action={sendDigestNowAction}><SubmitButton className="ghost small" pendingText="Надсилаю…">Надіслати зараз</SubmitButton></form>
                      <form action={sendAvatarsAction}><SubmitButton className="ghost small" pendingText="Надсилаю…">Надіслати аватарки для бота</SubmitButton></form>
                    </div>
                  </div>
                </>
              ) : me ? (
                <div className="stack">
                  <div className="mono">Тепер покажи боту, що ти — це ти (щоб чужі не могли ним керувати):</div>
                  <div><a className="btn" href={`https://t.me/${me.username}?start=${ownerLinkCode()}`} target="_blank" rel="noreferrer">Прив'язати мій Telegram ↗</a></div>
                  <div className="mono" style={{ color: "var(--dim)" }}>Відкриється чат з ботом — натисни «Start». Потім онови цю сторінку.</div>
                </div>
              ) : null}
              <form action={disconnectTelegramAction}><button className="ghost small">Відключити бота</button></form>
            </>
          )}
        </div>
        {token && (
          <div className="card stack">
            <h2>Групи</h2>
            <div className="mono" style={{ color: "var(--dim)" }}>Додай бота в групу з клієнтом — вона з'явиться тут. Обери клієнта, і вся переписка піде в його картку (вкладка «Telegram»). Бот у групах мовчить.</div>
            {chats.length === 0 && <div className="empty">Поки нема груп. Додай бота в групу і напиши там будь-що.</div>}
            {chats.map((c) => (
              <form key={c.chat_id} action={linkTelegramChatAction} className="tg-chat">
                <input type="hidden" name="chat_id" value={c.chat_id} />
                <div style={{ minWidth: 0 }}>
                  <b>{c.title}</b>
                  <div className="mono" style={{ color: "var(--dim)" }}>{c.active ? `${c.messages} повідомл.` : "бота прибрали з групи"}</div>
                </div>
                <div className="inline">
                  <select name="client_id" defaultValue={c.client_id ?? ""} aria-label="Клієнт">
                    <option value="">— не прив'язано —</option>
                    {clients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                  <button className="ghost small">Ок</button>
                </div>
              </form>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

async function VoiceTab() {
  const v = voiceConfig();
  let voices: Voice[] = [];
  let err = "";
  if (v.configured) {
    try { voices = await listVoices(); } catch (e) { err = e instanceof Error ? e.message : "Помилка"; }
  }
  return (
    <div className="stack" style={{ gap: "1rem" }}>
      <Link href="/settings?tab=connectors" className="h-link">← Конектори</Link>
      <div className="grid2">
        <div className="card stack">
          <h2>ElevenLabs: голос і розпізнавання</h2>
          {v.configured ? (
            <div className="inline" style={{ flexWrap: "wrap" }}>
              <span className="tag ok">Ключ збережено</span>
              {v.voiceName && <span className="tag accent">Голос: {v.voiceName}</span>}
              <form action={disconnectVoiceAction}><button className="ghost small">Відключити</button></form>
            </div>
          ) : (
            <div className="mono">Зареєструйся на elevenlabs.io (тариф Starter), у профілі → API Keys створи ключ і встав сюди.</div>
          )}
          <form action={saveVoiceKeyAction} className="inline">
            <input name="key" type="password" placeholder={v.configured ? "новий ключ, якщо треба замінити" : "sk_…"} autoComplete="off" aria-label="Ключ ElevenLabs" />
            <button className="ghost">Зберегти</button>
          </form>
          <div className="mono" style={{ color: "var(--dim)" }}>Ключ лежить тільки в .env на сервері. Розпізнавання і голос списують кредити твого тарифу ElevenLabs.</div>
        </div>
        {v.configured && (
          <form action={saveVoiceChoiceAction} className="card stack">
            <h2>Голос</h2>
            {err && <div className="mono" style={{ color: "var(--bad)" }}>{err}</div>}
            <div className="field">
              <label htmlFor="voice">Яким голосом говорить Джері</label>
              <select id="voice" name="voice" defaultValue={v.voiceId ? `${v.voiceId}|${v.voiceName}` : ""}>
                <option value="">— обери —</option>
                {voices.map((x) => (
                  <option key={x.voice_id} value={`${x.voice_id}|${x.name}`}>
                    {x.name}{x.labels ? ` · ${Object.values(x.labels).filter(Boolean).slice(0, 3).join(", ")}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="model">Модель</label>
              <select id="model" name="model" defaultValue={v.model}>
                {VOICE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </div>
            <div className="mono" style={{ color: "var(--dim)" }}>Голоси з бібліотеки ElevenLabs говорять українською через багатомовну модель. Свій голос можна додати в їхньому кабінеті — він з'явиться в цьому списку.</div>
            <div><button>Зберегти голос</button></div>
          </form>
        )}
      </div>
    </div>
  );
}

async function GoogleTab() {
  const g = googleStatus();
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "ops.alexbentsa.com";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  const redirect = `${proto}://${host}/api/google/callback`;
  const days = g.connectedAt ? Math.floor((Date.now() - +new Date(g.connectedAt)) / 86400_000) : 0;
  return (
    <div className="stack" style={{ gap: "1rem" }}>
    <Link href="/settings?tab=connectors" className="h-link">← Конектори</Link>
    <div className="grid2">
      <div className="card stack">
        <h2>Google: Gmail і Диск</h2>
        {g.connected ? (
          <>
            <div><span className="tag ok">Підключено</span> <b>{g.email}</b></div>
            {!g.calendar && (
              <div className="callout" style={{ borderColor: "var(--warn)" }}>
                <b>Календар:</b> доступ до Google Календаря додали пізніше. Щоб задачі ставились у календар: 1) у Google Cloud увімкни <b>Google Calendar API</b> (APIs &amp; Services → Library → Google Calendar API → Enable); 2) натисни «Перепідключити» нижче і дай дозвіл на календар.
              </div>
            )}
            <form action={driveFullAction} className="callout stack" style={{ gap: "0.5rem" }}>
              <b>Повний доступ до Диску: {g.driveFull ? "увімкнено" : getSetting("google.drive_full") === "on" ? "чекає перепідключення" : "вимкнено"}</b>
              <span className="mono">Потрібен, щоб Джері міг перейменовувати й упорядковувати файли, які ти закинув у папки руками (креативи тощо). Без нього він їх тільки бачить. Ризик: система матиме право змінювати будь-які файли на твоєму Диску — Джері робить це тільки на твоє прохання.</span>
              <div className="inline">
                <input type="hidden" name="on" value={getSetting("google.drive_full") === "on" ? "off" : "on"} />
                <button className="ghost small">{getSetting("google.drive_full") === "on" ? "Вимкнути" : "Увімкнути"}</button>
                {getSetting("google.drive_full") === "on" && !g.driveFull && <a href="/api/google/connect" className="btn small">Перепідключити зараз</a>}
              </div>
            </form>
            {!g.driveAll && (
              <div className="callout" style={{ borderColor: "var(--warn)" }}>
                <b>Диск:</b> зараз система бачить тільки файли, які створила сама. Щоб Джері бачив усе, що ти закидаєш у папки клієнтів руками (креативи, документи), натисни «Перепідключити» нижче і дай дозвіл «переглядати файли на Диску». Писати система й далі буде тільки у свої папки.
              </div>
            )}
            <div className="mono">Підключено {days === 0 ? "сьогодні" : `${days} дн. тому`}. Поки застосунок Google у тестовому режимі, доступ живе ~7 днів — тоді просто натисни «Перепідключити».</div>
            {g.error && <div className="mono" style={{ color: "var(--warn)" }}>{g.error}</div>}
            <div className="inline" style={{ flexWrap: "wrap" }}>
              <a href="/api/google/connect" className="btn">Перепідключити</a>
              <form action={disconnectGoogleAction}><button className="ghost">Відключити</button></form>
            </div>
            <BackupBlock />
          </>
        ) : g.configured ? (
          <>
            <div className="mono">Ключі є. Натисни, увійди своєю поштою і дозволь доступ (Google попередить, що застосунок не перевірений, — це твій власний, тисни «Продовжити»).</div>
            <div><a href="/api/google/connect" className="btn">Підключити Google</a></div>
          </>
        ) : (
          <div className="mono">Спершу встав Client ID і Client secret з Google Cloud (у блоці «Ключі Google Cloud»).</div>
        )}
        <div className="mono" style={{ color: "var(--dim)" }}>Що дає: папки клієнтів на Диску створюються самі; у картці клієнта — вкладка «Пошта» з листуванням, відповіддю і збереженням листів у матеріали.</div>
      </div>
      <div className="card stack">
        <h2>Ключі Google Cloud</h2>
        {g.configured ? (
          <>
            <div><span className="tag ok">Збережено</span> <span className="mono">Client ID …{g.clientId.replace(/\.apps\.googleusercontent\.com$/, "").slice(-6)}</span></div>
            <details className="stack">
              <summary className="mono" style={{ color: "var(--link)" }}>Змінити ключі</summary>
              <KeysForm redirect={redirect} configured />
            </details>
          </>
        ) : (
          <KeysForm redirect={redirect} configured={false} />
        )}
        <div className="mono" style={{ color: "var(--dim)" }}>Зберігаються тільки в .env на сервері.</div>
      </div>
    </div>
    </div>
  );
}

function KeysForm({ redirect, configured }: { redirect: string; configured: boolean }) {
  return (
    <form action={saveGoogleClientAction} className="stack">
      <div className="field">
        <label htmlFor="g_redirect">Authorized redirect URI (встав у Google Cloud)</label>
        <input id="g_redirect" readOnly value={redirect} />
      </div>
      <div className="field">
        <label htmlFor="client_id">Client ID</label>
        <input id="client_id" name="client_id" placeholder="…apps.googleusercontent.com" required autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor="client_secret">Client secret {configured && <span className="mono">(збережено — залиш порожнім, щоб не міняти)</span>}</label>
        <input id="client_secret" name="client_secret" type="password" placeholder="GOCSPX-…" autoComplete="off" />
      </div>
      <div><button className="ghost">Зберегти ключі</button></div>
    </form>
  );
}

function Messages() {
  const list = listMsgTemplates();
  const rules = getSetting("msg.rules")?.trim() || MSG_RULES_DEFAULT;
  const tplForm = (t?: MsgTemplate) => (
    <form action={saveMsgTemplateAction} className="stack" style={{ gap: "0.625rem" }}>
      {t && <input type="hidden" name="id" value={t.id} />}
      <div className="grid2">
        <label className="field cm-field"><span>Назва</span><input name="title" defaultValue={t?.title} required placeholder="Запуск реклами" /></label>
        <label className="field cm-field"><span>Коли</span><input name="when_hint" defaultValue={t?.when_hint} placeholder="реклама запущена" /></label>
      </div>
      <label className="field cm-field"><span>Структура — що і в якому порядку</span><VoiceTextarea name="guide" defaultValue={t?.guide} rows={9} placeholder={"1. Що зробили одним реченням\n2. Чого чекати\n3. Що потрібно від клієнта\n4. Коли наступний звіт"} /></label>
      <label className="field cm-field"><span>Приклад вдалого повідомлення (Джері бере стиль і довжину, не факти)</span><VoiceTextarea name="example" defaultValue={t?.example} rows={8} /></label>
      <div className="inline"><button className="small">Зберегти</button></div>
    </form>
  );
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="mono">Шаблони для кнопки «Повідомлення клієнту» у задачі і для Джері в чаті («підготуй повідомлення клієнту»). Джері пише чернетку строго по структурі, бере цифри з бази і тон — з переписки в групі клієнта.</div>
      <div className="panel">
        <div className="panel-head"><h2>Загальні правила тону</h2></div>
        <form action={saveMsgRulesAction} className="stack" style={{ gap: "0.625rem", padding: "0 1.125rem 1rem" }}>
          <VoiceTextarea name="rules" defaultValue={rules} rows={10} aria-label="Правила" />
          <div className="inline"><button className="small">Зберегти</button><span className="mono">порожнє — повернуться стандартні</span></div>
        </form>
      </div>
      {list.map((t) => (
        <details key={t.id} className="panel">
          <summary className="panel-head" style={{ cursor: "pointer" }}><h2>{t.title}</h2><span className="mono">{t.when_hint}</span></summary>
          <div style={{ padding: "0 1.125rem 1rem" }} className="stack">
            {tplForm(t)}
            <form action={deleteMsgTemplateAction}><input type="hidden" name="id" value={t.id} /><button className="ghost small tm-danger">Видалити шаблон</button></form>
          </div>
        </details>
      ))}
      <details className="panel">
        <summary className="panel-head" style={{ cursor: "pointer" }}><h2>+ Новий шаблон</h2></summary>
        <div style={{ padding: "0 1.125rem 1rem" }}>{tplForm()}</div>
      </details>
    </div>
  );
}

function Catalog() {
  const tools = listTools();
  const cats = Object.keys(TOOL_CATEGORY_LABEL) as ToolCategory[];
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="mono">Ці списки з'являються у вкладках послуг клієнта (яка CRM, на чому сайт тощо). Нове можна додати тут або просто вписати в картці клієнта.</div>
      <div className="grid2">
        {cats.map((cat) => (
          <div key={cat} className="panel">
            <div className="panel-head"><h2>{TOOL_CATEGORY_LABEL[cat]}</h2><span className="mono">{tools.filter((t) => t.category === cat).length}</span></div>
            <div className="tool-list">
              {tools.filter((t) => t.category === cat).map((t) => (
                <form key={t.id} action={deleteToolAction} className="tool-chip">
                  <input type="hidden" name="id" value={t.id} />
                  {t.url ? <a href={t.url} target="_blank" rel="noreferrer">{t.name}</a> : <span>{t.name}</span>}
                  <button className="tool-x" title="Видалити з довідника" aria-label={`Видалити ${t.name}`}>×</button>
                </form>
              ))}
            </div>
            <form action={addToolAction} className="inline" style={{ padding: "0 1.125rem 1rem" }}>
              <input type="hidden" name="category" value={cat} />
              <input name="name" placeholder="Додати…" required aria-label="Назва" />
              <button className="ghost small">+</button>
            </form>
          </div>
        ))}
      </div>
    </div>
  );
}

function Access() {
  const key = getApiKey();
  return (
    <div className="grid2">
      <div className="card stack">
        <h2>Ключ Anthropic API</h2>
        <div className="mono">Ключ: {key ? <span style={{ color: "var(--ok)" }}>{maskKey(key)}</span> : <span style={{ color: "var(--warn)" }}>не задано</span>}</div>
        <form action={saveKeyAction} className="stack">
          <input name="key" type="password" autoComplete="off" placeholder="sk-ant-…" required aria-label="Ключ API" />
          <button className="ghost">{key ? "Замінити ключ" : "Зберегти ключ"}</button>
        </form>
        {key && <form action={testKeyAction}><button className="ghost small">Перевірити ключ</button></form>}
        <div className="mono" style={{ color: "var(--dim)" }}>Зберігається тільки в .env на сервері. Витрати — platform.claude.com → Витрати.</div>
      </div>
      <div className="card stack">
        <h2>Вхід</h2>
        <div className="mono" style={{ color: "var(--dim)" }}>Пароль + кнопка «Це я» в Telegram (Джері пише тобі при кожному вході). Якщо Telegram недоступний — пускає за паролем і пише про це в журнал. Сесія «Запамʼятати» — 7 днів.</div>
        <form action={tgConfirmToggleAction} className="inline">
          <input type="hidden" name="on" value={tgConfirmOn() ? "0" : "1"} />
          <span>{tgConfirmOn() ? "✅ Підтвердження в Telegram увімкнено" : getSetting("auth.tg_confirm") === "off" ? "Вимкнено — вхід лише паролем" : "Не працює: спершу підключи Telegram і привʼяжи себе (Конектори → Telegram)"}</span>
          {(tgConfirmOn() || getSetting("auth.tg_confirm") === "off") && <button className="ghost small">{tgConfirmOn() ? "Вимкнути" : "Увімкнути"}</button>}
        </form>
        <form action={logoutEverywhereAction}><button className="ghost small danger-text">Вийти на всіх пристроях</button></form>
      </div>
      <div className="card stack">
        <h2>Доступ для Claude (розробка)</h2>
        <div className="mono" style={{ color: "var(--dim)" }}>Окремий ключ, щоб Claude, який будує систему, міг заходити сюди і перевіряти, як усе працює. Пароль входу йому не потрібен. Вимкнути можна будь-коли.</div>
        <AgentAccess active={hasAgentToken()} />
        {agentTokenExpires() && <div className="mono">Діє до {new Date(agentTokenExpires()!).toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv" })} ({AGENT_TOKEN_DAYS} днів від створення). Потім — згенерувати новий.</div>}
      </div>
      <div className="card stack">
        <h2>Конектор для Claude (MCP)</h2>
        <div className="mono" style={{ color: "var(--dim)" }}>Щоб Claude в чаті (claude.ai, телефон, Desktop) керував Client Ops. У claude.ai: Налаштування → Конектори → «Додати свій конектор», адреса https://ops.alexbentsa.com/mcp, у заголовках Authorization: Bearer і цей ключ. Видалення, бюджети й повідомлення клієнтам — тільки з підтвердженням; кожен виклик у журналі (Джері: «що робив конектор»). Вимкнути — кнопкою тут або тумблером у Можливостях.</div>
        <AgentAccess active={hasMcpToken()} kind="mcp" />
      </div>
      <div className="card stack">
        <h2>iPhone: оновлення по повітрю</h2>
        <div className="mono" style={{ color: "var(--dim)" }}>Сервер сам публікує оновлення додатку, коли змінюється код iPhone (без GitHub Actions). Потрібен токен Expo (робот у alex689s-team, лежить у Bitwarden).</div>
        <div className="mono">Токен: {hasExpoToken() ? <span style={{ color: "var(--ok)" }}>збережено</span> : <span style={{ color: "var(--warn)" }}>не задано</span>}</div>
        <form action={saveExpoTokenAction} className="inline">
          <input name="key" type="password" autoComplete="off" placeholder={hasExpoToken() ? "новий токен, якщо треба замінити" : "токен Expo"} aria-label="Токен Expo" />
          <button className="ghost">Зберегти</button>
        </form>
        {hasExpoToken() && <form action={runOtaAction}><button className="ghost small">Оновити iPhone зараз</button></form>}
        {otaLog().map((l, i) => <div key={i} className="mono" style={{ color: "var(--dim)" }}>{l}</div>)}
      </div>
    </div>
  );
}

// Скільки коштує Claude API: сьогодні, місяць, по функціях / моделях / днях, ліміт з тривогою в Telegram
function Usage() {
  const u = usageSummary();
  const limit = Number(getSetting("usage.limit_month")) || 0;
  const usd = (v: number) => `${v < 1 ? v.toFixed(3) : v.toFixed(2)} $`;
  const max = Math.max(...u.byDay.map((d) => d.cost), 0.0001);
  return (
    <section className="stack" style={{ gap: "1rem" }}>
      <div className="kpis meta-kpis">
        <div className="kpi"><div className="n">{usd(u.today)}</div><div className="l">сьогодні</div></div>
        <div className="kpi"><div className="n" style={limit && u.month >= limit * 0.8 ? { color: "var(--bad)" } : undefined}>{usd(u.month)}</div><div className="l">цей місяць{limit ? ` з ${limit} $` : ""}</div></div>
        <div className="kpi"><div className="n">{u.calls}</div><div className="l">викликів за місяць</div></div>
        <div className="kpi"><div className="n">{u.calls ? usd(u.month / u.calls) : "—"}</div><div className="l">в середньому за виклик</div></div>
      </div>
      {u.byDay.length > 0 && (
        <div className="card">
          <b>По днях (30 днів)</b>
          <div className="us-bars">{u.byDay.map((d) => <i key={d.day} title={`${d.day}: ${usd(d.cost)}`} style={{ height: `${Math.max(3, (d.cost / max) * 100)}%` }} />)}</div>
        </div>
      )}
      <div className="card">
        <b>На що пішло цього місяця</b>
        {u.byFeature.length ? (
          <div className="table-wrap"><table><thead><tr><th>Що</th><th className="num">$</th><th className="num">Викликів</th><th className="num">Токени вх. / вих.</th></tr></thead>
            <tbody>{u.byFeature.map((f) => <tr key={f.feature}><td>{f.feature || "інше"}</td><td className="num">{usd(f.cost)}</td><td className="num">{f.n}</td><td className="num">{Math.round(f.tin / 1000)}k / {Math.round(f.tout / 1000)}k</td></tr>)}</tbody>
          </table></div>
        ) : <p className="mono">Ще нічого не записано — облік почався з цього оновлення.</p>}
        {u.byClient.length > 0 && <p className="mono">По клієнтах (чат Джері в картці, черга Підтверди): {u.byClient.map((c) => `${c.name} — ${usd(c.cost)}`).join(" · ")}</p>}
        {u.byModel.length > 0 && <p className="mono">Моделі: {u.byModel.map((m) => `${m.model} — ${usd(m.cost)} (${m.n})`).join(" · ")}</p>}
      </div>
      <form action={saveUsageLimitAction} className="card stack" style={{ gap: "0.5rem" }}>
        <b>Ліміт на місяць</b>
        <span className="mono">На 80% і 100% — повідомлення тобі в Telegram. Нічого не вимикається само.</span>
        <div className="inline"><input name="limit" defaultValue={limit || ""} placeholder="напр. 50" inputMode="decimal" style={{ width: "8rem" }} aria-label="Ліміт, $" /><span>$</span><SubmitButton className="ghost small">Зберегти</SubmitButton></div>
      </form>
      <p className="mono">Оцінка за прайсом Anthropic (жовтень 2026): Opus 5.5 — 4 / 20 $, Sonnet 5.5 — 2 / 10 $, Haiku 5.5 — 0.1 / 0.5 $, Fable 5.1 — 10 / 50 $ за 1 млн токенів (вхід / вихід), пошук в інтернеті — 1 цент. Точний рахунок — у platform.claude.com.</p>
    </section>
  );
}

// Трекер користування: що відкриваєш, на що тиснеш, чого не чіпав — щоб прибирати зайве і бачити неефективне
function Use() {
  const views = topViews(14), clicks = topClicks(14), unused = unusedSections(14);
  const since = trackingSince();
  const maxV = Math.max(1, ...views.map((v) => v.n));
  return (
    <div className="use-grid">
      <section className="card stack" style={{ gap: "0.5rem" }}>
        <b>Що відкриваєш · 14 днів</b>
        <span className="mono">рахується з {since ? fmtDate(since) : "сьогодні"}</span>
        {views.length ? views.slice(0, 20).map((v) => (
          <div key={v.path} className="use-row"><span className="grow">{pathLabel(v.path)}</span><span className="use-bar"><i style={{ width: `${(v.n / maxV) * 100}%` }} /></span><span className="mono">{v.n} · {v.days} дн.</span></div>
        )) : <p className="mono">Ще нічого — зазирни через кілька днів.</p>}
      </section>
      <section className="card stack" style={{ gap: "0.5rem" }}>
        <b>На що тиснеш · 14 днів</b>
        {clicks.length ? clicks.slice(0, 20).map((c) => (
          <div key={c.path + c.label} className="use-row"><span className="grow"><b>{c.label}</b><span className="mono"> · {pathLabel(c.path)}</span></span><span className="mono">{c.n}</span></div>
        )) : <p className="mono">Ще нічого.</p>}
      </section>
      <section className="card stack" style={{ gap: "0.5rem" }}>
        <b>Не відкривав · 14 днів</b>
        <span className="mono">Кандидати прибрати або сховати. Скажи Claude: «прибери те, чим не користуюсь».</span>
        {unused.length ? <ul className="use-list">{unused.map((u) => <li key={u}>{u}</li>)}</ul> : <p className="mono">Користуєшся всім.</p>}
      </section>
    </div>
  );
}

function System() {
  const s = systemInfo();
  const kv = (label: string, value: React.ReactNode) => <div><dt>{label}</dt><dd>{value}</dd></div>;
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Link href="/journal" className="card inline h-link" style={{ justifyContent: "space-between" }}><span><b>Журнал системи</b> <span className="mono">помилки, запити «доробити», оновлення — для Claude</span></span><span className="mono">відкрити</span></Link>
      <div className="grid2">
        <dl className="card kv">
          {kv("Версія", <span className="mono" style={{ color: "var(--text)" }}>{s.commit ?? "—"}</span>)}
          {kv("Остання зміна", s.commitMessage ?? "—")}
          {kv("Коли", s.commitDate ? new Date(s.commitDate).toLocaleString("uk-UA") : "—")}
        </dl>
        <dl className="card kv">
          {kv("Працює без перезапуску", `${s.uptimeMin} хв`)}
          {kv("Часовий пояс сервера", s.tz)}
          {kv("Розмір бази", s.dbKb !== null ? `${s.dbKb} КБ` : "—")}
          {kv("Джері", `${s.agent.model} · ${s.agent.effort} · ключ ${s.agent.hasKey ? "є" : "нема"}`)}
        </dl>
      </div>
      <div className="grid2">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Записи</th><th className="num">Кількість</th></tr></thead>
            <tbody>{Object.entries(s.counts).map(([t, n]) => t === "ideas"
              ? <tr key={t}><td>Ідеї (нові, як на сторінці «Ідеї»)</td><td className="num" title={`усього ${n}, з них ${n - s.ideasNew} використані або відкинуті`}>{s.ideasNew}{n > s.ideasNew ? ` · ще ${n - s.ideasNew} у використаних` : ""}</td></tr>
              : <tr key={t}><td>{TABLE_LABEL[t] ?? t}</td><td className="num">{n}</td></tr>)}</tbody>
          </table>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Копії на сервері (щодня 03:30 Київ, 14 шт.)</th><th className="num">Розмір</th></tr></thead>
            <tbody>{s.backups.length ? s.backups.map((b) => <tr key={b.name}><td>{b.name}</td><td className="num">{b.kb} КБ</td></tr>) : <tr><td colSpan={2} style={{ color: "var(--dim)" }}>Ще не було (перший — сьогодні вночі).</td></tr>}</tbody>
          </table>
          <div className="mono" style={{ padding: "0.5rem 0.75rem" }}>
            Копія поза сервером — Google Диск «_Бекапи бази», щодня 04:00 Київ, 30 шт. (тільки якщо Google підключено і тумблер «Бекап» увімкнено). Перед оновленням з новими міграціями — ще копія в predeploy/ (10 шт.).
            {(() => { const v = lastBackupCheck(); return v ? <><br />Перевірка відновлення ({new Date(v.at).toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv" })}): {v.ok ? "✅" : "⚠️"} {v.file} — {v.note}</> : <><br />Перевірка відновлення: щомісяця 2-го числа (ще не було).</>; })()}
          </div>
        </div>
      </div>
      <div className="card">
        <div className="chart-title"><span>Журнал оновлень</span></div>
        <pre className="material" style={{ maxHeight: 260 }}>{s.updateLog?.join("\n") || "Записів нема."}</pre>
      </div>
      <div className="card">
        <div className="chart-title"><span>Останні помилки</span><b>{s.errors.length}</b></div>
        {s.errors.length ? s.errors.slice(0, 10).map((e, i) => <div key={i} className="mono" style={{ padding: "6px 0", borderTop: i ? "1px solid var(--line)" : undefined }}>{new Date(e.at).toLocaleString("uk-UA")} · {e.where} · {e.message}</div>) : <div className="mono" style={{ color: "var(--dim)" }}>Помилок нема.</div>}
      </div>
    </div>
  );
}

// Бекап бази на Google Диск — щодня о 04:00 сам, тут — стан і «зробити зараз»
function BackupBlock() {
  const b = backupInfo();
  const url = backupFolderUrl();
  return (
    <div className="card stack" style={{ background: "var(--bg-input)" }}>
      <b>Бекап бази на Диск</b>
      <div className="mono" style={{ color: "var(--dim)" }}>Щодня о 04:00 копія всієї бази летить у «Client Ops — клієнти» → «_Бекапи бази» (30 останніх). Ключі (.env) туди не потрапляють.</div>
      {b.last
        ? <div className="mono">Останній: {new Date(b.last).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}{b.size ? ` · ${(Number(b.size) / 1024 / 1024).toFixed(1)} МБ` : ""}</div>
        : <div className="mono">Ще не було.</div>}
      {b.error && <div className="mono" style={{ color: "var(--bad)" }}>Помилка: {b.error}</div>}
      <div className="inline" style={{ flexWrap: "wrap" }}>
        <form action={backupNowAction}><SubmitButton className="ghost small" pendingText="Роблю бекап…">Зробити бекап зараз</SubmitButton></form>
        {url && <a href={url} target="_blank" rel="noreferrer" className="btn ghost small">Папка з бекапами ↗</a>}
      </div>
    </div>
  );
}

// Тумблери: що Джері може і що система робить сама. Групи згорнуті, рядок = одна назва, пояснення — під «?»
function Caps() {
  const ts = tipStats();
  type R = { name: string; on: boolean; label: string; desc: string };
  const Row = ({ name, on, label, desc }: R) => (
    <label className="cap-row" title={desc}>
      <input type="checkbox" name={name} defaultChecked={on} className="cap-toggle" />
      <span className="cap-name">{label}</span>
      {paid(desc) && <span className="tag warn">платно</span>}
      <span className="cap-q" title={desc}>?</span>
    </label>
  );
  const Group = ({ title, rows, extra }: { title: string; rows: R[]; extra?: ReactNode }) => (
    <details className="card cap-group">
      <summary><b>{title}</b><span className="cap-count">{rows.filter((r) => r.on).length} з {rows.length}</span></summary>
      {rows.map((r) => <Row key={r.name} {...r} />)}
      {extra}
    </details>
  );
  const autoRows = (keys: readonly string[]): R[] => AUTO.filter((a) => keys.includes(a.key)).map((a) => ({ name: `auto.${a.key}`, on: autoOn(a.key), label: a.label, desc: a.desc }));
  return (
    <form action={saveCapsAction} className="stack" style={{ gap: "0.75rem", maxWidth: "44rem" }}>
      <div className="mono" style={{ color: "var(--dim)" }}>Сюди можна не заходити: скажи Джері «вимкни поради» чи «що в мене платне увімкнено» — він перемкне сам. Наведи на рядок, щоб побачити, що він робить.</div>
      {AUTO_GROUPS.map((g) => (
        <Group key={g.title} title={g.title} rows={autoRows(g.keys)} extra={g.title === "Джері сам" ? (
          <div className="stack" style={{ gap: "0.75rem", paddingTop: "0.75rem" }}>
            <label className="stack" style={{ gap: "0.375rem" }}>
              <b>Як часто поради</b>
              <select name="tips.every" defaultValue={String(tipEvery())}>
                {TIP_EVERY.map((m) => <option key={m} value={m}>{m < 60 ? `раз на ${m} хв` : `раз на ${m / 60} год`}</option>)}
              </select>
              <small style={{ color: "var(--dim)" }}>Показані: {ts.shown} з {ts.total}, нових у запасі {ts.unseen}.</small>
            </label>
            <div><TipNowButton /></div>
            <label className="stack" style={{ gap: "0.375rem" }}>
              <b>Словник для диктування</b>
              <textarea name="voice.vocab" defaultValue={getSetting("voice.vocab") ?? ""} rows={3} placeholder={"ProVector\nВласна справа 2.0\nKeyCRM"} />
            </label>
          </div>
        ) : undefined} />
      ))}
      <Group title="Що Джері може робити" rows={CAPS.map((c) => ({ name: `cap.${c.key}`, on: capOn(c.key), label: c.label, desc: c.desc }))} />
      <div className="cap-save"><SubmitButton>Зберегти</SubmitButton></div>
    </form>
  );
}

// GitHub: токен тільки на читання (fine-grained), щоб Джері бачив і приватні репозиторії
function GithubTab() {
  const token = githubToken();
  return (
    <div className="stack" style={{ gap: "1rem" }}>
      <Link href="/settings?tab=connectors" className="h-link">← Конектори</Link>
      <div className="card stack" style={{ maxWidth: "46rem" }}>
        <h2>GitHub — тільки читання</h2>
        {!token ? (
          <>
            <ol className="steps">
              <li>Відкрий <b>github.com/settings/personal-access-tokens/new</b> (Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token).</li>
              <li>Назва: «Client Ops — Джері». Expiration: <b>1 рік</b> (або скільки хочеш — система скаже, коли перестане працювати).</li>
              <li>Repository access: <b>All repositories</b> (або тільки потрібні).</li>
              <li>Permissions → Repository permissions: <b>Contents — Read-only</b>, <b>Issues — Read-only</b>, <b>Pull requests — Read-only</b> (Metadata стане Read-only сама). Більше нічого не вмикай.</li>
              <li>Generate token → скопіюй (видно тільки раз) → встав сюди.</li>
            </ol>
            <form action={connectGithubAction} className="inline">
              <input name="token" type="password" placeholder="github_pat_…" autoComplete="off" aria-label="Токен GitHub" />
              <button>Підключити</button>
            </form>
            <div className="mono" style={{ color: "var(--dim)" }}>Токен перевіряється і лежить тільки в .env на сервері. Джері нічого не змінює в репозиторіях — лише читає.</div>
          </>
        ) : (
          <>
            <div className="inline" style={{ flexWrap: "wrap" }}><span className="tag ok">Підключено</span>{githubLogin() && <b>{githubLogin()}</b>}</div>
            <div className="mono">Скажи Джері: «глянь мій репозиторій …», «що змінилось у … за тиждень», «знайди в коді, де …».</div>
            <form action={disconnectGithubAction}><button className="ghost small">Відключити</button></form>
          </>
        )}
      </div>
    </div>
  );
}
