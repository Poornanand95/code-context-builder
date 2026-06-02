# Use the CLI

This guide walks through the main CLI commands step by step.

## 1. Create a profile

```bash
npm run cli -- profile init --name alice
```

Use a different profile name for each developer.

## 2. Register a repo

```bash
npm run cli -- repo init --profile alice --repo-root .
```

## 3. Add a note

```bash
npm run cli -- note add --profile alice --repo-root . --title "SDK plan" --content "Build graph + hybrid retrieval first"
```

## 4. Add a task

```bash
npm run cli -- task add --profile alice --repo-root . --title "Build SDK code" --content "Implement local context SDK"
```

## 5. Scan the repo

```bash
npm run cli -- scan repo --profile alice --repo-root .
```

This creates local file and symbol artifacts and graph edges.

## 6. Query the system

Plain output:

```bash
npm run cli -- query run --profile alice --repo-root . --text "build SDK code"
```

JSON output:

```bash
npm run cli -- query run --profile alice --repo-root . --text "build SDK code" --json
```

## 7. Pin an artifact

Use the returned artifact id:

```bash
npm run cli -- pin add --profile alice --repo-root . --artifact <artifact-id>
```

## 8. Inspect current stats

```bash
npm run cli -- inspect stats --profile alice --repo-root .
```

## 9. Show session context

```bash
npm run cli -- session show --profile alice --repo-root .
```

## 10. Export local scoped data

```bash
npm run cli -- export scope --profile alice --repo-root . --output ./context-export.json
```

## 11. Run a benchmark

Use the example file in this repo:

```bash
./cases.json
```

Or create a custom file like this:

```json
[
  {
    "query": "build sdk code",
    "expectedTitles": ["Build SDK code"]
  },
  {
    "query": "graph retrieval",
    "expectedTitles": ["SDK plan"]
  }
]
```

Then run:

```bash
npm run cli -- benchmark run --profile alice --repo-root . --cases ./cases.json
```

## 12. Common pattern

Typical daily usage:
1. `profile init`
2. `repo init`
3. `note add` or `task add`
4. `scan repo`
5. `query run`
6. `inspect stats`
