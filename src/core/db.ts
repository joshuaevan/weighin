import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const MIGRATIONS: string[] = [
  `
  CREATE TABLE sessions (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    project TEXT,
    context TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    human TEXT, model TEXT, client TEXT, ref TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX sessions_project ON sessions(project, status);

  CREATE TABLE questions (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    kind TEXT NOT NULL,
    prompt TEXT NOT NULL,
    why TEXT, impact TEXT,
    options TEXT, criteria TEXT, scores TEXT, rec TEXT, scale TEXT,
    blocking INTEGER NOT NULL DEFAULT 0,
    size TEXT NOT NULL DEFAULT 'moderate',
    status TEXT NOT NULL DEFAULT 'open',
    answer TEXT, note TEXT, answered_by TEXT, answered_at TEXT,
    consumed_at TEXT,
    decision_id INTEGER,
    created_at TEXT NOT NULL,
    UNIQUE (session_id, seq)
  );
  CREATE INDEX questions_status ON questions(status, consumed_at);

  CREATE TABLE decisions (
    id INTEGER PRIMARY KEY,
    project TEXT,
    session_id INTEGER,
    question_id INTEGER,
    title TEXT NOT NULL,
    choice TEXT NOT NULL,
    why TEXT,
    alts TEXT, trail TEXT, tags TEXT,
    size TEXT NOT NULL DEFAULT 'moderate',
    origin TEXT NOT NULL DEFAULT 'chat',
    confirmed INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    supersedes INTEGER,
    human TEXT, model TEXT, client TEXT, ref TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX decisions_project ON decisions(project, status, created_at);
  CREATE INDEX decisions_ref ON decisions(ref);

  CREATE VIRTUAL TABLE decisions_fts USING fts5(title, choice, why, tags, content='decisions', content_rowid='id');
  CREATE TRIGGER decisions_ai AFTER INSERT ON decisions BEGIN
    INSERT INTO decisions_fts(rowid, title, choice, why, tags) VALUES (new.id, new.title, new.choice, new.why, new.tags);
  END;
  CREATE TRIGGER decisions_ad AFTER DELETE ON decisions BEGIN
    INSERT INTO decisions_fts(decisions_fts, rowid, title, choice, why, tags) VALUES ('delete', old.id, old.title, old.choice, old.why, old.tags);
  END;
  CREATE TRIGGER decisions_au AFTER UPDATE ON decisions BEGIN
    INSERT INTO decisions_fts(decisions_fts, rowid, title, choice, why, tags) VALUES ('delete', old.id, old.title, old.choice, old.why, old.tags);
    INSERT INTO decisions_fts(rowid, title, choice, why, tags) VALUES (new.id, new.title, new.choice, new.why, new.tags);
  END;

  CREATE TABLE captures (
    id INTEGER PRIMARY KEY,
    project TEXT,
    trigger TEXT,
    content TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    result TEXT, error TEXT,
    human TEXT, model TEXT, client TEXT, ref TEXT,
    created_at TEXT NOT NULL,
    processed_at TEXT
  );

  CREATE TABLE events (
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL,
    actor TEXT,
    kind TEXT NOT NULL,
    subject TEXT NOT NULL,
    data TEXT
  );
  CREATE INDEX events_subject ON events(subject, id);
  `,
  // v2: orgs > projects > collections, plus one shared Group > Category list for every project.
  `
  CREATE TABLE orgs (
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE projects (
    slug TEXT PRIMARY KEY,
    name TEXT,
    color TEXT,
    org TEXT REFERENCES orgs(slug) ON DELETE SET NULL,
    merged_into TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE categories (
    slug TEXT PRIMARY KEY,
    grp TEXT NOT NULL,
    name TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 100,
    created_at TEXT NOT NULL
  );
  CREATE TABLE collections (
    id INTEGER PRIMARY KEY,
    project TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (project, name)
  );
  ALTER TABLE sessions ADD COLUMN collection_id INTEGER;
  ALTER TABLE questions ADD COLUMN cat TEXT;
  ALTER TABLE questions ADD COLUMN cats TEXT;
  ALTER TABLE decisions ADD COLUMN cat TEXT;
  ALTER TABLE decisions ADD COLUMN cats TEXT;
  ALTER TABLE decisions ADD COLUMN cat_suggest TEXT;
  ALTER TABLE decisions ADD COLUMN collection_id INTEGER;
  CREATE INDEX decisions_cat ON decisions(cat);
  CREATE INDEX decisions_collection ON decisions(collection_id);

  INSERT INTO categories (slug, grp, name, sort, created_at) VALUES
    ('architecture', 'Engineering', 'Architecture', 10, datetime('now')),
    ('data-model', 'Engineering', 'Data model', 11, datetime('now')),
    ('api', 'Engineering', 'API & integrations', 12, datetime('now')),
    ('infra', 'Engineering', 'Infra & deploy', 13, datetime('now')),
    ('security', 'Engineering', 'Security & privacy', 14, datetime('now')),
    ('scope', 'Product', 'Scope & priorities', 20, datetime('now')),
    ('ux', 'Product', 'UX & flows', 21, datetime('now')),
    ('naming', 'Brand', 'Naming & copy', 30, datetime('now')),
    ('visual', 'Brand', 'Visual design', 31, datetime('now')),
    ('pricing', 'Business', 'Pricing & money', 40, datetime('now')),
    ('legal', 'Business', 'Legal & licensing', 41, datetime('now')),
    ('process', 'Process', 'How we work', 50, datetime('now')),
    ('other', 'Other', 'Other', 99, datetime('now'));

  INSERT OR IGNORE INTO projects (slug, created_at)
    SELECT DISTINCT project, datetime('now') FROM (
      SELECT project FROM sessions UNION SELECT project FROM decisions UNION SELECT project FROM captures
    ) WHERE project IS NOT NULL;
  `,
  // v3: list questions. items is the list, draft is per-item progress saved before the answer is final,
  // pick is the shortlist limit.
  `
  ALTER TABLE questions ADD COLUMN items TEXT;
  ALTER TABLE questions ADD COLUMN draft TEXT;
  ALTER TABLE questions ADD COLUMN pick INTEGER;
  `,
];

export type DB = DatabaseSync;

export function openDb(path: string): DB {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  const version = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[i]);
      db.exec(`PRAGMA user_version = ${i + 1}`);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
  return db;
}

export function tx<T>(db: DB, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
