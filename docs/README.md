# Context Builder Docs

This folder defines a local-only developer context system for development workflows.

Core principle:
- Context is personal to a developer and scoped to a repository.
- One developer must not automatically see or inherit another developer's private working context.
- The system should be useful even without AI embeddings.

Recommended reading order:
1. [Product Overview](./product-overview.md)
2. [Architecture](./architecture.md)
3. [Technical Design](./technical-design.md)
4. [Storage and DB Design](./storage-and-db.md)
5. [Retrieval Design](./retrieval-design.md)
6. [Metrics and Validation](./metrics-and-validation.md)
7. [Implementation Plan](./implementation-plan.md)

Step-by-step usage guides:
- [Guides Index](./guides/README.md)
- [Getting Started](./guides/getting-started.md)
- [Run Tests](./guides/run-tests.md)
- [Use the CLI](./guides/use-the-cli.md)
- [Optional AI Adapter](./guides/optional-ai-adapter.md)

Current recommendation:
- Start with graph + hybrid retrieval.
- Do not make embeddings mandatory in v1.
- Add AI features only behind a feature flag and only if the metrics prove they help.
