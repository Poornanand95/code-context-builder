#!/usr/bin/env node

import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { getAppHome } from "./runtime.ts";
import { createDeveloperId, readJsonFile } from "./utils.ts";

type Flags = Record<string, string | boolean>;
type RepoMetadata = {
  developerId: string;
  repoId: string;
  repoRoot: string;
  repoName: string;
};

type RetrievalRow = {
  query_text: string;
  top_results_json: string;
  created_at: string;
};

type ArtifactRow = {
  artifact_id: string;
  title: string;
};

type RepoCostSummary = {
  repoId: string;
  repoName: string;
  repoRoot: string;
  queryCount: number;
  manualTokens: number;
  bootstrapTokens: number;
  savedTokens: number;
};

type DailySummary = {
  day: string;
  queryCount: number;
  savedTokens: number;
};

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
  const value = optionalFlag(flags, key);
  if (!value) {
    return fallback;
  }
  const parsed = Number(value);
  if (Number.isNaN(parsed) || parsed <= 0) {
    throw new Error(`Flag --${key} must be a positive number.`);
  }
  return parsed;
}

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function renderBar(value: number, max: number, width: number): string {
  if (max <= 0 || value <= 0) {
    return "".padEnd(width, " ");
  }
  const filled = Math.max(1, Math.round((value / max) * width));
  return "█".repeat(filled).padEnd(width, " ");
}

