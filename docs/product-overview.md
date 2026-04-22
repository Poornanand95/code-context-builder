# Product Overview

## Goal

Build a local-only context management system for software development where context is:
- personal to a developer
- isolated per repository
- fast to query during coding
- explainable and inspectable
- useful without requiring AI

## Problem Statement

Developers build up working context over time:
- what files matter
- what modules depend on each other
- what decisions were made
- what areas are risky
- what work is active right now

That context is often lost between sessions. Existing shared systems also create noise because:
- context for repo A leaks into repo B
- one developer's temporary notes can confuse another developer
- global memory stores become hard to trust

## Product Principles

1. Local-only first
- All context is stored on the developer's machine by default.
- No hidden sync.
- No shared cloud memory in the base architecture.

2. Per-developer isolation
- Each developer has an independent context store.
- Personal notes, retrieval history, and ranking signals are not visible to other developers unless explicitly exported.

3. Per-repo isolation
- Context for one repository must never contaminate another repository's retrieval results.
- Repo identity must be a first-class partition key in storage and retrieval.

4. Explainable retrieval
- Users should be able to understand why a file, symbol, or note was returned.
- Graph edges and lexical matches are easier to explain than opaque vector similarity.

5. AI optional, not required
- The system should work well using code graph + keyword search + metadata ranking.
- AI can be layered in later for summarization or semantic recall if metrics show a clear benefit.

## Non-Goals for V1

- Team-shared memory platform
- Enterprise knowledge sync
- Heavy autonomous agent behavior
- Mandatory embedding/vector infrastructure

## Primary Use Cases

1. Resume work quickly in a repo after a gap
2. Retrieve the files, symbols, and notes related to a task
3. Track why a developer touched a part of the codebase
4. Maintain private working notes without leaking them to other developers
5. Answer: "What should I open first for this task?"

## Success Criteria

The system is successful if a developer can:
- start a session and recover relevant context in under 10 seconds
- find the right files/symbols for a task with high precision
- maintain personal context without polluting teammates' workflows
- inspect stored context and understand why it was retrieved
