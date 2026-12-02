import SubmitButton from "@/components/SubmitButton";
import { CopyText } from "@/app/startups/[id]/CopyText";
import { CopyBig } from "./ProductClient";
import { connectCheckAction, connectGuideAction, connectProjectAction, productSecretAction } from "./actions";
import { guideAt, guideBuilding, guideOf, standard } from "@/lib/connectGuide";
import AutoRefresh from "@/components/AutoRefresh";
import { WORKFLOW_PATH, type Steps } from "@/lib/connectStatus";
import { githubToken, listRepos } from "@/lib/github";
import { FIX_WORKFLOW_YAML, kitText } from "@/lib/products";
import { getSetting } from "@/lib/repo/settings";
import type { Product } from "@/lib/repo/products";

// Майстер підключення проєкту до Client Ops (Проєкти → проєкт → «Звʼязок»): репозиторій → секрет → інструкція → автолагодження.
// Стан кожного кроку рахується з даних (lib/connectStatus.ts).
type RepoOpt = { repo: string; about: string | null };
const g = globalThis as unknown as { __repos?: { at: number; list: RepoOpt[] } };
async function repoOptions(): Promise<RepoOpt[]> {
  if (!githubToken()) return [];
  if (g.__repos && Date.now() - g.__repos.at < 10 * 60_000) return g.__repos.list;
  try { const list = (await listRepos()).map((r) => ({ repo: r.repo, about: r.about })); g.__repos = { at: Date.now(), list }; return list; } catch { return g.__repos?.list ?? []; }
}
export function RepoInput({ value, name = "repo" }: { value?: string; name?: string }) {
  return <input name={name} list="my-repos" defaultValue={value} placeholder="Репозиторій GitHub: owner/назва або посилання" autoCapitalize="off" />;
}
export async function RepoList() {
  const repos = await repoOptions();
  return <datalist id="my-repos">{repos.map((r) => <option key={r.repo} value={r.repo}>{r.about ?? ""}</option>)}</datalist>;
}

