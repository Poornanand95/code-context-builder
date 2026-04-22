# Getting Started

This guide shows the fastest way to start using Context Builder locally.

## 1. Open the project root

Run all commands from:

```bash
/Users/poornanand.verma/Desktop/context_builder
```

## 2. Check Node and npm

```bash
node -v
npm -v
```

You should have:
- Node.js installed
- npm installed

## 3. Understand where local data goes

By default, personal context data is stored in:

```bash
~/.context_builder
```

You can override it for testing or isolated setups with:

```bash
--app-home /some/local/path
```

or:

```bash
CONTEXT_BUILDER_HOME=/some/local/path
```

## 4. Create a local developer profile

```bash
npm run cli -- profile init --name alice
```

This creates a local profile for one developer only.

## 5. Register a repo for that developer

From the repo you want to use:

```bash
npm run cli -- repo init --profile alice --repo-root .
```

This creates a local per-repo store for that developer.

## 6. Add your first context note

```bash
npm run cli -- note add --profile alice --repo-root . --title "SDK plan" --content "Build graph + hybrid retrieval"
```

## 7. Scan the repo

```bash
npm run cli -- scan repo --profile alice --repo-root .
```

This builds local file, symbol, and graph context.

## 8. Query the context

```bash
npm run cli -- query run --profile alice --repo-root . --text "build SDK code"
```

## 9. Check stats

```bash
npm run cli -- inspect stats --profile alice --repo-root .
```

## 10. Next guides

- To verify everything is working, read [Run Tests](/Users/poornanand.verma/Desktop/context_builder/docs/guides/run-tests.md)
- To learn the main commands, read [Use the CLI](/Users/poornanand.verma/Desktop/context_builder/docs/guides/use-the-cli.md)
- To enable optional AI for only some developers, read [Optional AI Adapter](/Users/poornanand.verma/Desktop/context_builder/docs/guides/optional-ai-adapter.md)
