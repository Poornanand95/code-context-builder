# Implementation Plan

## Outcome

Build a v1 local developer context system that is:
- local-only
- per-developer
- per-repo
- graph-first
- usable without AI

## Delivery Plan

## Phase 0. Foundations

Deliverables:
- local profile model
- repo identity model
- storage bootstrap
- SDK interfaces
- basic repo scanner contract

Key decision:
- enforce `developer_id` + `repo_id` at every storage and retrieval boundary

## Phase 1. Storage and Capture

Deliverables:
- SQLite schema
- event capture pipeline
- note/task/bookmark storage
- file and symbol artifact storage

Example captured events:
- file opened
- file edited
- command executed
- note added
- task created
- artifact pinned

## Phase 2. Graph Builder

Deliverables:
- import graph
- symbol reference graph
- task-to-artifact links
- note-to-artifact links
- session-to-artifact links

Goal:
- enough graph structure to support non-AI retrieval

## Phase 3. Hybrid Retrieval

Deliverables:
- keyword/FTS lookup
- graph expansion
- ranker
- explanation metadata
- query logging for evaluation

Example query classes to support:
- `build SDK code`
- `add graph + hybrid retrieval`
- `what was I doing yesterday in this repo`

## Phase 4. Validation Harness

Deliverables:
- isolation test suite
- retrieval benchmark dataset
- latency benchmark runner
- regression dashboard or local report

This phase is critical because it proves the architecture is actually working.

## Phase 5. Optional AI Layer

Only after the baseline is validated.

Possible additions:
- session summarization
- semantic reranking
- fuzzy natural-language retrieval

Gate:
- AI stays optional unless benchmark data proves consistent value

## Suggested SDK Surface

```ts
type ContextScope = {
  developerId: string;
  repoId: string;
};

type QueryOptions = {
  limit?: number;
  includeGraphExpansion?: boolean;
  includeExplanation?: boolean;
};

interface ContextSDK {
  init(scope: ContextScope): Promise<void>;
  captureEvent(input: unknown): Promise<void>;
  createNote(input: unknown): Promise<string>;
  linkArtifacts(input: unknown): Promise<void>;
  queryContext(query: string, options?: QueryOptions): Promise<unknown>;
  getSessionContext(): Promise<unknown>;
  pinArtifact(artifactId: string): Promise<void>;
}
```

## Risks and Mitigations

### Risk: overengineering with AI too early
Mitigation:
- keep AI out of the critical path

### Risk: graph becomes noisy
Mitigation:
- edge types, edge confidence, freshness scoring

### Risk: repo identity collisions
Mitigation:
- combine repo root hash with origin hash when available

### Risk: privacy confusion
Mitigation:
- private by default
- explicit export only
- visible scope labels in APIs and UI

## Concrete Milestones

### Milestone 1
- docs approved
- schema drafted
- SDK contract drafted

### Milestone 2
- local DB working
- event capture working
- repo scan creates artifacts and edges

### Milestone 3
- hybrid retrieval returns useful results
- explanations included
- isolation tests pass

### Milestone 4
- benchmark report generated
- decision made on whether AI adds enough value

## Final Recommendation

The safest and most practical path is:
1. build the SDK
2. build local storage
3. build the graph
4. ship hybrid retrieval
5. measure quality
6. only then evaluate AI
