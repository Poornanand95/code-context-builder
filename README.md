# Context Builder

Local-only developer context SDK with strict per-developer and per-repo isolation.

## Current Status

Implemented:
- SDK initialization with explicit scope
- in-memory context store
- SQLite-backed persistent context store
- local profile and repo registration
- optional AI adapter support with local enable/disable controls
- artifact creation
- note creation
- task creation
- event capture
- graph edge linking
- repo scanner for file, symbol, and import/define graph extraction
- hybrid retrieval with SQLite FTS, lexical match, recency, pin boost, and graph expansion
- retrieval logging and diagnostics
- benchmark runner for query-quality validation
- JSON export for scoped local context
- CLI for end-to-end local workflows
- SQL schema for the SQLite-backed store
- baseline and end-to-end tests for isolation, persistence, and scanning

Not implemented yet:
- remote provider-specific AI adapters beyond the built-in local heuristic adapter

## Project Structure

```text
docs/   architecture, planning, validation docs
src/    SDK, storage contracts, in-memory store, ranker
sql/    schema draft for local persistence
test/   baseline tests
```

Step-by-step guides live in:
- [docs/guides/README.md](/Users/poornanand.verma/Desktop/context_builder/docs/guides/README.md)
- [docs/guides/getting-started.md](/Users/poornanand.verma/Desktop/context_builder/docs/guides/getting-started.md)
- [docs/guides/run-tests.md](/Users/poornanand.verma/Desktop/context_builder/docs/guides/run-tests.md)
- [docs/guides/use-the-cli.md](/Users/poornanand.verma/Desktop/context_builder/docs/guides/use-the-cli.md)
- [docs/guides/optional-ai-adapter.md](/Users/poornanand.verma/Desktop/context_builder/docs/guides/optional-ai-adapter.md)

## Run Tests

```bash
npm test
```

## CLI Quickstart

```bash
npm run cli -- profile init --name alice
npm run cli -- repo init --profile alice --repo-root .
npm run cli -- ai status --profile alice --repo-root .
npm run cli -- ai enable --profile alice --scope profile --adapter heuristic
npm run cli -- note add --profile alice --repo-root . --title "SDK plan" --content "Build graph + hybrid retrieval"
npm run cli -- scan repo --profile alice --repo-root .
npm run cli -- query run --profile alice --repo-root . --text "build SDK code" --json
npm run cli -- inspect stats --profile alice --repo-root .
npm run cli -- benchmark run --profile alice --repo-root . --cases ./cases.json
```

By default data is stored under `~/.context_builder`. You can override that with `--app-home` or the `CONTEXT_BUILDER_HOME` environment variable.

## Optional AI Adapter

AI is off by default.

- Developers who want simple graph-first retrieval can do nothing.
- Developers who want AI-assisted query expansion can enable it locally for their profile or for a single repo.
- The current built-in adapter is `heuristic`, which demonstrates the plug-and-play contract without making AI mandatory.

Profile-level enable:

```bash
npm run cli -- ai enable --profile alice --scope profile --adapter heuristic
```

Repo-level override:

```bash
npm run cli -- ai enable --profile alice --scope repo --repo-root . --adapter heuristic
```

Disable again:

```bash
npm run cli -- ai disable --profile alice --scope profile
```

Check the resolved AI state:

```bash
npm run cli -- ai status --profile alice --repo-root .
```

Programmatic usage is also supported. `openLocalContext(...)` reads the local AI config automatically, and `LocalContextSdk` can accept a custom adapter instance for developers who want to plug in a provider-specific implementation later.

## Example

```ts
import { openLocalContext, scanRepository } from "./src/index.ts";

const context = await openLocalContext({
  profileName: "alice",
  repoRoot: ".",
});

const noteId = await context.sdk.createNote({
  title: "SDK plan",
  content: "Build graph + hybrid retrieval first",
  tags: ["sdk", "retrieval"],
});

await context.sdk.pinArtifact(noteId);
await scanRepository({
  sdk: context.sdk,
  repoRoot: context.repo.repoRoot,
  scope: context.scope,
});

const result = await context.sdk.queryContext("build SDK code");
console.log(result.results);

await context.sdk.close();
```
