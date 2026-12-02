-- Звіт витрат від проєктів: гроші в доларах і кількість викликів (ProVector System шле cost_usd, calls)
ALTER TABLE service_usage ADD COLUMN cost_usd REAL;
ALTER TABLE service_usage ADD COLUMN calls INTEGER;
