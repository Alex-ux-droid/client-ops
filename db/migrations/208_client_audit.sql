-- Аудит клієнта: картка бізнесу, напрямки (є / додати / покращити / замінити), побажання, пропозиції — JSON у data.
-- summary — підсумок Джері (JSON). Фото — окрема таблиця, файли лежать поруч із базою (audit-photos/).
CREATE TABLE IF NOT EXISTS audits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  data TEXT NOT NULL DEFAULT '{}',
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audits_client ON audits(client_id);
CREATE TABLE IF NOT EXISTS audit_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  audit_id INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  file TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_photos_audit ON audit_photos(audit_id);
INSERT INTO changelog (title, body) VALUES ('Аудит клієнта', 'Нова вкладка «Аудит» у картці клієнта (для нових клієнтів — у головних, для решти — під «Ще»). Картка бізнесу (працівники, роки на ринку, позиції товару, точки, чек, програми), напрямки (Сайт, Реклама, Соцмережі, Продажі/CRM, Телефонія, Облік/склад, Команда, Цілі) з кошиками «Є / Додати / Покращити / Замінити» і питаннями-підказками, побажання клієнта по сайту і системі, мої пропозиції з ціною, фото з камери телефона або галереї. Все зберігається само. Кнопка «Підсумок від Джері» — висновок, слабкі місця, чернетка пропозиції і задачі одним натиском (≈2–5 центів). Джері бачить аудит інструментом audit і може дописувати в нього.');
