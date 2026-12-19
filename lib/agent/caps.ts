// Тумблери: що Джері може робити і що система робить сама. Налаштування → «Можливості».
// Зберігаються в settings: cap.<key> / auto.<key> = "off" вимикає; за замовчуванням усе увімкнено.
import { getSetting, setSetting } from "../repo/settings";

export const CAPS = [
  { key: "web", label: "Інтернет: пошук і читання сайтів", desc: "шукає в інтернеті і читає сторінки (GitHub, документація, сайти конкурентів); пошук ≈ 1 цент за запит", tools: [] },
  { key: "github", label: "GitHub (читання)", desc: "твої репозиторії, і приватні: файли, пошук по коду, задачі, PR, коміти — нічого не змінює", tools: ["github_repos", "github_browse", "github_search", "github_issues", "github_commits"] },
  { key: "startups", label: "Стартапи", desc: "записувати ідеї, створювати проєкти, заповнювати фундамент, план, гіпотези, рішення, ТЗ", tools: ["idea_capture", "startup_create", "startup_update", "startup_item", "startup_issues"] },
  { key: "write", label: "Створювати і змінювати", desc: "клієнти, задачі, історія, гроші, ідеї, матеріали, послуги, плейбуки", tools: ["intake", "create_client", "update_client", "create_task", "update_task", "task_subtasks", "complete_task", "reopen_task", "log_work", "confirm_queue", "client_metrics", "playbook_apply", "add_idea", "set_idea", "add_material", "add_payment", "set_payment", "add_expense", "set_service", "checklist", "attach_playbook", "detach_playbook", "save_playbook", "set_folder"] },
  { key: "delete", label: "Видаляти", desc: "задачі, записи, послуги, клієнтів (клієнта — тільки з точною назвою)", tools: ["delete_task", "delete_record", "delete_client", "remove_service"] },
  { key: "memory", label: "Памʼять", desc: "сам запамʼятовує і переписує, що знає про тебе і роботу", tools: ["memory_add", "memory_rewrite", "client_memory"] },
  { key: "files", label: "Робити файли (PDF, Excel)", desc: "звіти, інструкції, оновлення — PDF на А4; таблиці — Excel (.xlsx)", tools: ["make_pdf", "make_xlsx"] },
  { key: "telegram_send", label: "Писати тобі в Telegram", desc: "надіслати повідомлення або файл з будь-якої розмови", tools: ["telegram_send"] },
  { key: "groups", label: "Писати в групи клієнтів", desc: "повідомлення і файли (звіти, PDF) у Telegram-групу клієнта — тільки коли ти прямо попросив", tools: ["telegram_group_send"] },
  { key: "client_msg", label: "Повідомлення клієнтам", desc: "кнопка «Повідомлення клієнту» у задачі: чернетка по шаблону (Налаштування → Повідомлення) з цифр і стану задачі; ≈1–3 цента за чернетку", tools: ["message_templates", "comm_profile"] },
  { key: "creatives", label: "Креативи і журнал змін реклами", desc: "студія креативів: «Контекст клієнта» для нового чату, промпти з кодом CR-N з даних реклами (≈2–5 центів за промпт), витяжка назад, автоцифри й вердикт; журнал «що змінили в рекламі → що вийшло»", tools: ["creative_prompt", "creative_styles", "ai_radar", "ad_change"] },
  { key: "brand", label: "Брендбук клієнтів", desc: "читати і заповнювати розділ «Бренд»: позиціонування, тон, оффер, правила, кольори, шрифти; розкласти витяжку бренду з Claude (≈1–3 центи)", tools: ["brand"] },
  { key: "campaigns", label: "Конструктор кампаній Meta", desc: "готувати кампанії для Ads Manager: групи, таргетинг, оголошення, тексти під креатив (≈2–6 центів за генерацію), журнал «що зайшло»", tools: ["ad_campaign"] },
  { key: "meta_manage", label: "Керування рекламою Meta", desc: "пауза, назви, зменшення бюджету — одразу; створення кампаній з конструктора — на паузі; увімкнення і підняття бюджету — тільки після твого ✓ у Telegram", tools: ["meta_manage"] },
  { key: "audit", label: "Аудит клієнтів", desc: "читати і дописувати вкладку «Аудит» (картка бізнесу, є / додати / покращити / замінити, побажання, пропозиції), робити підсумок аудиту (≈2–5 центів)", tools: ["audit"] },
  { key: "competitors", label: "Конкуренти клієнтів", desc: "читати і вести розділ «Конкуренти»: додавати, оновлювати, нотатки, перевірка конкурента через інтернет (≈2–5 центів)", tools: ["competitors"] },
  { key: "ads_diag", label: "Діагностика реклами", desc: "розбирає рекламу клієнта по кроках воронки (крутиться → чіпляє → клік → заявка → навчання → витоки → CRM) і каже, де дірка, + 3 конкретні дії (≈1–3 цента за розбір)", tools: ["meta_diagnose"] },
  { key: "vision", label: "Дивитись картинки", desc: "фото з Telegram-груп клієнтів і креативи Meta — бачить і оцінює сам; кожна картинка коштує токенів", tools: ["view_images"] },
  { key: "mail", label: "Пошта (читання)", desc: "шукати і читати листи в Gmail; надсилати листи Джері не може", tools: ["mail_search", "mail_read"] },
  { key: "drive", label: "Google Диск", desc: "бачити все в папках клієнтів (і те, що ти закинув руками), створювати папки і класти туди файли: фото з Telegram-груп, креативи Meta", tools: ["drive_create_folders", "drive_save_files", "drive_list", "drive_rename"] },
  { key: "calendar", label: "Google Календар", desc: "ставити задачі в календар", tools: ["task_to_calendar"] },
  { key: "links", label: "Привʼязувати кабінети і групи", desc: "рекламний кабінет Meta і Telegram-групу до клієнта", tools: ["meta_link", "telegram_link"] },
  { key: "journal", label: "Журнал системи", desc: "записувати запити на доробку і глюки", tools: ["journal_add"] },
  { key: "kb", label: "База знань (запис)", desc: "зберігати інструкції", tools: ["kb_save"] },
  { key: "access", label: "Сервіси й доступи клієнтів", desc: "записувати, що підключено клієнту (сервіс, на кого акаунт, ціна, хто й чим платить — карта лише 4 цифри, наступна оплата, журнал дій) і «де лежить доступ» (логін, Bitwarden, 2FA) — паролів і повних номерів карт не бачить і не зберігає", tools: ["access_save", "access_log", "access_pay", "access_log_fix"] },
  { key: "tips", label: "Поради дня (запис)", desc: "записує в базу порад корисне, що виникло в розмові", tools: ["tip_add"] },
  { key: "plan", label: "План: цілі на періоди", desc: "бачить і веде «План» з iPhone: цілі по проєктах на тиждень / місяць / квартал і задачі в них", tools: ["plan_goals"] },
  { key: "strategy", label: "Стратегія клієнта", desc: "веде стратегію в картці клієнта: конспект, системи, план тиждень/місяць/далі, знання; розкладає витяжки з Claude Code (≈1–3 цента за витяжку)", tools: ["strategy_update", "strategy_part", "strategy_item", "strategy_path", "strategy_import", "hypotheses"] },
  { key: "products", label: "Продукти і розвиток", desc: "вести паспорти наших продуктів (що це, як працює, знання, юридичне, хроніка), розкладати витяжки з Claude Code, план розвитку організації (≈1–3 цента за витяжку)", tools: ["product_save", "product_item", "product_import", "product_request", "org_update", "org_item"] },
  { key: "lab", label: "Лабораторія (стара)", desc: "вести сесії вибору інструментів", tools: ["lab_create", "lab_update", "lab_add_option", "lab_update_option", "lab_add_criterion", "lab_set_scores", "lab_finish", "lab_scenario", "lab_proposal", "lab_package", "lab_proposal_pdf", "lab_product", "lab_stage", "lab_delete_option"] },
] as const;

