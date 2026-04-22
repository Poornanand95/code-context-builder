# Optional AI Adapter

This guide shows how to use the AI adapter as an opt-in feature.

Important:
- AI is off by default.
- Developers who do not want AI do not need to do anything.
- One developer can enable AI locally without affecting another developer.

## 1. Check current AI status

For resolved status in a repo:

```bash
npm run cli -- ai status --profile alice --repo-root .
```

For profile-only status:

```bash
npm run cli -- ai status --profile alice
```

## 2. Enable AI for one developer profile

```bash
npm run cli -- ai enable --profile alice --scope profile --adapter heuristic
```

This means:
- profile `alice` gets optional AI behavior
- other developers stay unchanged

## 3. Enable AI only for one repo

```bash
npm run cli -- ai enable --profile alice --scope repo --repo-root . --adapter heuristic
```

This means:
- AI is enabled only for `alice` in the current repo
- other repos for `alice` can remain simple

## 4. Disable AI again

Profile scope:

```bash
npm run cli -- ai disable --profile alice --scope profile
```

Repo scope:

```bash
npm run cli -- ai disable --profile alice --scope repo --repo-root .
```

## 5. How the optional adapter behaves

Current built-in adapter:
- `heuristic`

What it does:
- expands some queries with related terms
- boosts results found through the optional AI path

What it does not do:
- force AI for all developers
- replace graph-first retrieval
- change the default mode

## 6. Recommended usage

Use simple mode if:
- you want predictable graph-first retrieval only
- you do not want any AI augmentation

Use the optional AI adapter if:
- you want looser query expansion
- you want help for vague or shorthand queries

## 7. Safe team setup

Good team pattern:
- default everyone to simple mode
- let individual developers opt in locally
- use repo-level enablement only when a specific developer wants it for one repo
