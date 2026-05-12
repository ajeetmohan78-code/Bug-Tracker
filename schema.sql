CREATE TABLE IF NOT EXISTS bugs (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('Critical', 'High', 'Medium', 'Low', 'Trivial')),
  progress TEXT NOT NULL CHECK (progress IN ('Not Started', 'In Development', 'In Code Review', 'In QA', 'Ready for Release', 'Live')),
  reporter_name TEXT NOT NULL,
  estimated_fix_hours NUMERIC(8, 2) NOT NULL CHECK (estimated_fix_hours >= 0),
  date_reported DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS progress_events (
  id BIGSERIAL PRIMARY KEY,
  bug_id BIGINT NOT NULL REFERENCES bugs(id) ON DELETE CASCADE,
  progress TEXT NOT NULL CHECK (progress IN ('Not Started', 'In Development', 'In Code Review', 'In QA', 'Ready for Release', 'Live')),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bugs_progress ON bugs(progress);
CREATE INDEX IF NOT EXISTS idx_bugs_severity ON bugs(severity);
CREATE INDEX IF NOT EXISTS idx_bugs_reporter ON bugs(reporter_name);
CREATE INDEX IF NOT EXISTS idx_bugs_date_reported ON bugs(date_reported);
CREATE INDEX IF NOT EXISTS idx_progress_events_bug ON progress_events(bug_id, progress, changed_at);
