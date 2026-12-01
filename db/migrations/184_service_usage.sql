-- Контроль сервісів (ElevenLabs першим): наш власний облік по функціях + звіти проєктів (app.usage → data.services)
CREATE TABLE IF NOT EXISTS service_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service TEXT NOT NULL,                 -- elevenlabs | anthropic | openai | …
  product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,  -- NULL = сам Client Ops
  feature TEXT NOT NULL,                 -- «Голос Джері», «Розшифровка дзвінків»…
  units REAL NOT NULL DEFAULT 0,         -- скільки: символів / секунд / запитів
  unit TEXT NOT NULL DEFAULT '',         -- chars | sec | req
  credits REAL,                          -- кредити сервісу, якщо відомі
  day TEXT NOT NULL,                     -- YYYY-MM-DD (Київ)
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS service_usage_d ON service_usage(service, day);

INSERT INTO changelog (title, body, created_at) VALUES ('Сервіси: куди йдуть кредити ElevenLabs', 'Нова сторінка «Сервіси» (меню → Робота). Перший сервіс — ElevenLabs: тариф, скільки кредитів використано з ліміту, коли оновиться, прогноз «вистачить чи ні» до оновлення, графік по днях. Далі — хто скільки зʼїв: розбивка з самого ElevenLabs (по ключах або по продуктах — що віддає їхній сервіс), кожен ключ можна привʼязати до проєкту. Ще нижче — детально на що: наш власний облік (Client Ops: голос Джері, розпізнавання диктовок, живе диктування) і звіти від проєктів (наприклад, Oselya: розшифровка дзвінків), якщо проєкт їх шле. Внизу — панель «Що врізати»: конкретні поради з цифрами (дешевша модель голосу, вимкнути живе диктування, окремий ключ з лімітом на проєкт, тощо). На 80% і 100% кредитів — повідомлення в Telegram (тумблер у Можливостях).', datetime('now'));
