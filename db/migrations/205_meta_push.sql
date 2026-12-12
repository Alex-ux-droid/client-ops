-- Відправка кампаній з конструктора в Meta (усе на паузі). Увімкнення і бюджет — тільки після ✓ Саші в Telegram.
ALTER TABLE cm_campaigns ADD COLUMN meta_account_id TEXT NOT NULL DEFAULT '';
ALTER TABLE cm_campaigns ADD COLUMN meta_page_id TEXT NOT NULL DEFAULT '';
ALTER TABLE cm_campaigns ADD COLUMN meta_pushed_at TEXT NOT NULL DEFAULT '';
ALTER TABLE cm_adsets ADD COLUMN meta_form_id TEXT NOT NULL DEFAULT '';
-- Запити, що витрачають гроші (увімкнути / підняти бюджет): чекають ✓ Саші в Telegram (кнопки mt:<id>:y|n)
CREATE TABLE meta_changes (
  id INTEGER PRIMARY KEY,
  object_id TEXT NOT NULL,            -- id кампанії / групи / оголошення в Meta
  object_name TEXT NOT NULL DEFAULT '',
  account_id TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,                 -- on | budget
  budget_field TEXT NOT NULL DEFAULT '', -- daily_budget | lifetime_budget
  amount REAL,                        -- новий бюджет у валюті кабінету
  source TEXT NOT NULL DEFAULT '',    -- хто попросив: ui | claude | jerry
  status TEXT NOT NULL DEFAULT 'new', -- new | ok | skip | error
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO changelog (title, body) VALUES ('Кампанії летять у Meta самі', 'У конструкторі кампаній (клієнт → Meta → Кампанії → кампанія) зʼявився блок «Meta»: кнопка «Відправити в Meta» створює кампанію, групи й оголошення прямо в кабінеті клієнта — усе на ПАУЗІ, нічого не витрачається. Увімкнути або змінити бюджет можна тільки після ✓ у Telegram. Поки працює: лід-форма (Meta-форма вибирається в групі) і трафік на сайт; креатив — картинка або карусель. Відео, месенджери й дзвінки — переносиш руками, як раніше. Пауза і зменшення бюджету — одразу. Те саме вміє Claude через ключ доступу (/api/meta): дивитись цифри, ставити на паузу, створювати на паузі, а увімкнення — тільки твоїм ✓.');
