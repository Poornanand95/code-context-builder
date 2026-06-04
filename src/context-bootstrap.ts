#!/usr/bin/env node

import { scanRepository } from "./scanner.ts";
import { openLocalContext } from "./runtime.ts";
import type { QueryContextResult } from "./types.ts";

type Flags = Record<string, string | boolean>;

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

function parseNumber(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);
  if (Number.isNaN(parsed) || parsed <= 0) {
    throw new Error("Number flags must be positive numeric values.");
  }
  return parsed;
}

function parseQueries(flags: Flags): string[] {
  const value = optionalFlag(flags, "queries");
  if (!value) {
    return [
      "active task current feature",
      "files recently touched",
      "next implementation steps",
    ];
  }

  return value
    .split("|")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function formatCompactResults(result: QueryContextResult, limit: number): Array<{
  artifactId: string;
  artifactType: string;
  title: string;
  score: number;
  reasons: string[];
}> {
  return result.results.slice(0, limit).map((entry) => {
    return {
      artifactId: entry.artifact.artifactId,
      artifactType: entry.artifact.artifactType,
      title: entry.artifact.title,
      score: Number(entry.score.toFixed(2)),
      reasons: entry.reasons.slice(0, 3).map((reason) => reason.code),
    };
  });
}

function printMarkdown(input: {
  repoRoot: string;
  profileName: string;
  ai: string;
  diagnostics: {
    artifactCount: number;
    edgeCount: number;
    eventCount: number;
    retrievalLogCount: number;
  };
  sessionTop: ReturnType<typeof formatCompactResults>;
  queries: Array<{
    query: string;
    top: ReturnType<typeof formatCompactResults>;
  }>;
}): void {
  console.log("# Context Bootstrap");
  console.log("");
  console.log(`- Repo: ${input.repoRoot}`);
  console.log(`- Profile: ${input.profileName}`);
  console.log(`- AI status: ${input.ai}`);
  console.log(
    `- Stats: artifacts=${input.diagnostics.artifactCount}, edges=${input.diagnostics.edgeCount}, events=${input.diagnostics.eventCount}, logs=${input.diagnostics.retrievalLogCount}`,
  );
  console.log("");
  console.log("## Session Context (top)");
  if (input.sessionTop.length === 0) {
    console.log("- No session context found yet.");
  } else {
    input.sessionTop.forEach((entry, index) => {
      console.log(
        `- ${index + 1}. [${entry.artifactType}] ${entry.title} (score=${entry.score}, reasons=${entry.reasons.join(", ") || "none"})`,
      );
    });
  }

  input.queries.forEach((entry) => {
    console.log("");
    console.log(`## Query: ${entry.query}`);
    if (entry.top.length === 0) {
      console.log("- No matching artifacts.");
      return;
    }
    entry.top.forEach((item, index) => {
      console.log(
        `- ${index + 1}. [${item.artifactType}] ${item.title} (score=${item.score}, reasons=${item.reasons.join(", ") || "none"})`,
      );
    });
  });
}

async function main(): Promise<void> {
  const flags = parseFlags(process.argv.slice(2));
  const profileName = requireFlag(flags, "profile");
  const repoRoot = requireFlag(flags, "repo-root");
  const appHome = optionalFlag(flags, "app-home");
  const refresh = booleanFlag(flags, "refresh");
  const json = booleanFlag(flags, "json");
  const limit = parseNumber(optionalFlag(flags, "limit"), 5);
  const queries = parseQueries(flags);

  const context = await openLocalContext({
    appHome,
    profileName,
    repoRoot,
  });

  try {
    if (refresh) {
      await scanRepository({
        sdk: context.sdk,
        repoRoot: context.repo.repoRoot,
        scope: context.scope,
      });
    }

    const [diagnostics, sessionContext] = await Promise.all([
      context.sdk.getDiagnostics(),
      context.sdk.getSessionContext(),
    ]);
    const queryResults: Array<{
      query: string;
      top: ReturnType<typeof formatCompactResults>;
    }> = [];

    for (const query of queries) {
      const result = await context.sdk.queryContext(query, {
        limit,
        includeGraphExpansion: true,
        includeExplanation: true,
      });
      queryResults.push({
        query,
        top: formatCompactResults(result, limit),
      });
    }

    const payload = {
      generatedAt: new Date().toISOString(),
      repoRoot: context.repo.repoRoot,
      profileName: context.profile.profileName,
      aiStatus: context.aiStatus,
      diagnostics: {
        artifactCount: diagnostics.artifactCount,
        edgeCount: diagnostics.edgeCount,
        eventCount: diagnostics.eventCount,
        retrievalLogCount: diagnostics.retrievalLogCount,
      },
      sessionTop: formatCompactResults(sessionContext, limit),
      queries: queryResults,
    };

    if (json) {
      console.log(JSON.stringify(payload, null, 2));
      return;
    }

    const aiLabel = context.aiStatus.active
      ? `${context.aiStatus.adapter ?? "enabled"} (${context.aiStatus.source})`
      : `disabled (${context.aiStatus.source})`;
    printMarkdown({
      repoRoot: payload.repoRoot,
      profileName: payload.profileName,
      ai: aiLabel,
      diagnostics: payload.diagnostics,
      sessionTop: payload.sessionTop,
      queries: payload.queries,
    });
  } finally {
    await context.sdk.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
