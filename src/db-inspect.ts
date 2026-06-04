#!/usr/bin/env node

import { DatabaseSync } from "node:sqlite";

import { ensureLocalProfile, ensureRepoRegistration } from "./runtime.ts";

type Flags = Record<string, string | boolean>;
type Row = Record<string, unknown>;

function parseFlags(argv: string[]): Flags {
  const flags: Flags = {};

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith("--")) {
      continue;
    }

    const key = value.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      flags[key] = true;
      continue;
    }

    flags[key] = next;
    index += 1;
  }

  return flags;
}

function requireFlag(flags: Flags, key: string): string {
  const value = flags[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Missing required flag: --${key}`);
  }
  return value;
}

function optionalFlag(flags: Flags, key: string): string | undefined {
  const value = flags[key];
  return typeof value === "string" ? value : undefined;
}

function booleanFlag(flags: Flags, key: string): boolean {
  return flags[key] === true;
}

function numberFlag(flags: Flags, key: string, fallback: number): number {
  const raw = optionalFlag(flags, key);
  if (!raw) {
    return fallback;
  }
  const parsed = Number(raw);
  if (Number.isNaN(parsed) || parsed <= 0) {
    throw new Error(`Flag --${key} must be a positive number.`);
  }
  return parsed;
}

function printSection(title: string, rows: Row[]): void {
  console.log(`\n## ${title}`);
  if (rows.length === 0) {
    console.log("(no rows)");
    return;
  }
  console.table(rows);
}

async function main(): Promise<void> {
  const flags = parseFlags(process.argv.slice(2));
  const profileName = requireFlag(flags, "profile");
  const repoRoot = requireFlag(flags, "repo-root");
  const appHome = optionalFlag(flags, "app-home");
  const limit = numberFlag(flags, "limit", 20);
  const outputJson = booleanFlag(flags, "json");

  const profile = await ensureLocalProfile({
    appHome,
    profileName,
  });
  const repo = await ensureRepoRegistration({
    appHome,
    profile,
    repoRoot,
  });

  const db = new DatabaseSync(repo.dbPath);

  try {
    const artifactTypeCounts = db.prepare(
      `SELECT artifact_type, COUNT(*) AS count
       FROM artifacts
       WHERE developer_id = ? AND repo_id = ?
       GROUP BY artifact_type
       ORDER BY count DESC`,
    ).all(profile.developerId, repo.repoId) as Row[];

    const edgeTypeCounts = db.prepare(
      `SELECT edge_type, COUNT(*) AS count
       FROM edges
       WHERE developer_id = ? AND repo_id = ?
       GROUP BY edge_type
       ORDER BY count DESC`,
    ).all(profile.developerId, repo.repoId) as Row[];

    const recentArtifacts = db.prepare(
      `SELECT artifact_id, artifact_type, title, pinned, updated_at
       FROM artifacts
       WHERE developer_id = ? AND repo_id = ?
       ORDER BY updated_at DESC
       LIMIT ?`,
    ).all(profile.developerId, repo.repoId, limit) as Row[];

    const recentEdges = db.prepare(
      `SELECT edge_type, source, from_artifact_id, to_artifact_id, weight, created_at
       FROM edges
       WHERE developer_id = ? AND repo_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
    ).all(profile.developerId, repo.repoId, limit) as Row[];

    const recentEvents = db.prepare(
      `SELECT event_type, artifact_id, occurred_at, payload_json
       FROM events
       WHERE developer_id = ? AND repo_id = ?
       ORDER BY occurred_at DESC
       LIMIT ?`,
    ).all(profile.developerId, repo.repoId, limit) as Row[];

    const recentQueries = db.prepare(
      `SELECT query_text, latency_ms, created_at
       FROM retrieval_logs
       WHERE developer_id = ? AND repo_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
    ).all(profile.developerId, repo.repoId, limit) as Row[];

    const output = {
      profileName: profile.profileName,
      developerId: profile.developerId,
      repoRoot: repo.repoRoot,
      repoId: repo.repoId,
      dbPath: repo.dbPath,
      artifactTypeCounts,
      edgeTypeCounts,
      recentArtifacts,
      recentEdges,
      recentEvents,
      recentQueries,
    };

    if (outputJson) {
      console.log(JSON.stringify(output, null, 2));
      return;
    }

    console.log("# DB Inspect");
    console.log(`Profile: ${output.profileName} (${output.developerId})`);
    console.log(`Repo: ${output.repoRoot} (${output.repoId})`);
    console.log(`DB: ${output.dbPath}`);
    printSection("Artifact Type Counts", artifactTypeCounts);
    printSection("Edge Type Counts", edgeTypeCounts);
    printSection(`Recent Artifacts (limit ${limit})`, recentArtifacts);
    printSection(`Recent Edges (limit ${limit})`, recentEdges);
    printSection(`Recent Events (limit ${limit})`, recentEvents);
    printSection(`Recent Retrieval Logs (limit ${limit})`, recentQueries);
  } finally {
    db.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
