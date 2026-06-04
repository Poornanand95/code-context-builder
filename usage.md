# Use Context Builder For One Repo

## 1) Set shared context home (important)

Run once in current terminal:

```bash
export CONTEXT_BUILDER_HOME="$HOME/.context_builder"
```

Verify:

```bash
echo $CONTEXT_BUILDER_HOME
```

Make it permanent for zsh:

```bash
echo 'export CONTEXT_BUILDER_HOME="$HOME/.context_builder"' >> ~/.zshrc
source ~/.zshrc
```

## 2) Go to this project and run health checks

```bash
cd /Users/poornanand.verma/self-tech/code-context-builder
npm install
npm run typecheck
npm test
```

## 3) Initialize your profile (one time)

```bash
npm run cli -- profile init --name poornanand
```

## 4) Register your target repo (one time per repo)

```bash
npm run cli -- repo init --profile poornanand --repo-root /absolute/path/to/your-repo
```

## 5) Start continuous context refresh

Keep this running in a separate terminal:

```bash
cd /Users/poornanand.verma/self-tech/code-context-builder
npm run context:watch -- --profile poornanand --repo-root /absolute/path/to/your-repo --interval-sec 120
```

## 6) Bootstrap context at the start of every agent session

```bash
cd /Users/poornanand.verma/self-tech/code-context-builder
npm run context:bootstrap -- --profile poornanand --repo-root /absolute/path/to/your-repo --limit 5 --queries "active task current feature|files recently touched|next implementation steps"
```

Paste this output into your first prompt/system context in Codex/Cursor/Antigravity.

## 7) Optional commands

JSON output (good for wrappers/automation):

```bash
npm run context:bootstrap -- --profile poornanand --repo-root /absolute/path/to/your-repo --json
```

Bootstrap with refresh scan:

```bash
npm run context:bootstrap -- --profile poornanand --repo-root /absolute/path/to/your-repo --refresh
```

One-shot watch scan:

```bash
npm run context:watch -- --profile poornanand --repo-root /absolute/path/to/your-repo --once
```

## 8) Optional AI mode (heuristic)

```bash
npm run cli -- ai enable --profile poornanand --scope repo --repo-root /absolute/path/to/your-repo --adapter heuristic
```

## 9) Recommended daily routine

- Keep `context:watch` running while you work
- Add notes/tasks with `note add` and `task add` for important progress
- Run `context:bootstrap` at each new agent session

## 10) Using with multiple repos

This tool already isolates context by `profile + repo-root`, so you can safely use many repos without data leakage.

### Case A: One developer profile across many repos (recommended)

Use this when only you are using the machine and you want one identity (`poornanand`) across all repos.

Why this is good:
- simple to manage
- shared developer identity
- repo context still isolated automatically

Example setup for two repos:

```bash
cd /Users/poornanand.verma/self-tech/code-context-builder

npm run cli -- profile init --name poornanand

npm run cli -- repo init --profile poornanand --repo-root /Users/poornanand.verma/work/repo-a
npm run cli -- repo init --profile poornanand --repo-root /Users/poornanand.verma/work/repo-b
```

Start watchers in separate terminals:

```bash
npm run context:watch -- --profile poornanand --repo-root /Users/poornanand.verma/work/repo-a --interval-sec 120
npm run context:watch -- --profile poornanand --repo-root /Users/poornanand.verma/work/repo-b --interval-sec 120
```

Bootstrap per session for the repo you are currently working on:

```bash
npm run context:bootstrap -- --profile poornanand --repo-root /Users/poornanand.verma/work/repo-a
npm run context:bootstrap -- --profile poornanand --repo-root /Users/poornanand.verma/work/repo-b
```

### Case B: Different profiles for different work contexts

Use this when you want strict persona separation (for example: office vs personal work).

Why this is good:
- strongest separation
- different AI settings and habits per profile

Example:

```bash
cd /Users/poornanand.verma/self-tech/code-context-builder

npm run cli -- profile init --name office
npm run cli -- profile init --name personal

npm run cli -- repo init --profile office --repo-root /Users/poornanand.verma/work/company-backend
npm run cli -- repo init --profile personal --repo-root /Users/poornanand.verma/work/side-project
```

Bootstrap with explicit profile:

```bash
npm run context:bootstrap -- --profile office --repo-root /Users/poornanand.verma/work/company-backend
npm run context:bootstrap -- --profile personal --repo-root /Users/poornanand.verma/work/side-project
```

### Case C: Monorepo + service repos together

Use this when you have one big monorepo and a few supporting repos.

Recommended approach:
- keep one profile
- run watch on active repos only
- use repo-specific bootstrap before each session

Example:

