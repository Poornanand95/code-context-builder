CREATE TABLE IF NOT EXISTS developers (
  developer_id TEXT PRIMARY KEY,
  profile_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS repos (
  repo_id TEXT PRIMARY KEY,
  repo_root TEXT NOT NULL,
  repo_name TEXT NOT NULL,
  origin_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS artifacts (
  artifact_id TEXT PRIMARY KEY,
  developer_id TEXT NOT NULL,
  repo_id TEXT NOT NULL,
  artifact_type TEXT NOT NULL,
  external_key TEXT,
  title TEXT NOT NULL,
  content TEXT,
  tags_json TEXT NOT NULL DEFAULT '[]',
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_artifacts_scope
  ON artifacts (developer_id, repo_id, artifact_type);

CREATE UNIQUE INDEX IF NOT EXISTS idx_artifacts_scope_external_key
  ON artifacts (developer_id, repo_id, artifact_type, external_key)
  WHERE external_key IS NOT NULL;

CREATE VIRTUAL TABLE IF NOT EXISTS artifacts_fts
USING fts5(
  artifact_id UNINDEXED,
  developer_id UNINDEXED,
  repo_id UNINDEXED,
  title,
  content,
  tags
);

CREATE TABLE IF NOT EXISTS edges (
  edge_id TEXT PRIMARY KEY,
  developer_id TEXT NOT NULL,
  repo_id TEXT NOT NULL,
  from_artifact_id TEXT NOT NULL,
  to_artifact_id TEXT NOT NULL,
  edge_type TEXT NOT NULL,
  weight REAL NOT NULL DEFAULT 1,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_edges_scope
  ON edges (developer_id, repo_id, from_artifact_id, to_artifact_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_edges_unique
  ON edges (developer_id, repo_id, from_artifact_id, to_artifact_id, edge_type, source);

CREATE TABLE IF NOT EXISTS events (
  event_id TEXT PRIMARY KEY,
  developer_id TEXT NOT NULL,
  repo_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  artifact_id TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_scope
  ON events (developer_id, repo_id, occurred_at);

CREATE TABLE IF NOT EXISTS retrieval_logs (
  query_id TEXT PRIMARY KEY,
  developer_id TEXT NOT NULL,
  repo_id TEXT NOT NULL,
  query_text TEXT NOT NULL,
  top_results_json TEXT NOT NULL DEFAULT '[]',
  latency_ms REAL NOT NULL,
  feedback_signal TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_retrieval_logs_scope
  ON retrieval_logs (developer_id, repo_id, created_at);
