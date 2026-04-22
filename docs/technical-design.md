# Technical Design

## Objective

Define the technical building blocks needed to implement a local-only developer context system cleanly and incrementally.

## System Modules

### 1. Profile Manager

Responsibilities:
- create and select local developer profiles
- generate stable `developer_id`
- keep profile config separate from repo data

Key requirement:
- the profile manager must never silently merge two local profiles

### 2. Repo Resolver

Responsibilities:
- detect repo root
- generate stable `repo_id`
- read repo metadata such as origin URL and branch context

Suggested repo fingerprint:
- normalized repo root path hash
- plus remote origin hash if present

### 3. Event Capture Layer

Responsibilities:
- capture file opens, edits, command executions, notes, bookmarks, and task labels
- normalize events into a standard schema
- write events to local storage

Design rule:
- every event write requires `developer_id` and `repo_id`

### 4. Artifact Registry

Responsibilities:
- register files, symbols, notes, tasks, sessions, commands
- assign stable local artifact ids
- deduplicate identical artifacts within a repo scope

### 5. Graph Builder

Responsibilities:
- create and update edges between artifacts
- track edge type, source, weight, and freshness
- support bounded graph expansion for retrieval

### 6. Search and Ranking Engine

Responsibilities:
- run FTS and exact-match searches
- combine lexical and graph candidates
- apply ranking rules
- return explanation metadata

### 7. Optional AI Adapter

Responsibilities:
- provide summarization or semantic reranking only when enabled
- remain outside the critical retrieval path

Important:
- all AI features must degrade gracefully to non-AI behavior

## Suggested Package Split

If this becomes an SDK or monorepo package set:

```text
packages/
  sdk/
  core/
  storage-sqlite/
  graph/
  retrieval/
  scanner/
  cli/
  ai-adapter/
```

## API Design Principles

### Explicit scope

Every public API should require scope explicitly or derive it safely from initialized context.

### Explainable output

Retrieval responses should include:
- matched artifact
- score
- reason codes
- graph paths or lexical evidence

### Pluggable internals

Keep interfaces stable so storage or ranking strategies can evolve without breaking clients.

## Example Internal Interfaces

```ts
interface ScopeContext {
  developerId: string;
  repoId: string;
}

interface ArtifactRef {
  artifactId: string;
  artifactType: string;
}

interface RetrievalReason {
  code: string;
  detail: string;
  weight: number;
}

interface RetrievalResult {
  artifact: ArtifactRef;
  score: number;
  reasons: RetrievalReason[];
}
```

## Operational Rules

1. No write without scope
2. No read without scope
3. No hidden cross-repo joins
4. Private notes default to private visibility
5. All ranking features must be inspectable in logs or debug mode

## Debuggability Requirements

To make the system trustworthy for developers:
- provide a query explain mode
- provide a graph inspect mode
- provide a storage inspect command
- provide a local benchmark command

## Recommended V1 Technology Choices

- Language: TypeScript if the SDK targets editor/tooling ecosystems heavily
- Local DB: SQLite + FTS5
- Graph storage: graph edges in SQLite
- Repo parsing: language-aware scanners where needed, fallback to filesystem plus syntax parsing
- Packaging: CLI + SDK first

## Why This Is "Good Enough" for V1

This design is strong because it:
- keeps privacy simple
- reduces infrastructure complexity
- makes retrieval explainable
- allows AI later without forcing it now
