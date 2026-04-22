import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

import {
  configureProfileAi,
  InMemoryContextStore,
  LocalContextSdk,
  openLocalContext,
  runBenchmark,
  scanRepository,
  ScopeError,
} from "../src/index.ts";

test("requires scope before use", async () => {
  const sdk = new LocalContextSdk(new InMemoryContextStore());

  await assert.rejects(async () => {
    await sdk.queryContext("sdk");
  }, ScopeError);
});

test("keeps developer and repo context isolated", async () => {
  const store = new InMemoryContextStore();

  const sdkA = new LocalContextSdk(store);
  await sdkA.init({ developerId: "dev_a", repoId: "repo_shared" });
  const noteA = await sdkA.createNote({
    title: "SDK plan",
    content: "Private note for developer A",
    tags: ["sdk", "private"],
  });
  await sdkA.captureEvent({
    eventType: "note_added",
    artifactId: noteA,
  });

  const sdkB = new LocalContextSdk(store);
  await sdkB.init({ developerId: "dev_b", repoId: "repo_shared" });
  const resultB = await sdkB.queryContext("SDK plan");

  assert.equal(resultB.results.length, 0);
});

test("returns lexical matches and graph neighbors", async () => {
  const sdk = new LocalContextSdk(new InMemoryContextStore());
  await sdk.init({ developerId: "dev_local", repoId: "repo_sdk" });

  const fileArtifact = await sdk.createArtifact({
    artifactType: "file",
    title: "src/sdk.ts",
    content: "build SDK code query context",
    tags: ["sdk", "core"],
  });
  const taskArtifact = await sdk.createArtifact({
    artifactType: "task",
    title: "add graph + hybrid retrieval",
    content: "Implement graph expansion and lexical ranking",
    tags: ["graph", "retrieval"],
  });
  const noteArtifact = await sdk.createNote({
    title: "retrieval note",
    content: "Graph-first retrieval is preferred for this repo",
    tags: ["graph", "design"],
  });

  await sdk.linkArtifacts({
    fromArtifactId: taskArtifact,
    toArtifactId: fileArtifact,
    edgeType: "task_for",
    source: "user",
    weight: 2,
  });
  await sdk.linkArtifacts({
    fromArtifactId: noteArtifact,
    toArtifactId: taskArtifact,
    edgeType: "related_to",
    source: "user",
    weight: 1,
  });
  await sdk.captureEvent({
    eventType: "file_edited",
    artifactId: fileArtifact,
  });

  const result = await sdk.queryContext("build SDK code", {
    includeGraphExpansion: true,
    includeExplanation: true,
    limit: 5,
  });

  assert.equal(result.results[0]?.artifact.artifactId, fileArtifact);
  assert.ok(
    result.results.some((entry) => entry.artifact.artifactId === taskArtifact),
    "task should appear through lexical or graph signals",
  );
  assert.ok(
    result.results.some((entry) =>
      entry.reasons.some((reason) => reason.code === "graph_expansion"),
    ),
    "at least one result should include graph expansion reasoning",
  );
});

test("persists scoped context in SQLite across reopen", async () => {
  const appHome = await mkdtemp(join(tmpdir(), "context-builder-home-"));
  const repoRoot = await mkdtemp(join(tmpdir(), "context-builder-repo-"));

  const firstContext = await openLocalContext({
    appHome,
    profileName: "alice",
    repoRoot,
  });
  const noteId = await firstContext.sdk.createNote({
    title: "Persistent note",
    content: "Stored in SQLite for this developer and repo",
    tags: ["persistence"],
  });
  await firstContext.sdk.pinArtifact(noteId);
  const firstResult = await firstContext.sdk.queryContext("persistent");
  assert.equal(firstResult.results[0]?.artifact.artifactId, noteId);
  await firstContext.sdk.close();

  const reopenedContext = await openLocalContext({
    appHome,
    profileName: "alice",
    repoRoot,
  });
  const secondResult = await reopenedContext.sdk.queryContext("persistent");
  const diagnostics = await reopenedContext.sdk.getDiagnostics();

  assert.equal(secondResult.results[0]?.artifact.artifactId, noteId);
  assert.ok(diagnostics.retrievalLogCount >= 2);
  assert.equal(diagnostics.artifactsByType.note, 1);
  await reopenedContext.sdk.close();
});