export const AUTO = [
  { key: "logos", label: "Логотипи проєктів самі", desc: "раз на день для проєктів без лого: брендбук → лого стартапу → сторінка Facebook → сайт з картки", setting: "auto.logos" },
  { key: "push", label: "Пуші на iPhone", desc: "нагадування по твоїх задачах: 9:00 план дня, за 15 хв до задачі з часом, 19:00 підсумок (зроблено / не закрито); «горить» (борг, реклама) — вимкнено, вмикається окремо. Кожен — в Налаштуваннях додатку", setting: "auto.push" },
  { key: "digest", label: "Ранкове зведення в Telegram", desc: "що горить, сьогодні, гроші, проблеми реклами (без ШІ, безкоштовно)", setting: "tg.digest" },
  { key: "meta_guard", label: "Щоранку пауза дорогих оголошень", desc: "о 9:00 дивиться кабінети клієнтів (кампанії на ліди): оголошення без лідів або з лідом у 2,5 раза дорожчим ставить на паузу (до 3 на кабінет, останнє в групі не чіпає) і пише тобі з кнопкою «Повернути»; а коли кабінет з боргом знову активний (оплатили) — одразу пише з кнопкою «Зупинити кампанії». Нічого не вмикає і не піднімає бюджет", setting: "auto.meta_guard" },
  { key: "meta_analysis", label: "Тижневий розбір реклами від Джері", desc: "раз на тиждень на клієнта, дивиться креативи — коштує кредитів API", setting: "auto.meta_analysis" },
  { key: "backup", label: "Бекап бази на Google Диск", desc: "копія поза сервером: щоночі о 04:00 Київ, 30 копій (окремо від копій на самому сервері о 03:30)", setting: "auto.backup" },
  { key: "tg_files", label: "Фото і файли з Telegram на Диск", desc: "копія в папку клієнта → «Telegram»", setting: "auto.tg_files" },
  { key: "context", label: "Джері сам бачить контекст", desc: "з кожним повідомленням отримує відкриту задачу (з галочками) і знімок клієнта: рекламу Meta — кампанії, групи, креативи, цифри, тривоги — і задачі в роботі; трохи дорожчі повідомлення", setting: "auto.context" },
  { key: "dict_fix", label: "Причісувати надиктований текст", desc: "після «стоп» ШІ ставить розділові знаки і пише назви правильно (ProVector, імена клієнтів) — ≈0.1 цента за раз; словник — нижче", setting: "auto.dict_fix" },
  { key: "live_dictation", label: "Живий текст під час диктування", desc: "бачиш, що Джері чує, поки говориш (ElevenLabs Realtime); вимкнеш — текст з'являється після «стоп»", setting: "voice.live" },
  { key: "startup_monitor", label: "Моніторинг стартапів", desc: "раз на 5 хв перевіряє сайти проєктів; ліг або піднявся — повідомлення в Telegram", setting: "auto.startup_monitor" },
  { key: "tips", label: "Поради від Джері під час роботи", desc: "час від часу біля робота — коротка порада: бізнес, реклама, продажі, переговори, терміни, факти (безкоштовно)", setting: "auto.tips" },
  { key: "tips_gen", label: "Джері сам поповнює поради", desc: "коли нових лишається мало — пише ще 15 під твої реакції; ≈1–2 цента за пачку", setting: "auto.tips_gen" },
  { key: "comm_profile", label: "Профіль спілкування з клієнтом", desc: "Джері сам читає переписку групи і записує, як з клієнтом говорити (звертання, тон, що цікавить) — при першій чернетці і коли набралось 40+ нових повідомлень; ≈1–3 цента; твою ручну правку не перезаписує", setting: "auto.comm_profile" },
  { key: "promises", label: "Обіцянки клієнтам → нагадування", desc: "написав у групі клієнта «завтра скину звіт» — система ставить задачу на цей день і пише тобі в Telegram; ≈0.1 цента за повідомлення з обіцянкою", setting: "auto.promises" },
  { key: "leads", label: "Заявки з лід-форм Meta", desc: "раз на хвилину забирає нові заявки з форм Meta в базу; у Telegram-групу клієнта — тільки для сторінок, де ти увімкнув «в групу» (Конектори → Meta)", setting: "auto.leads" },
  { key: "leads_remind", label: "Нагадування про заявку без відповіді", desc: "якщо за 15 хв ніхто в групі не натиснув «Взяли в роботу» — бот нагадує (тільки 8:00–22:00)", setting: "auto.leads_remind" },
  { key: "startup_issues", label: "Проблеми з продуктів → мені в Telegram", desc: "коли продукт, який ми будуємо (стартап), надсилає нову помилку чи відгук користувача — коротке повідомлення тобі; самі звіти пишуться в стартап завжди", setting: "auto.startup_issues" },
  { key: "weekly_report", label: "Тижнева чернетка звіту клієнтам", desc: "щопонеділка о 10:00 — для кожного клієнта з рекламою Джері пише чернетку звіту (цифри, заявки, що змінили, план) і шле тобі в Telegram; ≈2–5 центів на клієнта", setting: "auto.weekly_report" },
  { key: "client_memory", label: "Памʼять по кожному клієнту", desc: "після розмови про клієнта Джері записує: де ми зараз, домовленості, що зроблено, що далі — і наступного разу планує від цього, а не з нуля; ≈0.5–1 цент за розмову", setting: "auto.client_memory" },
  { key: "crm_sync", label: "CRM клієнта: продажі", desc: "приймає події з CRM (новий лід, етап, продаж, оплата, відмова) і раз на 30 хв дозабирає зміни — щоб бачити продажі й гроші по кожному оголошенню; безкоштовно", setting: "auto.crm_sync" },
  { key: "crm_notify", label: "Продаж у CRM → мені в Telegram", desc: "коротке повідомлення, коли менеджер закрив продаж або прийшла оплата: сума, менеджер, з якої реклами", setting: "auto.crm_notify" },
  { key: "product_alerts", label: "Помилки й відгуки з наших програм → мені в Telegram", desc: "програма, підключена через Client Ops Connect, повідомила про помилку або відгук користувача — коротко тобі", setting: "auto.product_alerts" },
  { key: "auto_tasks", label: "Задачі ставляться самі", desc: "головний вимикач автозадач: обіцянки з груп, помилки програм, «Розібрати прохання клієнта», задачі з вільного тексту Джері. Вимкнено — задачі тільки ті, що ставиш ти (або просиш Джері прямо), а старі автозадачі сховані зі списків (не видалені); увімкнеш — повернуться", setting: "auto.tasks" },
  { key: "inc_tasks", label: "Помилки, де потрібен я → задача", desc: "помилка програми, яку треба зробити мені (ключ, оплата, кабінет), сама стає задачею в її проєкті; виправилась — задача закривається. Що лагодить Claude — тільки в журналі", setting: "auto.inc_tasks" },
  { key: "auto_fix", label: "Помилки програм → Claude лагодить сам", desc: "нова помилка в програмі з репозиторієм на GitHub: через 10 хв (зібрати пачку) Client Ops створює задачу з міткою client-ops-fix, її підхоплює Claude (GitHub Action у репозиторії) і робить PR; гроші й ключі — не Claude, а тобі. Токени Claude — з ключа в секретах репозиторію", setting: "auto.auto_fix" },
  { key: "release_notes", label: "Оновлення проєктів → мені в Telegram", desc: "одне зведення о 19:00 за Києвом: що змінилось за день у всіх проєктах, простими словами; службові правки мовчать (Haiku, частки цента)", setting: "auto.release_notes" },
  { key: "svc_alerts", label: "Сервіси: попередження про кредити", desc: "раз на годину дивиться кредити ElevenLabs; на 80% і 100% — одне повідомлення тобі в Telegram за період (безкоштовно)", setting: "auto.svc_alerts" },
  { key: "connect_guide", label: "Інструкція підключення під кожну систему", desc: "вставив паспорт нової системи в Проєкти — Client Ops сам складає інструкцію підключення саме під неї (≈3–6 центів за раз); кнопка «Перескласти» — у проєкті → Звʼязок", setting: "auto.connect_guide" },
  { key: "ai_radar", label: "AI-радар (Розвиток → Радар)", desc: "раз на тиждень Джері шукає, що нового в AI по 6 напрямках (креативи, агенти, автоматизація, голос, розробка, реклама Meta): GitHub, Hacker News, блоги; картки в Розвиток → Радар і коротко в Telegram; раз на місяць — Карта ринку; ≈2–3 $ на місяць", setting: "auto.ai_radar" },
  { key: "competitor_watch", label: "Нагляд за конкурентами", desc: "конкурентів «під наглядом» Джері перевіряє раз на тиждень (сайт, новини, реклама) і пише в журнал, що змінилось; важливе — тобі в Telegram; ≈2–5 центів за конкурента", setting: "auto.competitor_watch" },
  { key: "confirm_queue", label: "Черга «Підтверди»", desc: "раз на день о 19:00 Джері звіряє відкриті задачі з перепискою групи клієнта: що схоже зроблено, що клієнт просив, що записати в історію — пропозиції на Центрі, рішення твоє; ≈0.1–0.3 цента за клієнта", setting: "auto.confirm_queue" },
  { key: "confirm_live", label: "…і одразу після нових повідомлень у групі", desc: "3+ нових повідомлення і 20 хв тиші — перевіряє цього клієнта (не частіше разу на 3 год); дорожче за раз на день", setting: "auto.confirm_live" },
  { key: "confirm_tg", label: "…і кнопками ✓/✕ мені в Telegram", desc: "кожна нова пропозиція «Підтверди» приходить тобі в Telegram з кнопками — розбираєш з телефона, без входу в систему; до 6 за раз", setting: "auto.confirm_tg" },
  { key: "content_publish", label: "Публікація постів (автопостинг)", desc: "пости зі статусом «Заплановано» (після твого ✓ у Telegram) виходять в Instagram клієнта в свій час; без ✓ нічого не публікується", setting: "auto.content_publish" },
  { key: "content_review", label: "Тижневий розбір контенту", desc: "щопонеділка о 9:00 Джері розбирає цифри наших постів за 2 тижні: що зайшло, що ні, що змінити — коротко в Telegram; висновки йдуть в автоплан; коштує копійки", setting: "auto.content_review" },
  { key: "invoices", label: "Рахунки на місяць самі", desc: "1-го числа створює очікувані оплати всім активним клієнтам з абонплатою (на їхній день оплати), без дублів; клієнтам нічого не надсилає", setting: "auto.invoices" },
  { key: "mcp", label: "Claude-конектор (MCP)", desc: "Claude в чаті (claude.ai, телефон, Desktop) керує Client Ops через https://ops.alexbentsa.com/mcp з ключем із Налаштування → Доступи; видалення, бюджети й повідомлення клієнтам — тільки з підтвердженням, кожен виклик у журналі; вимкнеш — конектор отримує відмову", setting: "auto.mcp" },
  { key: "reflect", label: "Самонавчання Джері", desc: "після кожної розмови оновлює памʼять — коштує трохи кредитів", setting: "auto.reflect" },
] as const;

