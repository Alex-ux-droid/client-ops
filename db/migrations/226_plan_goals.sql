-- «План» в iPhone-додатку (19.12, Саша): цілі по проєктах на тиждень / місяць / квартал, задачі всередині цілей.
-- client_id NULL = «Особисте». period_start — перший день періоду (понеділок / 1-ше число / 1-ше число кварталу).
CREATE TABLE plan_goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  period TEXT NOT NULL CHECK (period IN ('week','month','quarter')),
  period_start TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  position REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  done_at TEXT
);
CREATE INDEX idx_plan_goals ON plan_goals(period_start, period);
ALTER TABLE tasks ADD COLUMN goal_id INTEGER REFERENCES plan_goals(id) ON DELETE SET NULL;
CREATE INDEX idx_tasks_goal ON tasks(goal_id);

INSERT INTO changelog (title, body) VALUES ('iPhone: «Задачі» → «План» на тиждень, місяць, квартал',
'Вкладка «Задачі» стала «План».
- Зверху перемикач Тиждень · Місяць · Квартал і стрілки ‹ › — можна планувати на місяці вперед.
- Під ним проєкти, у кожного цілі на цей період, у кожній цілі її задачі і прогрес (3/5).
- Ціль: тап — розгорнути, кружечок — ціль досягнута, довгий тап — додати задачу, перейменувати, перенести на наступний період, видалити (задачі лишаються).
- Задачі без цілі, що припадають на період, — під проєктом рядком «Без цілі».
- Будь-яку задачу можна покласти в ціль: довгий тап по задачі → «У ціль…».
- Швидке додавання на сьогодні лишилось; фільтри (проєкт, виконані, порядок черги) — в одній кнопці.
- Джері бачить і веде цілі інструментом plan_goals (Можливості → «План: цілі на періоди»).');
