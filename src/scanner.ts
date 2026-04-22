import { readFile } from "node:fs/promises";
import { readdir, stat } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";
import { posix } from "node:path";

import { LocalContextSdk } from "./sdk.ts";
import type { ScopeContext, ScanResult } from "./types.ts";

const IGNORED_DIRECTORIES = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".next",
  ".turbo",
  "coverage",
]);

const RESOLVABLE_EXTENSIONS = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".json",
  ".py",
];

function toRepoPath(repoRoot: string, absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function deriveTags(repoPath: string): string[] {
  const extension = extname(repoPath).replace(/^\./, "");
  const parts = repoPath.split("/").filter(Boolean);
  const tags = new Set<string>(["file"]);
  if (extension) {
    tags.add(extension);
  }
  for (const part of parts.slice(0, -1)) {
    tags.add(part.toLowerCase());
  }
  return [...tags];
}

function isLikelyText(buffer: Buffer): boolean {
  return !buffer.includes(0);
}

async function collectFiles(repoRoot: string): Promise<string[]> {
  const results: string[] = [];

  async function walk(currentPath: string): Promise<void> {
    const entries = await readdir(currentPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (IGNORED_DIRECTORIES.has(entry.name)) {
          continue;
        }
        await walk(join(currentPath, entry.name));
      } else if (entry.isFile()) {
        results.push(join(currentPath, entry.name));
      }
    }
  }

  await walk(repoRoot);
  return results;
}

function extractImportSpecifiers(repoPath: string, content: string): string[] {
  const specifiers = new Set<string>();
  const extension = extname(repoPath);

  if ([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"].includes(extension)) {
    const patterns = [
      /import\s+[^'"]*?from\s+['"]([^'"]+)['"]/g,
      /export\s+[^'"]*?from\s+['"]([^'"]+)['"]/g,
      /require\(['"]([^'"]+)['"]\)/g,
      /import\(['"]([^'"]+)['"]\)/g,
    ];

    for (const pattern of patterns) {
      for (const match of content.matchAll(pattern)) {
        if (match[1]) {
          specifiers.add(match[1]);
        }
      }
    }
  }

  if (extension === ".py") {
    for (const match of content.matchAll(/from\s+([.\w]+)\s+import\s+/g)) {
      if (match[1]) {
        specifiers.add(match[1]);
      }
    }
  }

  return [...specifiers];
}

function extractSymbols(repoPath: string, content: string): string[] {
  const symbols = new Set<string>();
  const extension = extname(repoPath);

  if ([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"].includes(extension)) {
    const patterns = [
      /export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g,
      /(?:^|\n)\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g,
      /export\s+class\s+([A-Za-z_$][\w$]*)/g,
      /(?:^|\n)\s*class\s+([A-Za-z_$][\w$]*)/g,
      /export\s+const\s+([A-Za-z_$][\w$]*)/g,
      /export\s+let\s+([A-Za-z_$][\w$]*)/g,
    ];

    for (const pattern of patterns) {
      for (const match of content.matchAll(pattern)) {
        if (match[1]) {
          symbols.add(match[1]);
        }
      }
    }
  }

  if (extension === ".py") {
    for (const pattern of [/^\s*def\s+([A-Za-z_][\w]*)/gm, /^\s*class\s+([A-Za-z_][\w]*)/gm]) {
      for (const match of content.matchAll(pattern)) {
        if (match[1]) {
          symbols.add(match[1]);
        }
      }
    }
  }

  return [...symbols];
}

function resolveImportTarget(repoPath: string, specifier: string, knownFiles: Set<string>): string | null {
  if (specifier.startsWith(".")) {
    const sourceDir = posix.dirname(repoPath);
    const normalizedBase = posix.normalize(posix.join(sourceDir, specifier));
    const candidates = new Set<string>();

    candidates.add(normalizedBase);
    for (const extension of RESOLVABLE_EXTENSIONS) {
      candidates.add(`${normalizedBase}${extension}`);
      candidates.add(posix.join(normalizedBase, `index${extension}`));
    }

    for (const candidate of candidates) {
      if (knownFiles.has(candidate)) {
        return candidate;
      }
    }
  }

  if (specifier.includes(".") && !specifier.startsWith(".")) {
    const pythonPath = `${specifier.replaceAll(".", "/")}.py`;
    if (knownFiles.has(pythonPath)) {
      return pythonPath;
    }
  }

  return null;
}

export async function scanRepository(input: {
  sdk: LocalContextSdk;
  repoRoot: string;
  scope: ScopeContext;
}): Promise<ScanResult> {
  const absoluteFiles = await collectFiles(input.repoRoot);
  const repoPaths = absoluteFiles.map((filePath) => toRepoPath(input.repoRoot, filePath));
  const knownFiles = new Set(repoPaths);
  const fileIds = new Map<string, string>();
  const skippedFiles: string[] = [];
  let linkedEdges = 0;
  let discoveredSymbols = 0;

  for (const absoluteFilePath of absoluteFiles) {
    const info = await stat(absoluteFilePath);
    const repoPath = toRepoPath(input.repoRoot, absoluteFilePath);

    if (info.size > 1024 * 512) {
      skippedFiles.push(repoPath);
      continue;
    }

    const buffer = await readFile(absoluteFilePath);
    if (!isLikelyText(buffer)) {
      skippedFiles.push(repoPath);
      continue;
    }

    const content = buffer.toString("utf8");
    const artifactId = await input.sdk.upsertArtifact({
      artifactType: "file",
      title: repoPath,
      externalKey: repoPath,
      content,
      tags: deriveTags(repoPath),
    });
    fileIds.set(repoPath, artifactId);

    const symbols = extractSymbols(repoPath, content);
    for (const symbol of symbols) {
      const symbolId = await input.sdk.upsertArtifact({
        artifactType: "symbol",
        title: symbol,
        externalKey: `symbol:${repoPath}#${symbol}`,
        content: `${symbol} defined in ${repoPath}`,
        tags: ["symbol", extname(repoPath).replace(/^\./, ""), repoPath],
      });
      await input.sdk.linkArtifacts({
        fromArtifactId: artifactId,
        toArtifactId: symbolId,
        edgeType: "defines",
        source: "scanner",
        weight: 1.2,
      });
      discoveredSymbols += 1;
    }
  }

  for (const absoluteFilePath of absoluteFiles) {
    const repoPath = toRepoPath(input.repoRoot, absoluteFilePath);
    const fromArtifactId = fileIds.get(repoPath);
    if (!fromArtifactId) {
      continue;
    }

    const content = await readFile(absoluteFilePath, "utf8");
    const specifiers = extractImportSpecifiers(repoPath, content);
    for (const specifier of specifiers) {
      const targetRepoPath = resolveImportTarget(repoPath, specifier, knownFiles);
      if (!targetRepoPath) {
        continue;
      }

      const toArtifactId = fileIds.get(targetRepoPath);
      if (!toArtifactId) {
        continue;
      }

      await input.sdk.linkArtifacts({
        fromArtifactId,
        toArtifactId,
        edgeType: "imports",
        source: "scanner",
        weight: 1.5,
      });
      linkedEdges += 1;
    }
  }

  await input.sdk.captureEvent({
    eventType: "repo_scanned",
    payload: {
      scannedFiles: fileIds.size,
      linkedEdges,
      discoveredSymbols,
      skippedFiles: skippedFiles.length,
    },
  });

  return {
    scope: input.scope,
    scannedFiles: fileIds.size,
    linkedEdges,
    discoveredSymbols,
    skippedFiles,
  };
}
