# Architecture

## Executive Decision

Use a local, per-developer, per-repository architecture with graph-first retrieval and optional hybrid ranking.

Do not require AI embeddings in v1.

## High-Level Architecture

```text
+-------------------------+
| Developer IDE / CLI     |
+-----------+-------------+
            |
            v
+-------------------------+
| Context Builder SDK     |
| - capture events        |
| - query context         |
| - manage notes/tasks    |
+-----------+-------------+
            |
            v
+-------------------------+
| Local Context Engine    |
| - graph builder         |
| - lexical index         |
| - metadata ranker       |
| - optional AI adapters  |
+-----+-----------+-------+
      |           |
      v           v
+-----------+   +----------------+
| Graph DB  |   | Local Metadata  |
| or graph  |   | + search index  |
| tables    |   | + event store   |
+-----------+   +----------------+
```

## Isolation Model

Context must be partitioned by:
- `developer_id`
- `repo_id`

Every stored entity and every query must include both dimensions.

### Effective isolation rule

No context lookup is valid unless both are present:
- current developer identity
- current repository identity

This is the main guardrail that prevents cross-developer and cross-repo leakage.

## Core Components

### 1. Context Builder SDK

Responsibilities:
- identify the active repo
- identify the current local developer profile
- capture events such as opened files, edits, commands, notes, bookmarks, and task tags
- expose APIs for query and context snapshots

Likely interfaces:
- CLI hooks
- editor/IDE plugin hooks
- language-server or repo scanner integration

### 2. Repo Scanner

Builds a structural understanding of the repo:
- files
- modules
- imports
- symbols
- references
- test-to-source relations
- config/runtime edges

### 3. Context Graph

Represents connections between:
- file -> symbol
- symbol -> symbol
- task -> file
- note -> file
- command -> file
- issue -> module
- recent session -> touched artifacts

### 4. Hybrid Retrieval Layer

Combines:
- lexical search
- graph neighborhood expansion
- recency weighting
- activity weighting
- explicit pinning/bookmarking

### 5. Optional AI Layer

Only used if enabled:
- summarization of sessions
- semantic matching for vague queries
- clustering of notes

This layer must not be required for correctness.
It should be enabled locally per developer or per repo, not forced on the whole team.

## Recommended V1 Data Flow

1. Detect active repo and developer profile
2. Scan repo and build structural graph
3. Capture developer-local context events
4. Store graph edges and local events in local storage
5. Run hybrid retrieval on demand
6. Return results with explanation metadata

## Trust and Safety Model

To keep the system dependable:
- local data remains local by default
- retrieval results show why they matched
- personal notes are tagged as private
- imports/exports are explicit user actions only

## Architectural Decision Summary

Strong recommendation:
- v1 = graph + lexical + metadata ranking
- v1.1 = optional embeddings behind feature flag
- v2 = compare retrieval quality using measurable metrics before expanding AI usage
