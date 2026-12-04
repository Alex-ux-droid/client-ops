-- Скільки коштувало лагодження (робот Claude на GitHub): еквівалент API в $, токени, хвилини; велика поломка → у чат
ALTER TABLE incidents ADD COLUMN cost_usd REAL;
ALTER TABLE incidents ADD COLUMN cost_tokens INTEGER;
ALTER TABLE incidents ADD COLUMN cost_min REAL;
ALTER TABLE incidents ADD COLUMN big INTEGER NOT NULL DEFAULT 0;
-- Client Ops сам — теж продукт: його помилки йдуть у «Помилки» і лагодяться тим самим роботом
INSERT INTO products (name, kind, status, summary, repo_url)
SELECT 'Client Ops', 'app', 'live', 'Наш офіс: клієнти, реклама, CRM, помилки програм', 'https://github.com/Alex-ux-droid/client-ops'
WHERE NOT EXISTS (SELECT 1 FROM products WHERE name = 'Client Ops');
INSERT INTO changelog (title, body) VALUES ('Помилки: скільки коштувало лагодження, великі — у чат, Client Ops лагодить себе сам', 'Біля кожного «як вирішено» — скільки коштувало б лагодження на API, скільки токенів і хвилин (робот на підписці Max грошей не бере, це для розуміння). Велика поломка, з якою робот не впорався за ліміт кроків, приходить у бот «🧱 Велика поломка — віддай у чат» з готовим текстом для Claude Code. Помилки самого Client Ops тепер теж потрапляють у «Помилки» і лагодяться роботом.');
