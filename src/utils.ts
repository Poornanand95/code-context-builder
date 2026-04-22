import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";

export function nowIso(): string {
  return new Date().toISOString();
}

export function createId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

export function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

export function stableHash(value: string, length = 16): string {
  return createHash("sha256").update(value).digest("hex").slice(0, length);
}

export function tokenize(value: string): string[] {
  return normalizeText(value)
    .split(/[^a-z0-9_./+-]+/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function createRepoId(input: { repoRoot: string; originUrl?: string }): string {
  return `repo_${stableHash(`${input.repoRoot}::${input.originUrl ?? ""}`)}`;
}

export function createDeveloperId(profileName: string): string {
  return `dev_${stableHash(profileName, 12)}`;
}

export function ensureDir(path: string): void {
  if (!existsSync(path)) {
    mkdirSync(path, { recursive: true });
  }
}

export function normalizeRepoRoot(repoRoot: string): string {
  return resolve(repoRoot);
}

export function writeJsonFile(path: string, value: unknown): void {
  ensureDir(dirname(path));
  writeFileSync(path, JSON.stringify(value, null, 2));
}

export function readJsonFile<T>(path: string): T | null {
  if (!existsSync(path)) {
    return null;
  }

  return JSON.parse(readFileSync(path, "utf8")) as T;
}

export function parseTags(value?: string): string[] {
  if (!value) {
    return [];
  }

  return value
    .split(",")
    .map((tag) => normalizeText(tag))
    .filter(Boolean);
}

export function percentile(values: number[], percentileValue: number): number {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((percentileValue / 100) * sorted.length) - 1),
  );
  return Number(sorted[index].toFixed(2));
}