function loadRepoMetadata(input: {
  appHome: string;
  developerId: string;
  repoRoot?: string;
}): RepoMetadata[] {
  const reposRoot = join(input.appHome, "profiles", input.developerId, "repos");
  if (!existsSync(reposRoot)) {
    return [];
  }

  const repos: RepoMetadata[] = [];
  const repoIds = readdirSync(reposRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  for (const repoId of repoIds) {
    const metadataPath = join(reposRoot, repoId, "repo.json");
    const metadata = readJsonFile<RepoMetadata>(metadataPath);
    if (!metadata) {
      continue;
    }
    if (input.repoRoot && resolve(metadata.repoRoot) !== resolve(input.repoRoot)) {
      continue;
    }
    repos.push(metadata);
  }

  return repos;
}

function analyzeRepo(input: {
  dbPath: string;
  developerId: string;
  repo: RepoMetadata;
  sinceIso: string;
  baselineTokensPerQuery: number;
  bootstrapBaseTokens: number;
  bootstrapPerResultTokens: number;
  titleCharsPerToken: number;
}): {
  summary: RepoCostSummary;
  daily: DailySummary[];
} {
  const db = new DatabaseSync(input.dbPath);

  try {
    const logs = db
      .prepare(
        `SELECT query_text, top_results_json, created_at
         FROM retrieval_logs
         WHERE developer_id = ? AND repo_id = ? AND created_at >= ?
         ORDER BY created_at ASC`,
      )
      .all(input.developerId, input.repo.repoId, input.sinceIso) as RetrievalRow[];

    const artifacts = db
      .prepare(
        `SELECT artifact_id, title
         FROM artifacts
         WHERE developer_id = ? AND repo_id = ?`,
      )
      .all(input.developerId, input.repo.repoId) as ArtifactRow[];
    const artifactTitleById = new Map<string, string>();
    for (const row of artifacts) {
      artifactTitleById.set(row.artifact_id, row.title);
    }

    let manualTokens = 0;
    let bootstrapTokens = 0;
    let savedTokens = 0;
    const byDay = new Map<string, DailySummary>();

    for (const log of logs) {
      const topResultIds = JSON.parse(log.top_results_json) as string[];
      const resultCount = topResultIds.length;
      let titleChars = 0;
      for (const artifactId of topResultIds) {
        titleChars += artifactTitleById.get(artifactId)?.length ?? 0;
      }

      const estimatedBootstrapTokens =
        input.bootstrapBaseTokens +
        resultCount * input.bootstrapPerResultTokens +
        Math.ceil(titleChars / input.titleCharsPerToken);
      const estimatedManualTokens = input.baselineTokensPerQuery;
      const estimatedSavedTokens = Math.max(estimatedManualTokens - estimatedBootstrapTokens, 0);

      manualTokens += estimatedManualTokens;
      bootstrapTokens += estimatedBootstrapTokens;
      savedTokens += estimatedSavedTokens;

      const day = log.created_at.slice(0, 10);
      const current = byDay.get(day) ?? {
        day,
        queryCount: 0,
        savedTokens: 0,
      };
      current.queryCount += 1;
      current.savedTokens += estimatedSavedTokens;
      byDay.set(day, current);
    }

    return {
      summary: {
        repoId: input.repo.repoId,
        repoName: input.repo.repoName,
        repoRoot: input.repo.repoRoot,
        queryCount: logs.length,
        manualTokens,
        bootstrapTokens,
        savedTokens,
      },
      daily: [...byDay.values()].sort((left, right) => left.day.localeCompare(right.day)),
    };
  } finally {
    db.close();
  }
}

function printRepoChart(input: {
  rows: RepoCostSummary[];
  width: number;
}): void {
  console.log("\n## Savings By Repo");
  if (input.rows.length === 0) {
    console.log("(no retrieval logs found in selected window)");
    return;
  }

  const maxSaved = Math.max(...input.rows.map((row) => row.savedTokens));
  for (const row of input.rows) {
    const label = `${row.repoName}`.slice(0, 28).padEnd(28, " ");
    const bar = renderBar(row.savedTokens, maxSaved, input.width);
    console.log(
      `${label} |${bar}| ${formatNumber(Math.round(row.savedTokens))} tokens (${row.queryCount} queries)`,
    );
  }
}

function printDailyChart(input: {
  rows: DailySummary[];
  width: number;
}): void {
  console.log("\n## Daily Savings Trend");
  if (input.rows.length === 0) {
    console.log("(no daily data in selected window)");
    return;
  }
  const maxSaved = Math.max(...input.rows.map((row) => row.savedTokens));
  for (const row of input.rows) {
    const bar = renderBar(row.savedTokens, maxSaved, input.width);
    console.log(
      `${row.day} |${bar}| ${formatNumber(Math.round(row.savedTokens))} tokens (${row.queryCount} queries)`,
    );
  }
}

async function main(): Promise<void> {
  const flags = parseFlags(process.argv.slice(2));
  const profileName = requireFlag(flags, "profile");
  const appHome = getAppHome(optionalFlag(flags, "app-home"));
  const repoRootFilter = optionalFlag(flags, "repo-root");
  const windowDays = numberFlag(flags, "window-days", 30);
  const topRepos = numberFlag(flags, "top", 10);
  const chartWidth = numberFlag(flags, "chart-width", 36);
  const baselineTokensPerQuery = numberFlag(flags, "baseline-tokens", 6000);
  const bootstrapBaseTokens = numberFlag(flags, "bootstrap-base-tokens", 120);
  const bootstrapPerResultTokens = numberFlag(flags, "bootstrap-per-result-tokens", 35);
  const titleCharsPerToken = numberFlag(flags, "title-chars-per-token", 4);
  const pricePer1mTokens = numberFlag(flags, "price-per-1m-tokens", 0.000001);
  const outputJson = booleanFlag(flags, "json");

  const now = Date.now();
  const sinceIso = new Date(now - windowDays * 24 * 60 * 60 * 1000).toISOString();
  const developerId = createDeveloperId(profileName);
  const repos = loadRepoMetadata({
    appHome,
    developerId,
    repoRoot: repoRootFilter,
  });

  const repoSummaries: RepoCostSummary[] = [];
  const dailyMerged = new Map<string, DailySummary>();

  for (const repo of repos) {
    const dbPath = join(appHome, "profiles", developerId, "repos", repo.repoId, "context.db");
    if (!existsSync(dbPath)) {
      continue;
    }
    const analysis = analyzeRepo({
      dbPath,
      developerId,
      repo,
      sinceIso,
      baselineTokensPerQuery,
      bootstrapBaseTokens,
      bootstrapPerResultTokens,
      titleCharsPerToken,
    });
    repoSummaries.push(analysis.summary);

    for (const day of analysis.daily) {
      const existing = dailyMerged.get(day.day) ?? {
        day: day.day,
        queryCount: 0,
        savedTokens: 0,
      };
      existing.queryCount += day.queryCount;
      existing.savedTokens += day.savedTokens;
      dailyMerged.set(day.day, existing);
    }
  }

  repoSummaries.sort((left, right) => right.savedTokens - left.savedTokens);
  const top = repoSummaries.slice(0, topRepos);
  const totalManual = repoSummaries.reduce((sum, row) => sum + row.manualTokens, 0);
  const totalBootstrap = repoSummaries.reduce((sum, row) => sum + row.bootstrapTokens, 0);
  const totalSaved = repoSummaries.reduce((sum, row) => sum + row.savedTokens, 0);
  const totalQueries = repoSummaries.reduce((sum, row) => sum + row.queryCount, 0);
  const savingPercent = totalManual === 0 ? 0 : (totalSaved / totalManual) * 100;
  const estimatedCostSaved = (totalSaved / 1_000_000) * pricePer1mTokens;
  const dailyRows = [...dailyMerged.values()].sort((left, right) => left.day.localeCompare(right.day));

  const payload = {
    profileName,
    developerId,
    appHome,
    windowDays,
    since: sinceIso,
    assumptions: {
      baselineTokensPerQuery,
      bootstrapBaseTokens,
      bootstrapPerResultTokens,
      titleCharsPerToken,
      pricePer1mTokens,
    },
    totals: {
      repositories: repoSummaries.length,
      queries: totalQueries,
      manualTokens: Math.round(totalManual),
      bootstrapTokens: Math.round(totalBootstrap),
      savedTokens: Math.round(totalSaved),
      savingsPercent: Number(savingPercent.toFixed(2)),
      estimatedCostSaved: Number(estimatedCostSaved.toFixed(6)),
    },
    repositories: top.map((row) => ({
      ...row,
      manualTokens: Math.round(row.manualTokens),
      bootstrapTokens: Math.round(row.bootstrapTokens),
      savedTokens: Math.round(row.savedTokens),
      savingsPercent:
        row.manualTokens === 0 ? 0 : Number(((row.savedTokens / row.manualTokens) * 100).toFixed(2)),
    })),
    daily: dailyRows.map((day) => ({
      day: day.day,
      queryCount: day.queryCount,
      savedTokens: Math.round(day.savedTokens),
    })),
  };

  if (outputJson) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  console.log("# Token Savings Report");
  console.log(`Profile: ${payload.profileName} (${payload.developerId})`);
  console.log(`Window: last ${payload.windowDays} day(s), since ${payload.since}`);
  console.log(
    `Assumptions: baseline/query=${baselineTokensPerQuery}, bootstrap_base=${bootstrapBaseTokens}, bootstrap_per_result=${bootstrapPerResultTokens}, title_chars_per_token=${titleCharsPerToken}`,
  );
  console.log(
    `Totals: repos=${payload.totals.repositories}, queries=${formatNumber(payload.totals.queries)}, saved=${formatNumber(payload.totals.savedTokens)} tokens (${payload.totals.savingsPercent}%)`,
  );
  console.log(
    `Estimated cost saved: ${payload.totals.estimatedCostSaved.toFixed(6)} (using ${pricePer1mTokens}/1M tokens)`,
  );

  printRepoChart({
    rows: payload.repositories,
    width: chartWidth,
  });
  printDailyChart({
    rows: payload.daily,
    width: chartWidth,
  });
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