export default async function ConnectWizard({ p, s, kit, host }: { p: Product; s: Steps; kit: Product | undefined; host: string }) {
  const once = getSetting(`app.secret_once.${p.id}`) || "";
  const url = `${host}/api/app/${p.id}`;
  const guide = kit ? kitText(kit, host).replaceAll("<PRODUCT_ID>", String(p.id)) : "";
  const hid = <input type="hidden" name="product_id" value={p.id} />;
  const own = guideOf(p.id);
  const std = standard(p);
  const Mark = ({ ok }: { ok: boolean | null }) => <span className={`cn-mark${ok ? " ok" : ""}`}>{ok ? "✓" : "○"}</span>;
  return (
    <div className="stack cn-wiz" style={{ gap: "1rem" }}>
      <RepoList />
      <div className="cn-std">
        <b>Стандарт · {std.filter((x) => x.ok).length} з {std.length}</b>
        <span className="mono">Що кожна система обовʼязково передає в Client Ops. Галочки ставляться самі, коли дані реально приходять.</span>
        <div className="cn-steps">{std.map((x) => <span key={x.key} className={`cn-step${x.ok ? " ok" : ""}`} title={x.why}>{x.ok ? "✓" : "○"} {x.label}</span>)}</div>
      </div>
      <div className="cn-w">
        <Mark ok={!!s.repo} />
        <div className="stack" style={{ gap: "0.375rem" }}>
          <b>1. Репозиторій на GitHub</b>
          <form action={connectProjectAction} className="inline" style={{ flexWrap: "wrap" }}>{hid}<RepoInput value={s.repo ?? ""} /><SubmitButton className="small ghost">Зберегти</SubmitButton></form>
          <span className="mono">Звідси Claude лагодитиме помилки. Нема на GitHub — спершу залий туди проєкт.</span>
          {!githubToken() && <span className="mono warn-text">Список твоїх репо не підтягується: не підключено GitHub-токен (Налаштування → Конектори → GitHub). Поки впиши вручну: owner/назва.</span>}
        </div>
      </div>
      <div className="cn-w">
        <Mark ok={s.secret} />
        <div className="stack" style={{ gap: "0.375rem" }}>
          <b>2. Адреса і секрет</b>
          <div className="inline" style={{ flexWrap: "wrap" }}><span className="mono" style={{ overflowWrap: "anywhere" }}>PRODUCT_ID = {p.id} · {url}</span><CopyText text={url} label="Копіювати адресу" /></div>
          {once ? (
            <div className="inline" style={{ flexWrap: "wrap" }}>
              <span className="mono">Секрет ••••{once.slice(-4)}</span><CopyText text={once} label="Копіювати секрет" />
              <form action={productSecretAction}>{hid}<input type="hidden" name="op" value="hide" /><button className="ghost small">Вставив — сховати</button></form>
            </div>
          ) : (
            <form action={productSecretAction} className="inline" style={{ flexWrap: "wrap" }}>{hid}
              <span className="mono">{s.secret ? "Секрет є (показується один раз). Новий зламає старе підключення." : "Секрету ще нема."}</span>
              <button className="ghost small">{s.secret ? "Новий секрет" : "Створити секрет"}</button>
            </form>
          )}
          <span className="mono">Секрет клади в секрети самого проєкту (не в код і не в чат).</span>
        </div>
      </div>
      <div className="cn-w">
        <Mark ok={s.events} />
        <div className="stack" style={{ gap: "0.375rem" }}>
          <b>3. Інструкція → проєкт почне слати дані</b>
          {own ? (
            <div className="inline" style={{ flexWrap: "wrap" }}>
              <CopyBig text={own} label="Копіювати інструкцію під цю систему" />
              <form action={connectGuideAction}>{hid}<SubmitButton className="ghost small" pendingText="Складаю… (до 2 хв)">Перескласти</SubmitButton></form>
              <span className="mono">складено {guideAt(p.id).slice(0, 10).split("-").reverse().join(".")}</span>
            </div>
          ) : guideBuilding(p) ? (
            <div className="inline" style={{ flexWrap: "wrap" }}><AutoRefresh every={10_000} /><span className="tag accent">Складаю інструкцію під цю систему… (1–2 хв, оновиться сама)</span></div>
          ) : (
            <div className="inline" style={{ flexWrap: "wrap" }}>
              <form action={connectGuideAction}>{hid}<SubmitButton className="small" pendingText="Складаю… (до 2 хв)">Скласти інструкцію під цю систему</SubmitButton></form>
              {guide && <CopyBig text={guide} label="або загальну" />}
            </div>
          )}
          {getSetting(`connect.guide_err.${p.id}`) ? <span className="mono bad">Не вдалось: {getSetting(`connect.guide_err.${p.id}`)}</span> : null}
          {(() => { const [at, why] = (getSetting(`app.reject.${p.id}`) ?? "").split("|"); return why && (!p.last_event_at || at > p.last_event_at.replace(" ", "T")) ? <span className="mono bad">Остання відмова {new Date(at).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}: {why}</span> : null; })()}
          <span className="mono">Client Ops бере паспорт цієї системи і складає інструкцію саме під неї — з обовʼязковим стандартом вище.</span>
          <span className="mono">Встав у Claude Code в репозиторії {s.repo ?? "проєкту"}. Готово, коли проєкт надішле першу подію (кнопка «Тестова подія» в його адмінці) — тут стане ✓.</span>
        </div>
      </div>
      <div className="cn-w">
        <Mark ok={s.autofix} />
        <div className="stack" style={{ gap: "0.375rem" }}>
          <b>4. Автолагодження (Claude сам)</b>
          <span className="mono">
            {s.autofix === true ? `Файл ${WORKFLOW_PATH} є в репозиторії ✓` : s.autofix === false ? `Файлу ${WORKFLOW_PATH} ще нема — його додасть Claude з інструкції (крок 3).` : !s.repo ? "Спершу крок 1." : "Не вдалось перевірити: потрібен GitHub-токен (Налаштування → Конектори)."}
          </span>
          {s.autofixOld && (
            <div className="inline" style={{ flexWrap: "wrap" }}>
              <span className="mono warn-text">Файл старий: Claude лагодить, але не зливає сам — виправлення застрягає. Скопіюй і встав у чат Claude Code цього проєкту.</span>
              <CopyBig text={`Заміни файл ${WORKFLOW_PATH} повністю на текст нижче, закоміть і злий у main (без PR на погодження — це файл автолагодження Client Ops: Claude тепер сам зливає виправлення і пише підсумок простими словами).\n\n\`\`\`yaml\n${FIX_WORKFLOW_YAML}\`\`\``} label="Копіювати промпт оновлення" />
            </div>
          )}
          <span className="mono">Один раз у репозиторії: встановити Claude GitHub App, додати секрет ANTHROPIC_API_KEY (Settings → Secrets → Actions). Мітку client-ops-fix Client Ops створює сам, коли вибираєш репо.</span>
          {s.repo && <form action={connectCheckAction}>{hid}<SubmitButton className="ghost small" pendingText="Перевіряю…">Перевірити</SubmitButton></form>}
        </div>
      </div>
    </div>
  );
}
