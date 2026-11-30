-- Помилки з усіх програм як інциденти (аудит 30.11): однакова причина = один запис, статус відкрито → в роботі → виправлено,
-- повтор після «виправлено» відкриває знову (reopened). Telegram — лише на нову або повернуту проблему.
CREATE TABLE IF NOT EXISTS incidents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sig TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',        -- open | working | fixed
  hits INTEGER NOT NULL DEFAULT 0,            -- скільки разів спрацювало (з урахуванням «×N» у звіті програми)
  events INTEGER NOT NULL DEFAULT 0,          -- скільки звітів прийшло
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  status_at TEXT NOT NULL DEFAULT (datetime('now')),
  fixed_at TEXT,
  reopened INTEGER NOT NULL DEFAULT 0,
  UNIQUE (product_id, sig)
);
CREATE INDEX IF NOT EXISTS incidents_s ON incidents(status, last_at);

-- Аудит витрат 30.11: Саша попросив вимкнути дорогу фонову автоматику, якою не користується (~$16 з $24 на місяць)
INSERT OR REPLACE INTO settings (key, value) VALUES
  ('auto.ai_radar', 'off'),
  ('auto.reflect', 'off'),
  ('auto.context', 'off'),
  ('auto.tips_gen', 'off'),
  ('auto.comm_profile', 'off'),
  ('auto.weekly_report', 'off'),
  ('auto.meta_analysis', 'off'),
  ('auto.competitor_watch', 'off'),
  ('auto.confirm_live', 'off'),
  ('cap.lab', 'off');

INSERT INTO changelog (title, body, created_at) VALUES ('Помилки з усіх програм — одна сторінка', 'Нова сторінка «Помилки» (перша в меню після Центру, на телефоні — внизу). Усі програми (CRM, сайти, боти) на одному екрані: у кожної кольорова позначка — зелена, жовта, червона, коли вона востаннє виходила на звʼязок, і до кількох проблем людською мовою з тим, хто має діяти (ти, Claude чи «мине само»). Однакові помилки — один запис з лічильником. У кожної проблеми статус: «Відкрито» → «Беру» → «Виправлено». Якщо після «Виправлено» вона прийде знову — сама відкриється з позначкою «повернулась». Після доби тиші виправлена проблема вважається підтвердженою. У Telegram тепер приходить одне повідомлення на нову проблему або на ту, що повернулась, а не на кожне спрацювання. Кнопка «Промпт для Claude» — по кожній програмі. Також вимкнено дорогу фонову автоматику, якою ти не користуєшся: AI-радар, самонавчання Джері, автоконтекст, тижневі чернетки звітів і розбори реклами, нагляд за конкурентами, профіль спілкування, генерацію порад. Увімкнути назад — Налаштування → Можливості. На Центрі: ліди Meta за сьогодні по кожному клієнту з часом оновлення, прибрано поле швидкої задачі. У картці клієнта сховано розділи, які ти не відкривав (Продажі, Бренд, Конкуренти, Telegram, Історія, Плейбуки) — повернути через «+ Розділ».', datetime('now'));