```bash
npm run cli -- repo init --profile poornanand --repo-root /Users/poornanand.verma/work/platform-monorepo
npm run cli -- repo init --profile poornanand --repo-root /Users/poornanand.verma/work/platform-infra
npm run cli -- repo init --profile poornanand --repo-root /Users/poornanand.verma/work/platform-mobile
```

### Case D: Quick switching between repos in one day

When you switch repos, run bootstrap for the new repo before starting prompts.

Example switch flow:

```bash
# morning
npm run context:bootstrap -- --profile poornanand --repo-root /Users/poornanand.verma/work/repo-a

# afternoon
npm run context:bootstrap -- --profile poornanand --repo-root /Users/poornanand.verma/work/repo-b
```

### Practical tips for multi-repo usage

- Keep `CONTEXT_BUILDER_HOME` same for all repos and clients.
- Always pass absolute `--repo-root` paths.
- Keep one watcher per active repo (not every repo all the time).
- For automation, use `--json` bootstrap and inject top results only.
- If context feels stale, run `context:bootstrap --refresh` once.

## 11) Understanding `context:bootstrap --queries` (for new users)

Command example:

```bash
npm run context:bootstrap -- --profile poornanand --repo-root /absolute/path/to/your-repo --limit 5 --queries "active task current feature|files recently touched|next implementation steps"
```

### What this command does

- It loads your saved context for one repo.
- It runs each query from `--queries` separately.
- It returns top matching context items for each query.
- You paste this output into the first prompt of Codex/Cursor/Antigravity.

### How `--queries` format works

- Write one string.
- Separate multiple queries using `|`.
- Keep each query short and intent-driven (usually 3-8 words).

Example:

```bash
--queries "active task current feature|files recently touched|next implementation steps"
```

This means it will run 3 searches:
1. `active task current feature`
2. `files recently touched`
3. `next implementation steps`

### What type of queries you can add

Use queries from these categories:

- Current work: `active task`, `current feature`, `today progress`
- Entry points: `api entrypoint`, `main flow`, `service orchestration`
- Files/modules: `files recently touched`, `payment module`, `auth middleware`
- Debug: `current bug`, `error handling`, `timeout retry logic`
- Next actions: `next implementation steps`, `pending follow up`, `test plan`

### Recommended presets for frequent platform switches

When switching often between coding tools, keep one stable preset.

#### Preset A: fast resume (recommended default)

```bash
--queries "active task current feature|files recently touched|main entrypoint and flow|known blockers or bugs|next implementation steps"
```

#### Preset B: debugging session

```bash
--queries "current bug and failing path|error handling around current module|recent code touched for bugfix|next debugging steps"
```

#### Preset C: feature delivery session

```bash
--queries "feature goal and scope|related services and files|dependencies and downstream impact|next implementation steps"
```

#### Preset D: PR/review session

```bash
--queries "what changed for current PR|files recently touched|risk areas and edge cases|tests to run next"
```

### Tips for better results

- Prefer specific domain words used in your codebase and notes.
- Keep `--limit` between `3` and `7` for startup context.
- If output is noisy, reduce number of queries first.
- If output is stale, run with `--refresh`.

## 12) How to inspect real data in SQLite

This project stores per-repo context in a local SQLite database (`context.db`).

### Step 1: Get your real DB path

Run:

```bash
cd /Users/poornanand.verma/self-tech/code-context-builder
npm run cli -- repo init --profile poornanand --repo-root /absolute/path/to/your-repo
```

In the JSON output, note the `dbPath` value.

### Step 2: Open the DB with sqlite3

```bash
sqlite3 /path/from/dbPath/context.db
```

Or use the built-in inspector command (recommended):

```bash
cd /Users/poornanand.verma/self-tech/code-context-builder
npm run db:inspect -- --profile poornanand --repo-root /absolute/path/to/your-repo --limit 20
```

JSON mode:

```bash
npm run db:inspect -- --profile poornanand --repo-root /absolute/path/to/your-repo --json
```

If `sqlite3` is not installed:

```bash
brew install sqlite
```

### Step 3: Useful sqlite commands (inside sqlite prompt)

```sql
.tables
.schema artifacts
.schema edges
.headers on
.mode column
```

### Step 4: See actual stored data

Recent artifacts:

```sql
SELECT artifact_id, artifact_type, title, pinned, updated_at
FROM artifacts
ORDER BY updated_at DESC
LIMIT 20;
```

Recent edges:

```sql
SELECT edge_type, source, from_artifact_id, to_artifact_id, weight, created_at
FROM edges
ORDER BY created_at DESC
LIMIT 20;
```

Recent events:

```sql
SELECT event_type, artifact_id, occurred_at, payload_json
FROM events
ORDER BY occurred_at DESC
LIMIT 20;
```

