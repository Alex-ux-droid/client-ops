-- Claude-конектор (MCP, /mcp): журнал кожного виклику tool
CREATE TABLE IF NOT EXISTS mcp_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  tool TEXT NOT NULL,
  params TEXT NOT NULL DEFAULT '{}',
  result TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ok', -- ok | error | preview | denied
  ms INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_mcp_calls_at ON mcp_calls(at);

INSERT INTO changelog (title, body) VALUES ('Claude-чат керує Client Ops (конектор MCP)', 'Client Ops тепер можна підключити до Claude (claude.ai, телефон, Desktop) як свій конектор: адреса https://ops.alexbentsa.com/mcp, ключ — Налаштування → Доступи → «Конектор для Claude». У чаті Claude бачить і змінює все, що й Джері (клієнти, задачі, гроші, реклама, стратегія, CRM, аудит…), плюс універсальні record_* для будь-якої сутності. Видалення, бюджети, запуск кампаній і повідомлення клієнтам — у два кроки: спершу превʼю, потім confirm. Кожен виклик пишеться в журнал (інструмент mcp_calls). Ліміт — 60 викликів на хвилину. Вимкнути — тумблер «Claude-конектор (MCP)» у Можливостях або «Вимкнути» біля ключа.');
