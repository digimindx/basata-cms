-- Basata CMS schema for PostgreSQL (PostgreSQL 12+). Safe to run more than once.
-- Every document is kept whole in the "data" column (jsonb).
-- The other columns copy a few fields so you can search and report with plain SQL.
-- Basata writes them for you; do not edit rows by hand while the site is running.

CREATE TABLE IF NOT EXISTS basata_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS basata_settings (
  key   TEXT PRIMARY KEY,
  value JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS basata_menus (
  name  TEXT PRIMARY KEY,
  items JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS basata_users (
  id         TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  role       TEXT,
  data       JSONB NOT NULL,
  created_at TEXT,
  updated_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS basata_users_email ON basata_users (email);

CREATE TABLE IF NOT EXISTS basata_posts (
  id           TEXT PRIMARY KEY,
  type         TEXT NOT NULL,
  status       TEXT,
  slug         TEXT,
  author_id    TEXT,
  published_at TEXT,
  data         JSONB NOT NULL,
  created_at   TEXT,
  updated_at   TEXT
);
CREATE INDEX IF NOT EXISTS basata_posts_type_status ON basata_posts (type, status, published_at);
CREATE INDEX IF NOT EXISTS basata_posts_slug ON basata_posts (type, slug);

CREATE TABLE IF NOT EXISTS basata_terms (
  id         TEXT PRIMARY KEY,
  kind       TEXT,
  slug       TEXT,
  data       JSONB NOT NULL,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS basata_terms_kind_slug ON basata_terms (kind, slug);

CREATE TABLE IF NOT EXISTS basata_comments (
  id         TEXT PRIMARY KEY,
  post_id    TEXT,
  status     TEXT,
  data       JSONB NOT NULL,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS basata_comments_post ON basata_comments (post_id, status);

CREATE TABLE IF NOT EXISTS basata_media (
  id         TEXT PRIMARY KEY,
  data       JSONB NOT NULL,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS basata_activity (
  id         TEXT PRIMARY KEY,
  data       JSONB NOT NULL,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS basata_plugin_data (
  id         TEXT PRIMARY KEY,
  plugin     TEXT NOT NULL,
  data       JSONB NOT NULL,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS basata_plugin_data_plugin ON basata_plugin_data (plugin);
