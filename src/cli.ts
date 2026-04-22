#!/usr/bin/env node

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import type { AiAdapterConfig, QueryContextResult } from "./types.ts";
import {
  ensureDir,
  parseTags,
} from "./utils.ts";
import {
  configureProfileAi,
  configureRepoAi,
  ensureLocalProfile,
  ensureRepoRegistration,
  openLocalContext,
} from "./runtime.ts";
import { runBenchmark } from "./benchmark.ts";
import { scanRepository } from "./scanner.ts";

function parseFlags(argv: string[]): Record<string, string | boolean> {
  const flags: Record<string, string | boolean> = {};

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

function requireFlag(flags: Record<string, string | boolean>, key: string): string {
  const value = flags[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Missing required flag: --${key}`);
  }
  return value;
}

function optionalFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const value = flags[key];
  return typeof value === "string" ? value : undefined;
}

function booleanFlag(flags: Record<string, string | boolean>, key: string): boolean {
  return flags[key] === true;
}

function numberFlag(flags: Record<string, string | boolean>, key: string, fallback: number): number {
  const value = optionalFlag(flags, key);
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    throw new Error(`Flag --${key} must be a number.`);
  }

  return parsed;
}

function scopeFlag(flags: Record<string, string | boolean>): "profile" | "repo" {
  const value = optionalFlag(flags, "scope");
  if (!value) {
    return "profile";
  }

  if (value !== "profile" && value !== "repo") {
    throw new Error("Flag --scope must be either 'profile' or 'repo'.");
  }

  return value;
}

function buildAiConfig(flags: Record<string, string | boolean>, enabled: boolean): AiAdapterConfig {
  return {
    enabled,
    adapter: optionalFlag(flags, "adapter"),
    model: optionalFlag(flags, "model"),
  };
}

function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

function printQueryResult(result: QueryContextResult): void {
  console.log(`Scope: ${result.scope.developerId} / ${result.scope.repoId}`);
  console.log(`Query: ${result.query}`);
  console.log("");

  if (result.results.length === 0) {
    console.log("No matching artifacts found.");
    return;
  }

  result.results.forEach((entry, index) => {
    console.log(`${index + 1}. [${entry.score}] ${entry.artifact.artifactType} ${entry.artifact.title}`);
    entry.reasons.forEach((reason) => {
      console.log(`   - ${reason.code}: ${reason.detail} (+${reason.weight})`);
    });
  });
}

async function withContext<T>(
  flags: Record<string, string | boolean>,
  callback: (value: Awaited<ReturnType<typeof openLocalContext>>) => Promise<T>,
): Promise<T> {
  const context = await openLocalContext({
    appHome: optionalFlag(flags, "app-home"),
    profileName: requireFlag(flags, "profile"),
    repoRoot: requireFlag(flags, "repo-root"),
    repoName: optionalFlag(flags, "repo-name"),
    originUrl: optionalFlag(flags, "origin-url"),
  });

  try {
    return await callback(context);
  } finally {
    await context.sdk.close();
  }
}

async function main(): Promise<void> {
  const [group, action, ...rest] = process.argv.slice(2);
  const flags = parseFlags(rest);
  const command = `${group ?? ""} ${action ?? ""}`.trim();

  switch (command) {
    case "profile init": {
      const profile = await ensureLocalProfile({
        appHome: optionalFlag(flags, "app-home"),
        profileName: requireFlag(flags, "name"),
      });
      printJson(profile);
      return;
    }

    case "repo init": {
      const profile = await ensureLocalProfile({
        appHome: optionalFlag(flags, "app-home"),
        profileName: requireFlag(flags, "profile"),
      });
      const repo = await ensureRepoRegistration({
        appHome: optionalFlag(flags, "app-home"),
        profile,
        repoRoot: requireFlag(flags, "repo-root"),
        repoName: optionalFlag(flags, "repo-name"),
        originUrl: optionalFlag(flags, "origin-url"),
      });
      const context = await openLocalContext({
        appHome: optionalFlag(flags, "app-home"),
        profileName: profile.profileName,
        repoRoot: repo.repoRoot,
        repoName: repo.repoName,
        originUrl: repo.originUrl,
      });
      await context.sdk.close();
      printJson(repo);
      return;
    }

    case "ai enable": {
      const scope = scopeFlag(flags);
      const ai = buildAiConfig(flags, true);

      if (scope === "repo") {
        const repo = await configureRepoAi({
          appHome: optionalFlag(flags, "app-home"),
          profileName: requireFlag(flags, "profile"),
          repoRoot: requireFlag(flags, "repo-root"),
          repoName: optionalFlag(flags, "repo-name"),
          originUrl: optionalFlag(flags, "origin-url"),
          ai,
        });
        printJson({
          scope,
          ai: repo.ai,
          repoId: repo.repoId,
        });
        return;
      }

      const profile = await configureProfileAi({
        appHome: optionalFlag(flags, "app-home"),
        profileName: requireFlag(flags, "profile"),
        ai,
      });
      printJson({
        scope,
        ai: profile.ai,
        developerId: profile.developerId,
      });
      return;
    }

    case "ai disable": {
      const scope = scopeFlag(flags);
      const ai = buildAiConfig(flags, false);

      if (scope === "repo") {
        const repo = await configureRepoAi({
          appHome: optionalFlag(flags, "app-home"),
          profileName: requireFlag(flags, "profile"),
          repoRoot: requireFlag(flags, "repo-root"),
          repoName: optionalFlag(flags, "repo-name"),
          originUrl: optionalFlag(flags, "origin-url"),
          ai,
        });
        printJson({
          scope,
          ai: repo.ai,
          repoId: repo.repoId,
        });
        return;
      }

      const profile = await configureProfileAi({
        appHome: optionalFlag(flags, "app-home"),
        profileName: requireFlag(flags, "profile"),
        ai,
      });
      printJson({
        scope,
        ai: profile.ai,
        developerId: profile.developerId,
      });
      return;
    }

    case "ai status": {
      const repoRoot = optionalFlag(flags, "repo-root");
      if (repoRoot) {
        const context = await openLocalContext({
          appHome: optionalFlag(flags, "app-home"),
          profileName: requireFlag(flags, "profile"),
          repoRoot,
          repoName: optionalFlag(flags, "repo-name"),
          originUrl: optionalFlag(flags, "origin-url"),
        });
        try {
          printJson({
            scope: "resolved",
            aiStatus: context.aiStatus,
            profileAi: context.profile.ai,
            repoAi: context.repo.ai,
          });
        } finally {
          await context.sdk.close();
        }
        return;
      }

      const profile = await ensureLocalProfile({
        appHome: optionalFlag(flags, "app-home"),
        profileName: requireFlag(flags, "profile"),
      });
      printJson({
        scope: "profile",
        ai: profile.ai ?? {
          enabled: false,
        },
      });
      return;
    }

    case "artifact add": {
      await withContext(flags, async ({ sdk }) => {
        const artifactId = await sdk.createArtifact({
          artifactType: requireFlag(flags, "type") as "file" | "symbol" | "note" | "task" | "command" | "session",
          title: requireFlag(flags, "title"),
          content: optionalFlag(flags, "content"),
          externalKey: optionalFlag(flags, "external-key"),
          tags: parseTags(optionalFlag(flags, "tags")),
        });
        printJson({ artifactId });
      });
      return;
    }

    case "note add": {
      await withContext(flags, async ({ sdk }) => {
        const artifactId = await sdk.createNote({
          title: requireFlag(flags, "title"),
          content: optionalFlag(flags, "content"),
          externalKey: optionalFlag(flags, "external-key"),
          tags: parseTags(optionalFlag(flags, "tags")),
        });
        printJson({ artifactId });
      });
      return;
    }

    case "task add": {
      await withContext(flags, async ({ sdk }) => {
        const artifactId = await sdk.createTask({
          title: requireFlag(flags, "title"),
          content: optionalFlag(flags, "content"),
          externalKey: optionalFlag(flags, "external-key"),
          tags: parseTags(optionalFlag(flags, "tags")),
        });
        printJson({ artifactId });
      });
      return;
    }

    case "event add": {
      await withContext(flags, async ({ sdk }) => {
        const payload = optionalFlag(flags, "payload");
        await sdk.captureEvent({
          eventType: requireFlag(flags, "type") as
            | "file_opened"
            | "file_edited"
            | "command_executed"
            | "note_added"
            | "task_created"
            | "artifact_pinned"
            | "repo_scanned",
          artifactId: optionalFlag(flags, "artifact"),
          payload: payload ? (JSON.parse(payload) as Record<string, unknown>) : {},
        });
        printJson({ status: "ok" });
      });
      return;
    }

    case "link add": {
      await withContext(flags, async ({ sdk }) => {
        await sdk.linkArtifacts({
          fromArtifactId: requireFlag(flags, "from"),
          toArtifactId: requireFlag(flags, "to"),
          edgeType: requireFlag(flags, "edge-type") as
            | "imports"
            | "references"
            | "defines"
            | "related_to"
            | "note_for"
            | "task_for"
            | "session_touch",
          weight: numberFlag(flags, "weight", 1),
          source: (optionalFlag(flags, "source") as "scanner" | "user" | "event" | "inference" | undefined) ?? "user",
        });
        printJson({ status: "ok" });
      });
      return;
    }

    case "pin add": {
      await withContext(flags, async ({ sdk }) => {
        await sdk.pinArtifact(requireFlag(flags, "artifact"));
        printJson({ status: "ok" });
      });
      return;
    }

    case "scan repo": {
      await withContext(flags, async ({ sdk, repo, scope }) => {
        const result = await scanRepository({
          sdk,
          repoRoot: repo.repoRoot,
          scope,
        });
        printJson(result);
      });
      return;
    }

    case "query run": {
      await withContext(flags, async ({ sdk }) => {
        const result = await sdk.queryContext(requireFlag(flags, "text"), {
          limit: numberFlag(flags, "limit", 10),
          includeGraphExpansion: true,
          includeExplanation: true,
        });

        if (booleanFlag(flags, "json")) {
          printJson(result);
          return;
        }

        printQueryResult(result);
      });
      return;
    }

    case "session show": {
      await withContext(flags, async ({ sdk }) => {
        const result = await sdk.getSessionContext();
        printJson(result);
      });
      return;
    }

    case "inspect stats": {
      await withContext(flags, async ({ sdk }) => {
        const diagnostics = await sdk.getDiagnostics();
        printJson(diagnostics);
      });
      return;
    }

    case "benchmark run": {
      await withContext(flags, async ({ sdk }) => {
        const casesPath = resolve(requireFlag(flags, "cases"));
        const cases = JSON.parse(readFileSync(casesPath, "utf8")) as Array<{
          query: string;
          expectedTitles?: string[];
          expectedArtifactIds?: string[];
        }>;
        const report = await runBenchmark({
          sdk,
          cases,
          limit: numberFlag(flags, "limit", 5),
        });
        printJson(report);
      });
      return;
    }

    case "export scope": {
      await withContext(flags, async ({ sdk }) => {
        const outputPath = resolve(requireFlag(flags, "output"));
        const bundle = await sdk.exportScope();
        ensureDir(dirname(outputPath));
        writeFileSync(outputPath, JSON.stringify(bundle, null, 2));
        printJson({ outputPath });
      });
      return;
    }

    default: {
      console.log(`Unknown command: ${command || "<none>"}`);
      console.log("Supported commands:");
      console.log("  profile init --name <profile>");
      console.log("  repo init --profile <profile> --repo-root <path>");
      console.log("  ai enable --profile <profile> [--scope profile|repo] [--repo-root <path>] --adapter heuristic");
      console.log("  ai disable --profile <profile> [--scope profile|repo] [--repo-root <path>]");
      console.log("  ai status --profile <profile> [--repo-root <path>]");
      console.log("  artifact add --profile <profile> --repo-root <path> --type <type> --title <title>");
      console.log("  note add --profile <profile> --repo-root <path> --title <title>");
      console.log("  task add --profile <profile> --repo-root <path> --title <title>");
      console.log("  event add --profile <profile> --repo-root <path> --type <eventType>");
      console.log("  link add --profile <profile> --repo-root <path> --from <id> --to <id> --edge-type <type>");
      console.log("  pin add --profile <profile> --repo-root <path> --artifact <id>");
      console.log("  scan repo --profile <profile> --repo-root <path>");
      console.log("  query run --profile <profile> --repo-root <path> --text <query> [--json]");
      console.log("  session show --profile <profile> --repo-root <path>");
      console.log("  inspect stats --profile <profile> --repo-root <path>");
      console.log("  benchmark run --profile <profile> --repo-root <path> --cases <file>");
      console.log("  export scope --profile <profile> --repo-root <path> --output <file>");
      process.exitCode = 1;
    }
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
