# Retrieval Design

## Main Question

Do we strongly need AI?

Short answer:
- No, not for v1.

For your use case, a graph-first system with hybrid retrieval is a strong default and likely the correct starting point.

## Recommended Retrieval Stack

### V1

Use:
- lexical search
- graph traversal
- metadata ranking
- recency and frequency signals
- explicit user pins and bookmarks

### Optional V1.1

Add:
- AI summarization for sessions
- embeddings only for ambiguous natural-language queries
- opt-in adapters that a developer can enable locally without changing the default path for others

## Why Graph + Hybrid Retrieval Fits Better First

Development context has strong structure:
- imports
- call relationships
- file paths
- test mappings
- commits
- task associations
- note links

These relationships are often more reliable than semantic similarity alone.

For example, when a developer asks:
- "build SDK code"
- "add graph + hybrid retrieval"

the best context often comes from:
- active task labels
- touched files
- related symbols
- dependency neighbors
- recent session history

This can be served without embeddings.

## Retrieval Pipeline

1. Normalize query
- parse tokens
- extract keywords
- detect artifact hints such as file, module, task, command

2. Candidate generation
- FTS/keyword matches
- exact symbol and file name matches
- active task/tag matches
- recent artifacts

3. Graph expansion
- walk 1 to 3 hops from high-confidence artifacts
- include imports, references, notes, task links, and recent edit neighbors

4. Ranking
- exact name match boost
- task match boost
- recency boost
- developer pin/bookmark boost
- path proximity boost
- edge confidence weighting

5. Explanation output
- show why each result ranked
- example: "matched task tag + connected to 2 recently edited files"

## Example Ranking Signals

Positive signals:
- exact file name match
- exact symbol match
- note title match
- active task link
- recent edits
- high-confidence graph edge
- explicit bookmark

Negative signals:
- stale artifact with no recent use
- low-confidence inferred edge
- archived task context
- cross-language weak association

## When AI Helps

AI is useful if users often ask vague conceptual questions such as:
- "where does auth state eventually settle?"
- "what part of the system handles flaky retries?"

Even then, AI should be additive:
- semantic reranking after graph/lexical candidates
- not the only retrieval mechanism

## Decision

Strong recommendation:
- build graph + hybrid retrieval first
- design interfaces so embeddings can be plugged in later
- do not block SDK development on AI infrastructure

## SDK Impact

If the current task is "build SDK code", the SDK should expose retrieval abstractions like:
- `captureEvent(...)`
- `linkArtifacts(...)`
- `queryContext(...)`
- `getSessionContext(...)`
- `pinArtifact(...)`

The SDK should not assume embeddings exist.