// Групи для сторінки «Можливості» (03.12, Саша: «страшно заходити»)
export const AUTO_GROUPS: { title: string; keys: readonly string[] }[] = [
  { title: "Повідомлення мені в Telegram", keys: ["push", "digest", "crm_notify", "product_alerts", "startup_issues", "release_notes", "svc_alerts", "confirm_tg", "startup_monitor"] },
  { title: "Реклама і заявки", keys: ["leads", "leads_remind", "meta_guard", "meta_analysis", "weekly_report", "competitor_watch", "crm_sync"] },
  { title: "Клієнти і групи", keys: ["logos", "tg_files", "comm_profile", "promises", "confirm_queue", "confirm_live", "invoices", "content_publish", "content_review"] },
  { title: "Джері сам", keys: ["context", "client_memory", "reflect", "tips", "tips_gen", "dict_fix", "live_dictation", "ai_radar", "connect_guide"] },
  { title: "Система", keys: ["auto_tasks", "backup", "auto_fix", "inc_tasks", "mcp"] },
];
/** Чи коштує гроші (з опису) */
export const paid = (desc: string) => /цент|\$|кредит|токен|дорож/i.test(desc);

/** Перемкнути тумблер за ключем або шматком назви (для Джері) */
export function findSwitch(q: string): { kind: "cap" | "auto"; key: string; label: string; on: boolean }[] {
  const t = q.trim().toLowerCase();
  const all = [
    ...CAPS.map((c) => ({ kind: "cap" as const, key: c.key as string, label: c.label as string, on: capOn(c.key) })),
    ...AUTO.map((a) => ({ kind: "auto" as const, key: a.key as string, label: a.label as string, on: autoOn(a.key) })),
  ];
  if (!t) return all;
  const exact = all.filter((x) => x.key === t);
  return exact.length ? exact : all.filter((x) => x.label.toLowerCase().includes(t));
}
export function setSwitch(kind: "cap" | "auto", key: string, on: boolean): void {
  if (kind === "cap") setSetting(`cap.${key}`, on ? "on" : "off");
  else { const a = AUTO.find((x) => x.key === key); if (a) setSetting(a.setting, on ? "on" : "off"); }
}

export type CapKey = (typeof CAPS)[number]["key"];
export type AutoKey = (typeof AUTO)[number]["key"];

export const capOn = (k: CapKey) => getSetting(`cap.${k}`) !== "off";
export const autoOn = (k: AutoKey) => getSetting(AUTO.find((a) => a.key === k)!.setting) !== "off";

// Яку можливість вимикає інструмент (null — читання, завжди можна)
export function capOfTool(tool: string): (typeof CAPS)[number] | null {
  return CAPS.find((c) => (c.tools as readonly string[]).includes(tool)) ?? null;
}
export const toolAllowed = (tool: string) => { const c = capOfTool(tool); return !c || capOn(c.key); };

export function saveCaps(on: Set<string>): void {
  for (const c of CAPS) setSetting(`cap.${c.key}`, on.has(`cap.${c.key}`) ? "on" : "off");
  for (const a of AUTO) setSetting(a.setting, on.has(`auto.${a.key}`) ? "on" : "off");
}
