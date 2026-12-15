-- Пуші на iPhone (Expo push): токени пристроїв. Які пуші ввімкнені — settings push.plan / push.soon / push.evening / push.fire.
CREATE TABLE IF NOT EXISTS push_devices (
  token TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO changelog (title, body) VALUES (
  'iPhone: пуші — тільки потрібні',
  'Чотири пуші, кожен вимикається в Налаштуваннях додатку: 9:00 план дня (скільки на сьогодні, прострочено, перші задачі); за 15 хв до задачі з часом; 19:00 що лишилось незакритим сьогодні; «горить» — новий борг клієнта або червона проблема реклами (раз на день на кожну). Загальний тумблер — Налаштування → Можливості → «Пуші на iPhone». Потрібна нова збірка додатку з TestFlight (1.1.0).'
);