test("scanner creates file artifacts and import edges", async () => {
  const appHome = await mkdtemp(join(tmpdir(), "context-builder-scan-home-"));
  const repoRoot = await mkdtemp(join(tmpdir(), "context-builder-scan-repo-"));
  await mkdir(join(repoRoot, "src"), { recursive: true });

  await writeFile(
    join(repoRoot, "index.ts"),
    "import { helper } from './src/helper';\nexport const value = helper();\n",
  );
  await writeFile(
    join(repoRoot, "src/helper.ts"),
    "export function helper() { return 'ok'; }\n",
    "utf8",
  );

  const context = await openLocalContext({
    appHome,
    profileName: "bob",
    repoRoot,
  });
  const scanResult = await scanRepository({
    sdk: context.sdk,
    repoRoot,
    scope: context.scope,
  });

  const edges = await context.sdk.listEdges();
  const files = await context.sdk.listArtifacts();

  assert.equal(scanResult.scannedFiles, 2);
  assert.ok(scanResult.discoveredSymbols >= 2);
  assert.ok(files.some((artifact) => artifact.externalKey === "index.ts"));
  assert.ok(files.some((artifact) => artifact.externalKey === "src/helper.ts"));
  assert.ok(files.some((artifact) => artifact.artifactType === "symbol" && artifact.title === "helper"));
  assert.ok(edges.some((edge) => edge.edgeType === "imports"));
  assert.ok(edges.some((edge) => edge.edgeType === "defines"));
  await context.sdk.close();
});

test("CLI supports an end-to-end local note and query flow", async () => {
  const appHome = await mkdtemp(join(tmpdir(), "context-builder-cli-home-"));
  const repoRoot = await mkdtemp(join(tmpdir(), "context-builder-cli-repo-"));
  const cliPath = join(process.cwd(), "src/cli.ts");

  const noteAdd = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      cliPath,
      "note",
      "add",
      "--app-home",
      appHome,
      "--profile",
      "carol",
      "--repo-root",
      repoRoot,
      "--title",
      "Hybrid retrieval plan",
      "--content",
      "Build graph plus hybrid retrieval locally",
      "--tags",
      "graph,retrieval",
    ],
    { encoding: "utf8" },
  );
  assert.equal(noteAdd.status, 0, noteAdd.stderr);

  const query = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      cliPath,
      "query",
      "run",
      "--app-home",
      appHome,
      "--profile",
      "carol",
      "--repo-root",
      repoRoot,
      "--text",
      "hybrid retrieval",
      "--json",
    ],
    { encoding: "utf8" },
  );

  assert.equal(query.status, 0, query.stderr);
  const parsed = JSON.parse(query.stdout) as {
    results: Array<{ artifact: { title: string } }>;
  };
  assert.ok(parsed.results.some((entry) => entry.artifact.title === "Hybrid retrieval plan"));
});

