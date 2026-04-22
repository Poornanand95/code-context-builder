# Storage and DB Design

## Core Requirement

Storage design must enforce:
- developer isolation
- repository isolation
- local-only persistence
- explainable retrieval

## Recommended Storage Strategy

Use a local multi-store design:
- SQLite for metadata, events, notes, and ranking features
- FTS5 in SQLite for lexical retrieval
- graph tables in SQLite for edges and traversal in v1

This keeps the stack simple and avoids operational complexity.

## Why SQLite First

- local by default
- fast enough for single-developer usage
- easy backup and inspection
- supports full-text search
- simple packaging for SDK and CLI use

For v1, a separate graph database is not strongly needed.

## Partition Keys

Every table should include:
- `developer_id`
- `repo_id`

Suggested repo identity:
- normalized repo root path hash
- remote origin hash if present
- local repo alias

Suggested developer identity:
- explicit local profile id
- not OS username alone

## Logical Data Model

### Tables

#### `repos`
- `repo_id`
- `repo_root`
- `repo_name`
- `origin_hash`
- `created_at`
- `updated_at`

#### `developers`
- `developer_id`
- `profile_name`
- `created_at`
- `updated_at`

#### `artifacts`
- `artifact_id`
- `developer_id`
- `repo_id`
- `artifact_type` (`file`, `symbol`, `note`, `task`, `command`, `session`)
- `external_key`
- `title`
- `payload_json`
- `created_at`
- `updated_at`

#### `edges`
- `edge_id`
- `developer_id`
- `repo_id`
- `from_artifact_id`
- `to_artifact_id`
- `edge_type`
- `weight`
- `source` (`scanner`, `user`, `event`, `inference`)
- `created_at`

#### `events`
- `event_id`
- `developer_id`
- `repo_id`
- `event_type`
- `artifact_id`
- `payload_json`
- `occurred_at`

#### `retrieval_logs`
- `query_id`
- `developer_id`
- `repo_id`
- `query_text`
- `top_results_json`
- `latency_ms`
- `feedback_signal`
- `created_at`

#### `notes_fts`

FTS virtual table for:
- note content
- file names
- symbol names
- task titles
- command text

## Graph Representation

Store graph edges in SQLite tables first.

Benefits:
- easier deployment
- easy filtering by `developer_id` and `repo_id`
- enough for bounded traversal and ranking

Move to a graph database only if:
- graph size grows beyond acceptable local limits
- traversal complexity becomes a major bottleneck
- advanced path queries become essential

## Local File Layout

Suggested directory layout:

```text
~/.context_builder/
  profiles/
    <developer_id>/
      config.json
      repos/
        <repo_id>/
          context.db
          snapshots/
          exports/
```

This layout makes isolation visible even at the filesystem level.

## Backup and Portability

Support:
- manual export of a single repo context
- manual export of selected notes/tasks
- optional encrypted archive

Default behavior:
- no automatic cross-device sync

## DB Recommendation

V1 recommendation:
- SQLite + FTS5 + graph tables

Do not start with:
- Postgres
- Neo4j
- hosted vector databases

Those add complexity before we have proof they are needed.
