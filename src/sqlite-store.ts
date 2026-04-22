import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { DatabaseSync } from "node:sqlite";

import { assertSameScope } from "./scope.ts";
import type { ContextStore } from "./storage.ts";
import { stableHash, tokenize } from "./utils.ts";
import type {
  Artifact,
  ContextEvent,
  Edge,
  RetrievalLog,
  ScopeInitInput,
  ScopeContext,
} from "./types.ts";

type RowRecord = Record<string, unknown>;

function artifactFromRow(row: RowRecord): Artifact {
  return {
    artifactId: String(row.artifact_id),
    developerId: String(row.developer_id),
    repoId: String(row.repo_id),
    artifactType: row.artifact_type as Artifact["artifactType"],
    externalKey: row.external_key ? String(row.external_key) : undefined,
    title: String(row.title),
    content: row.content ? String(row.content) : undefined,
    tags: JSON.parse(String(row.tags_json)) as string[],
    pinned: Number(row.pinned) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function edgeFromRow(row: RowRecord): Edge {
  return {
    edgeId: String(row.edge_id),
    developerId: String(row.developer_id),
    repoId: String(row.repo_id),
    fromArtifactId: String(row.from_artifact_id),
    toArtifactId: String(row.to_artifact_id),
    edgeType: row.edge_type as Edge["edgeType"],
    weight: Number(row.weight),
    source: row.source as Edge["source"],
    createdAt: String(row.created_at),
  };
}

function eventFromRow(row: RowRecord): ContextEvent {
  return {
    eventId: String(row.event_id),
    developerId: String(row.developer_id),
    repoId: String(row.repo_id),
    eventType: row.event_type as ContextEvent["eventType"],
    artifactId: row.artifact_id ? String(row.artifact_id) : undefined,
    payload: JSON.parse(String(row.payload_json)) as Record<string, unknown>,
    occurredAt: String(row.occurred_at),
  };
}

function retrievalLogFromRow(row: RowRecord): RetrievalLog {
  return {
    queryId: String(row.query_id),
    developerId: String(row.developer_id),
    repoId: String(row.repo_id),
    queryText: String(row.query_text),
    topResults: JSON.parse(String(row.top_results_json)) as string[],
    latencyMs: Number(row.latency_ms),
    feedbackSignal: row.feedback_signal ? String(row.feedback_signal) : undefined,
    createdAt: String(row.created_at),
  };
}

export class SQLiteContextStore implements ContextStore {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    this.db = new DatabaseSync(dbPath);
    const schemaPath = fileURLToPath(new URL("../sql/schema.sql", import.meta.url));
    this.db.exec(readFileSync(schemaPath, "utf8"));
  }

  async initializeScope(input: ScopeInitInput): Promise<void> {
    const timestamp = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO developers (developer_id, profile_name, created_at, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(developer_id) DO UPDATE SET
           profile_name = excluded.profile_name,
           updated_at = excluded.updated_at`,
      )
      .run(input.developerId, input.profileName ?? input.developerId, timestamp, timestamp);

    this.db
      .prepare(
        `INSERT INTO repos (repo_id, repo_root, repo_name, origin_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(repo_id) DO UPDATE SET
           repo_root = excluded.repo_root,
           repo_name = excluded.repo_name,
           origin_hash = excluded.origin_hash,
           updated_at = excluded.updated_at`,
      )
      .run(
        input.repoId,
        input.repoRoot ?? input.repoId,
        input.repoName ?? input.repoId,
        input.originUrl ? stableHash(input.originUrl) : null,
        timestamp,
        timestamp,
      );
  }

  async searchArtifacts(scope: ScopeContext, query: string, limit: number): Promise<Artifact[]> {
    const normalizedQuery = tokenize(query).join(" ");
    if (!normalizedQuery) {
      return [];
    }

    try {
      const rows = this.db
        .prepare(
          `SELECT a.* FROM artifacts_fts f
           JOIN artifacts a ON a.artifact_id = f.artifact_id
           WHERE f.developer_id = ? AND f.repo_id = ? AND artifacts_fts MATCH ?
           LIMIT ?`,
        )
        .all(scope.developerId, scope.repoId, normalizedQuery, limit) as RowRecord[];

      return rows.map(artifactFromRow);
    } catch {
      return [];
    }
  }

  async findArtifactByExternalKey(
    scope: ScopeContext,
    artifactType: Artifact["artifactType"],
    externalKey: string,
  ): Promise<Artifact | null> {
    const row = this.db
      .prepare(
        `SELECT * FROM artifacts
         WHERE developer_id = ? AND repo_id = ? AND artifact_type = ? AND external_key = ?`,
      )
      .get(scope.developerId, scope.repoId, artifactType, externalKey) as RowRecord | undefined;

    return row ? artifactFromRow(row) : null;
  }

  async upsertArtifact(artifact: Artifact): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO artifacts (
          artifact_id, developer_id, repo_id, artifact_type, external_key, title, content,
          tags_json, pinned, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(artifact_id) DO UPDATE SET
          title = excluded.title,
          external_key = excluded.external_key,
          content = excluded.content,
          tags_json = excluded.tags_json,
          pinned = excluded.pinned,
          updated_at = excluded.updated_at`,
      )
      .run(
        artifact.artifactId,
        artifact.developerId,
        artifact.repoId,
        artifact.artifactType,
        artifact.externalKey ?? null,
        artifact.title,
        artifact.content ?? null,
        JSON.stringify(artifact.tags),
        artifact.pinned ? 1 : 0,
        artifact.createdAt,
        artifact.updatedAt,
      );

    this.db.prepare("DELETE FROM artifacts_fts WHERE artifact_id = ?").run(artifact.artifactId);
    this.db
      .prepare(
        `INSERT INTO artifacts_fts (
          artifact_id, developer_id, repo_id, title, content, tags
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        artifact.artifactId,
        artifact.developerId,
        artifact.repoId,
        artifact.title,
        artifact.content ?? "",
        artifact.tags.join(" "),
      );
  }

  async getArtifact(scope: ScopeContext, artifactId: string): Promise<Artifact | null> {
    const row = this.db
      .prepare("SELECT * FROM artifacts WHERE artifact_id = ?")
      .get(artifactId) as RowRecord | undefined;

    if (!row) {
      return null;
    }

    const artifact = artifactFromRow(row);
    assertSameScope(scope, artifact);
    return artifact;
  }

  async listArtifacts(scope: ScopeContext): Promise<Artifact[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM artifacts
         WHERE developer_id = ? AND repo_id = ?
         ORDER BY updated_at DESC`,
      )
      .all(scope.developerId, scope.repoId) as RowRecord[];

    return rows.map(artifactFromRow);
  }

  async addEdge(edge: Edge): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO edges (
          edge_id, developer_id, repo_id, from_artifact_id, to_artifact_id,
          edge_type, weight, source, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(developer_id, repo_id, from_artifact_id, to_artifact_id, edge_type, source)
        DO UPDATE SET
          weight = excluded.weight,
          created_at = excluded.created_at`,
      )
      .run(
        edge.edgeId,
        edge.developerId,
        edge.repoId,
        edge.fromArtifactId,
        edge.toArtifactId,
        edge.edgeType,
        edge.weight,
        edge.source,
        edge.createdAt,
      );
  }

  async listEdges(scope: ScopeContext): Promise<Edge[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM edges
         WHERE developer_id = ? AND repo_id = ?
         ORDER BY created_at DESC`,
      )
      .all(scope.developerId, scope.repoId) as RowRecord[];

    return rows.map(edgeFromRow);
  }

  async addEvent(event: ContextEvent): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO events (
          event_id, developer_id, repo_id, event_type, artifact_id, payload_json, occurred_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        event.eventId,
        event.developerId,
        event.repoId,
        event.eventType,
        event.artifactId ?? null,
        JSON.stringify(event.payload),
        event.occurredAt,
      );
  }

  async listEvents(scope: ScopeContext): Promise<ContextEvent[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM events
         WHERE developer_id = ? AND repo_id = ?
         ORDER BY occurred_at DESC`,
      )
      .all(scope.developerId, scope.repoId) as RowRecord[];

    return rows.map(eventFromRow);
  }

  async addRetrievalLog(log: RetrievalLog): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO retrieval_logs (
          query_id, developer_id, repo_id, query_text, top_results_json,
          latency_ms, feedback_signal, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        log.queryId,
        log.developerId,
        log.repoId,
        log.queryText,
        JSON.stringify(log.topResults),
        log.latencyMs,
        log.feedbackSignal ?? null,
        log.createdAt,
      );
  }

  async listRetrievalLogs(scope: ScopeContext): Promise<RetrievalLog[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM retrieval_logs
         WHERE developer_id = ? AND repo_id = ?
         ORDER BY created_at DESC`,
      )
      .all(scope.developerId, scope.repoId) as RowRecord[];

    return rows.map(retrievalLogFromRow);
  }

  async close(): Promise<void> {
    this.db.close();
  }
}
