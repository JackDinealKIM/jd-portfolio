CREATE TABLE IF NOT EXISTS inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference_code TEXT NOT NULL UNIQUE,
  industry TEXT NOT NULL,
  goals_json TEXT NOT NULL,
  existing_url TEXT,
  budget TEXT,
  timeline TEXT,
  name_or_company TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  message TEXT,
  agreed_privacy INTEGER NOT NULL DEFAULT 1,
  submitted_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_inquiries_created_at ON inquiries (created_at DESC);
