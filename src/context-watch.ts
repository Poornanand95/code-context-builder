#!/usr/bin/env node

import { execFileSync } from "node:child_process";

import { openLocalContext } from "./runtime.ts";
import { scanRepository } from "./scanner.ts";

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

function readGitFingerprint(repoRoot: string): string | null {
  try {
    const head = execFileSync("git", ["-C", repoRoot, "rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const status = execFileSync("git", ["-C", repoRoot, "status", "--porcelain"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return `${head}\n${status}`;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const flags = parseFlags(process.argv.slice(2));
  const profileName = requireFlag(flags, "profile");
  const repoRoot = requireFlag(flags, "repo-root");
  const appHome = optionalFlag(flags, "app-home");
  const intervalSec = parseNumber(optionalFlag(flags, "interval-sec"), 120);
  const once = booleanFlag(flags, "once");

  const context = await openLocalContext({
    appHome,
    profileName,
    repoRoot,
  });
  let lastFingerprint: string | null = null;
  let tickInProgress = false;

  async function runTick(reason: string): Promise<void> {
    if (tickInProgress) {
      return;
    }
    tickInProgress = true;
    try {
      const nextFingerprint = readGitFingerprint(context.repo.repoRoot);
      const shouldScan = !nextFingerprint || nextFingerprint !== lastFingerprint;

      if (!shouldScan) {
        console.log(`[context-watch] ${new Date().toISOString()} skip (${reason}): no repo changes`);
        return;
      }

      const result = await scanRepository({
        sdk: context.sdk,
        repoRoot: context.repo.repoRoot,
        scope: context.scope,
      });
      const diagnostics = await context.sdk.getDiagnostics();
      lastFingerprint = nextFingerprint;

      console.log(
        `[context-watch] ${new Date().toISOString()} scanned (${reason}): files=${result.scannedFiles}, edges=${result.linkedEdges}, symbols=${result.discoveredSymbols}, artifacts=${diagnostics.artifactCount}`,
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[context-watch] tick failed: ${message}`);
    } finally {
      tickInProgress = false;
    }
  }

  console.log(
    `[context-watch] started for profile=${context.profile.profileName} repo=${context.repo.repoRoot} interval=${intervalSec}s`,
  );

  await runTick("startup");
  if (once) {
    await context.sdk.close();
    return;
  }

  const timer = setInterval(() => {
    void runTick("interval");
  }, intervalSec * 1000);

  const shutdown = async (signal: string): Promise<void> => {
    clearInterval(timer);
    console.log(`[context-watch] stopping (${signal})`);
    await context.sdk.close();
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
