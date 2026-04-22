# Metrics and Validation

## Goal

We need proof that the system is working properly, not just that it stores data.

The best validation matrix should cover:
- isolation correctness
- retrieval quality
- performance
- usability
- stability

## Validation Matrix

## 1. Isolation Metrics

These are mandatory. If these fail, the architecture is not acceptable.

### Cross-developer leakage rate
- Definition: percentage of queries where developer A receives artifacts belonging only to developer B
- Target: `0%`

### Cross-repo leakage rate
- Definition: percentage of queries in repo A that return repo B artifacts without explicit cross-repo mode
- Target: `0%`

### Partition enforcement coverage
- Definition: percentage of storage writes and retrieval reads that include both `developer_id` and `repo_id`
- Target: `100%`

### Private note exposure incidents
- Definition: number of times private notes appear outside the owning developer scope
- Target: `0`

## 2. Retrieval Quality Metrics

### Precision@5
- Definition: among top 5 results, how many are actually useful for the query/task
- Target: `>= 0.8` for structured dev queries

### MRR (Mean Reciprocal Rank)
- Definition: measures how early the first truly useful result appears
- Target: high enough that the first useful result is usually in the top 3

### Task context hit rate
- Definition: percentage of sessions where the system returns the main working files/symbols for the current task
- Target: `>= 85%`

### Resume success rate
- Definition: after a break, whether the developer can resume using returned context without manual broad searching
- Target: `>= 80%`

## 3. Performance Metrics

### Query latency p50
- Target: `< 150 ms`

### Query latency p95
- Target: `< 500 ms`

### Index update latency
- Definition: time to reflect a new note/edit/event into retrievable state
- Target: `< 2 s`

### Cold start repo scan time
- Target depends on repo size, but should be bounded and measurable

## 4. Graph Quality Metrics

### Useful edge ratio
- Definition: proportion of graph edges that contribute to relevant retrieval outcomes

### Broken edge ratio
- Definition: stale or invalid edges after code changes
- Target: keep low with rescans and edge freshness tracking

### Graph coverage
- Definition: percent of important files/symbols connected into the graph

## 5. Product/Usage Metrics

### Daily retrieval success feedback
- thumbs up / helpfulness score

### Manual search reduction
- Definition: reduction in grep/find/open-file churn after adoption

### Time-to-context
- Definition: how long it takes to re-enter a task after opening the repo
- Target: meaningful reduction versus baseline

## Test Matrix

## A. Isolation Test Cases

1. Same repo, two developers
- Developer A writes notes
- Developer B runs identical query
- B must not see A's private notes

2. Same developer, two repos
- Query in repo A
- Results from repo B must not appear

3. Multi-profile machine
- switch local profiles
- ensure personal stores remain separate

## B. Retrieval Test Cases

1. Exact file query
- Example: `sdk client`

2. Exact task query
- Example: `build SDK code`

3. Structural query
- Example: `add graph + hybrid retrieval`

4. Resume query
- Example: `what was I working on last in this repo`

5. Note recall query
- Example: `why did I change retry handling`

## C. Performance Test Cases

1. Small repo
2. Medium repo
3. Large monorepo
4. High event volume
5. Large local note collection

## Recommended Acceptance Gates

V1 should not ship unless:
- isolation leakage is zero in validation
- p95 query latency is acceptable
- retrieval precision is good on the core dev query set
- explanation metadata is present for top results

## Recommendation on AI Evaluation

If embeddings are introduced later, compare:
- graph + lexical baseline
- graph + lexical + embedding rerank

Only keep AI if it improves:
- precision
- resume success
- vague query handling

without hurting:
- explainability
- latency
- privacy posture