Recent retrieval logs:

```sql
SELECT query_text, latency_ms, created_at
FROM retrieval_logs
ORDER BY created_at DESC
LIMIT 20;
```

### Step 5: Inspect counts by type

```sql
SELECT artifact_type, COUNT(*) AS count
FROM artifacts
GROUP BY artifact_type
ORDER BY count DESC;
```

Edge type counts:

```sql
SELECT edge_type, COUNT(*) AS count
FROM edges
GROUP BY edge_type
ORDER BY count DESC;
```

### Step 6: Search text with FTS table

```sql
SELECT artifact_id, title
FROM artifacts_fts
WHERE artifacts_fts MATCH 'retry OR timeout'
LIMIT 20;
```

### Step 7: Exit sqlite

```sql
.quit
```

## 13) Token cost savings analytics (repo-wise + charts)

Use this to estimate token savings over a time window (for example last 30 days) and visualize savings in terminal charts.

Run report:

```bash
cd /Users/poornanand.verma/self-tech/code-context-builder
npm run cost:report -- --profile poornanand --window-days 30
```

Example with custom assumptions:

```bash
npm run cost:report -- --profile poornanand --window-days 30 --baseline-tokens 6000 --bootstrap-base-tokens 120 --bootstrap-per-result-tokens 35 --title-chars-per-token 4
```

Analyze only one repo:

```bash
npm run cost:report -- --profile poornanand --repo-root /absolute/path/to/your-repo --window-days 30
```

JSON output for dashboards/automation:

```bash
npm run cost:report -- --profile poornanand --window-days 30 --json
```

Important estimation flags:
- `--baseline-tokens`: estimated tokens/session without context-builder (default `6000`)
- `--bootstrap-base-tokens`: base startup tokens with context-builder (default `120`)
- `--bootstrap-per-result-tokens`: per retrieved result startup tokens (default `35`)
- `--title-chars-per-token`: conversion factor for title-length to token estimate (default `4`)
- `--price-per-1m-tokens`: optional cost model to estimate money saved (default `0.000001`)
- `--top`: max repos shown in chart (default `10`)
- `--chart-width`: terminal chart width (default `36`)

Output includes:
- total estimated manual vs bootstrap tokens
- total estimated tokens saved and savings %
- repo-wise savings bar chart
- daily savings trend chart for the selected window

## 14) Quick script commands (copy/paste reference)

Use these as the fastest day-to-day command references.

### Setup and health

```bash
cd /Users/poornanand.verma/self-tech/code-context-builder
npm install
npm run typecheck
npm test
```

### Core context scripts

Start continuous sync (keep running in separate terminal):

```bash
npm run context:watch -- --profile poornanand --repo-root /absolute/path/to/your-repo --interval-sec 120
```

One-shot sync:

```bash
npm run context:watch -- --profile poornanand --repo-root /absolute/path/to/your-repo --once
```

Bootstrap context for agent startup:

```bash
npm run context:bootstrap -- --profile poornanand --repo-root /absolute/path/to/your-repo --limit 5 --queries "active task current feature|files recently touched|next implementation steps"
```

Bootstrap JSON for wrappers:

```bash
npm run context:bootstrap -- --profile poornanand --repo-root /absolute/path/to/your-repo --json
```

Bootstrap with forced refresh:

```bash
npm run context:bootstrap -- --profile poornanand --repo-root /absolute/path/to/your-repo --refresh
```

### DB inspection scripts

Human-readable DB snapshot:

```bash
npm run db:inspect -- --profile poornanand --repo-root /absolute/path/to/your-repo --limit 20
```

DB snapshot in JSON:

```bash
npm run db:inspect -- --profile poornanand --repo-root /absolute/path/to/your-repo --json
```

### Token savings analytics scripts

30-day report:

```bash
npm run cost:report -- --profile poornanand --window-days 30
```

Repo-specific report:

```bash
npm run cost:report -- --profile poornanand --repo-root /absolute/path/to/your-repo --window-days 30
```

Report in JSON:

```bash
npm run cost:report -- --profile poornanand --window-days 30 --json
```

Report with custom assumptions:

```bash
npm run cost:report -- --profile poornanand --window-days 30 --baseline-tokens 6000 --bootstrap-base-tokens 120 --bootstrap-per-result-tokens 35 --title-chars-per-token 4
```

### Profile/repo management scripts

Create profile:

```bash
npm run cli -- profile init --name poornanand
```

Register repo:

```bash
npm run cli -- repo init --profile poornanand --repo-root /absolute/path/to/your-repo
```

Optional AI enable:

```bash
npm run cli -- ai enable --profile poornanand --scope repo --repo-root /absolute/path/to/your-repo --adapter heuristic
```
