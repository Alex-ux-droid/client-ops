-- Задачі: облік часу (старт/пауза) і «очікування» (чекаю на когось). Для iPhone «Задачі».
ALTER TABLE tasks ADD COLUMN started_at TEXT;
ALTER TABLE tasks ADD COLUMN spent_min INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN waiting INTEGER NOT NULL DEFAULT 0;