test("CLI can enable the optional AI adapter per developer profile", async () => {
  const appHome = await mkdtemp(join(tmpdir(), "context-builder-cli-ai-home-"));
  const repoRoot = await mkdtemp(join(tmpdir(), "context-builder-cli-ai-repo-"));
  const cliPath = join(process.cwd(), "src/cli.ts");

  const noteAdd = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      cliPath,
      "note",
      "add",
      "--app-home",
      appHome,
      "--profile",
      "erin",
      "--repo-root",
      repoRoot,
      "--title",
      "API client utilities",
      "--content",
      "Library helpers for local development",
      "--tags",
      "api,client,library",
    ],
    { encoding: "utf8" },
  );
  assert.equal(noteAdd.status, 0, noteAdd.stderr);

  const withoutAi = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      cliPath,
      "query",
      "run",
      "--app-home",
      appHome,
      "--profile",
      "erin",
      "--repo-root",
      repoRoot,
      "--text",
      "sdk",
      "--json",
    ],
    { encoding: "utf8" },
  );
  assert.equal(withoutAi.status, 0, withoutAi.stderr);
  const withoutAiParsed = JSON.parse(withoutAi.stdout) as {
    results: Array<{ artifact: { title: string } }>;
  };
  assert.equal(withoutAiParsed.results.length, 0);

  const enableAi = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      cliPath,
      "ai",
      "enable",
      "--app-home",
      appHome,
      "--profile",
      "erin",
      "--scope",
      "profile",
      "--adapter",
      "heuristic",
    ],
    { encoding: "utf8" },
  );
  assert.equal(enableAi.status, 0, enableAi.stderr);

  const withAi = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      cliPath,
      "query",
      "run",
      "--app-home",
      appHome,
      "--profile",
      "erin",
      "--repo-root",
      repoRoot,
      "--text",
      "sdk",
      "--json",
    ],
    { encoding: "utf8" },
  );
  assert.equal(withAi.status, 0, withAi.stderr);
  const withAiParsed = JSON.parse(withAi.stdout) as {
    results: Array<{ artifact: { title: string } }>;
  };
  assert.ok(withAiParsed.results.some((entry) => entry.artifact.title === "API client utilities"));
});

test("AI adapter stays optional and can be enabled per developer profile", async () => {
  const appHome = await mkdtemp(join(tmpdir(), "context-builder-ai-home-"));
  const repoRoot = await mkdtemp(join(tmpdir(), "context-builder-ai-repo-"));

  const baseContext = await openLocalContext({
    appHome,
    profileName: "dana",
    repoRoot,
  });
  await baseContext.sdk.createNote({
    title: "API client utilities",
    content: "Library helpers for the developer toolkit",
    tags: ["api", "client", "library"],
  });
  const withoutAi = await baseContext.sdk.queryContext("sdk", {
    includeExplanation: true,
  });
  assert.equal(baseContext.aiStatus.enabled, false);
  assert.equal(withoutAi.results.length, 0);
  await baseContext.sdk.close();

  await configureProfileAi({
    appHome,
    profileName: "dana",
    ai: {
      enabled: true,
      adapter: "heuristic",
    },
  });

  const aiContext = await openLocalContext({
    appHome,
    profileName: "dana",
    repoRoot,
  });
  const withAi = await aiContext.sdk.queryContext("sdk", {
    includeExplanation: true,
  });

  assert.equal(aiContext.aiStatus.enabled, true);
  assert.equal(aiContext.aiStatus.active, true);
  assert.ok(withAi.results.some((entry) => entry.artifact.title === "API client utilities"));
  assert.ok(
    withAi.results.some((entry) =>
      entry.reasons.some((reason) => reason.code === "ai_adapter_boost"),
    ),
  );
  await aiContext.sdk.close();
});

test("benchmark reports retrieval quality for expected artifacts", async () => {
  const sdk = new LocalContextSdk(new InMemoryContextStore());
  await sdk.init({ developerId: "dev_metrics", repoId: "repo_metrics" });

  await sdk.createNote({
    title: "Graph retrieval note",
    content: "Graph plus hybrid retrieval is the right baseline",
    tags: ["graph", "retrieval"],
  });
  await sdk.createTask({
    title: "Build SDK code",
    content: "Implement the local SDK",
    tags: ["sdk"],
  });

  const report = await runBenchmark({
    sdk,
    cases: [
      {
        query: "graph + hybrid retrieval",
        expectedTitles: ["Graph retrieval note"],
      },
      {
        query: "build sdk code",
        expectedTitles: ["Build SDK code"],
      },
    ],
    limit: 5,
  });

  assert.equal(report.caseCount, 2);
  assert.ok(report.hitRate >= 1);
  assert.ok(report.meanReciprocalRank > 0);
});
