import Link from "next/link";
import Pop from "@/components/Pop";
import SubmitButton from "@/components/SubmitButton";
import { CopyText } from "@/app/startups/[id]/CopyText";
import { CopyBig } from "../products/ProductClient";
import { connectCheckAction, connectProjectAction, productSecretAction } from "../products/actions";
import { projectSteps, WORKFLOW_PATH } from "@/lib/connectStatus";
import { githubToken, listRepos } from "@/lib/github";
import { kitText } from "@/lib/products";
import { getSetting } from "@/lib/repo/settings";
import type { Product } from "@/lib/repo/products";

// Мої проєкти: список з кроками підключення (репозиторій → секрет → дані йдуть → автолагодження) і майстер на кожен
type RepoOpt = { repo: string; about: string | null };
const g = globalThis as unknown as { __repos?: { at: number; list: RepoOpt[] } };
async function repoOptions(): Promise<RepoOpt[]> {
  if (!githubToken()) return [];
  if (g.__repos && Date.now() - g.__repos.at < 10 * 60_000) return g.__repos.list;
  try { const list = (await listRepos()).map((r) => ({ repo: r.repo, about: r.about })); g.__repos = { at: Date.now(), list }; return list; } catch { return g.__repos?.list ?? []; }
}

const STEP = ["Репозиторій", "Секрет", "Дані йдуть", "Автолагодження"];

export default async function Projects({ products, kit, host, open }: { products: Product[]; kit: Product | undefined; host: string; open?: number }) {
  const list = products.filter((p) => p.kind !== "kit");
  const rows = await Promise.all(list.map(async (p) => ({ p, s: await projectSteps(p) })));
  const repos = await repoOptions();
  const full = rows.filter((r) => r.s.done === 4).length;
  return (
    <section className="card stack" id="projects" style={{ gap: "0.75rem" }}>
      <div className="inline" style={{ flexWrap: "wrap", gap: "0.5rem" }}>
        <b className="grow">Мої проєкти · підключено повністю {full} з {rows.length}</b>
        <Pop className="pop-trigger pop-inline" title="Новий проєкт" trigger={<span className="btn small">+ Проєкт</span>}>
          <form action={connectProjectAction} className="stack" style={{ gap: "0.5rem" }}>
            <input name="name" placeholder="Назва: Oselya CRM, сайт ProVector…" required />
            <RepoInput repos={repos} />
            <div><SubmitButton className="small">Додати і підключити</SubmitButton></div>
          </form>
        </Pop>
      </div>
      <datalist id="my-repos">{repos.map((r) => <option key={r.repo} value={r.repo}>{r.about ?? ""}</option>)}</datalist>
      <div className="cn-list">
        {rows.map(({ p, s }) => (
          <div key={p.id} className="cn-row">
            <Link href={`/products/${p.id}?v=connect`} className="cn-name">{p.name}</Link>
            <div className="cn-steps">
              {[!!s.repo, s.secret, s.events, s.autofix === true].map((ok, i) => <span key={i} className={`cn-step${ok ? " ok" : ""}`} title={STEP[i]}>{ok ? "✓" : "○"} {STEP[i]}</span>)}
            </div>
            <Pop className="pop-trigger pop-inline" wide title={`Підключити: ${p.name}`} trigger={<span className={`btn small${s.done === 4 ? " ghost" : ""}`}>{s.done === 4 ? "Деталі" : "Підключити"}</span>}>
              <Wizard p={p} s={s} kit={kit} host={host} />
            </Pop>
          </div>
        ))}
        {!rows.length && <p className="mono">Проєктів ще нема — «+ Проєкт».</p>}
      </div>
      {open ? <p className="mono">Проєкт додано — натисни «Підключити» навпроти нього.</p> : null}
    </section>
  );
}

function RepoInput({ repos, value }: { repos: RepoOpt[]; value?: string }) {
  return <input name="repo" list="my-repos" defaultValue={value} placeholder={repos.length ? "Репозиторій: почни вводити назву" : "Репозиторій: owner/назва або посилання GitHub"} autoCapitalize="off" />;
}

async function Wizard({ p, s, kit, host }: { p: Product; s: Awaited<ReturnType<typeof projectSteps>>; kit: Product | undefined; host: string }) {
  const once = getSetting(`app.secret_once.${p.id}`) || "";
  const url = `${host}/api/app/${p.id}`;
  const guide = kit ? kitText(kit, host).replaceAll("<PRODUCT_ID>", String(p.id)) : "";
  const hid = <input type="hidden" name="product_id" value={p.id} />;
  const Mark = ({ ok }: { ok: boolean | null }) => <span className={`cn-mark${ok ? " ok" : ""}`}>{ok ? "✓" : "○"}</span>;
  return (
    <div className="stack cn-wiz" style={{ gap: "1rem" }}>
      <div className="cn-w">
        <Mark ok={!!s.repo} />
        <div className="stack" style={{ gap: "0.375rem" }}>
          <b>1. Репозиторій на GitHub</b>
          <form action={connectProjectAction} className="inline" style={{ flexWrap: "wrap" }}>{hid}<RepoInput repos={[]} value={s.repo ?? ""} /><SubmitButton className="small ghost">Зберегти</SubmitButton></form>
          <span className="mono">Звідси Claude лагодитиме помилки. Нема на GitHub — спершу залий туди проєкт.</span>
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
          {guide ? <div><CopyBig text={guide} label="Копіювати інструкцію для цього проєкту" /></div> : <span className="mono">Набору «Client Ops Connect» нема в Проєктах.</span>}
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
          <span className="mono">Один раз у репозиторії: встановити Claude GitHub App, додати секрет ANTHROPIC_API_KEY (Settings → Secrets → Actions), створити мітку client-ops-fix.</span>
          {s.repo && <form action={connectCheckAction}>{hid}<SubmitButton className="ghost small" pendingText="Перевіряю…">Перевірити</SubmitButton></form>}
        </div>
      </div>
    </div>
  );
}
