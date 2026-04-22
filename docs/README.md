# Context Builder Docs

This folder defines a local-only developer context system for development workflows.

Core principle:
- Context is personal to a developer and scoped to a repository.
- One developer must not automatically see or inherit another developer's private working context.
- The system should be useful even without AI embeddings.

Recommended reading order:
1. [Product Overview](/Users/poornanand.verma/Desktop/context_builder/docs/product-overview.md)
2. [Architecture](/Users/poornanand.verma/Desktop/context_builder/docs/architecture.md)
3. [Technical Design](/Users/poornanand.verma/Desktop/context_builder/docs/technical-design.md)
4. [Storage and DB Design](/Users/poornanand.verma/Desktop/context_builder/docs/storage-and-db.md)
5. [Retrieval Design](/Users/poornanand.verma/Desktop/context_builder/docs/retrieval-design.md)
6. [Metrics and Validation](/Users/poornanand.verma/Desktop/context_builder/docs/metrics-and-validation.md)
7. [Implementation Plan](/Users/poornanand.verma/Desktop/context_builder/docs/implementation-plan.md)

Step-by-step usage guides:
- [Guides Index](/Users/poornanand.verma/Desktop/context_builder/docs/guides/README.md)
- [Getting Started](/Users/poornanand.verma/Desktop/context_builder/docs/guides/getting-started.md)
- [Run Tests](/Users/poornanand.verma/Desktop/context_builder/docs/guides/run-tests.md)
- [Use the CLI](/Users/poornanand.verma/Desktop/context_builder/docs/guides/use-the-cli.md)
- [Optional AI Adapter](/Users/poornanand.verma/Desktop/context_builder/docs/guides/optional-ai-adapter.md)

Current recommendation:
- Start with graph + hybrid retrieval.
- Do not make embeddings mandatory in v1.
- Add AI features only behind a feature flag and only if the metrics prove they help.
