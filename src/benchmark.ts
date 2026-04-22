import type { BenchmarkCase, BenchmarkCaseResult, BenchmarkReport } from "./types.ts";
import { LocalContextSdk } from "./sdk.ts";

function matchesExpectation(
  result: Awaited<ReturnType<LocalContextSdk["queryContext"]>>,
  index: number,
  benchmarkCase: BenchmarkCase,
): boolean {
  const entry = result.results[index];
  if (!entry) {
    return false;
  }

  if (benchmarkCase.expectedArtifactIds?.includes(entry.artifact.artifactId)) {
    return true;
  }

  if (benchmarkCase.expectedTitles?.includes(entry.artifact.title)) {
    return true;
  }

  return false;
}

export async function runBenchmark(input: {
  sdk: LocalContextSdk;
  cases: BenchmarkCase[];
  limit?: number;
}): Promise<BenchmarkReport> {
  const limit = input.limit ?? 5;
  const results: BenchmarkCaseResult[] = [];
  let precisionAccumulator = 0;
  let reciprocalRankAccumulator = 0;
  let hits = 0;

  for (const benchmarkCase of input.cases) {
    const result = await input.sdk.queryContext(benchmarkCase.query, {
      limit,
      includeGraphExpansion: true,
      includeExplanation: false,
      logQuery: false,
    });

    let reciprocalRank = 0;
    let matchedTitle: string | undefined;

    for (let index = 0; index < result.results.length; index += 1) {
      if (matchesExpectation(result, index, benchmarkCase)) {
        reciprocalRank = 1 / (index + 1);
        matchedTitle = result.results[index]?.artifact.title;
        break;
      }
    }

    if (reciprocalRank > 0) {
      hits += 1;
      reciprocalRankAccumulator += reciprocalRank;
    }

    const relevantCount = result.results.filter((entry) => {
      return (
        benchmarkCase.expectedArtifactIds?.includes(entry.artifact.artifactId) ||
        benchmarkCase.expectedTitles?.includes(entry.artifact.title)
      );
    }).length;

    precisionAccumulator += relevantCount / limit;

    results.push({
      query: benchmarkCase.query,
      reciprocalRank: Number(reciprocalRank.toFixed(4)),
      hit: reciprocalRank > 0,
      matchedTitle,
      topTitles: result.results.map((entry) => entry.artifact.title),
    });
  }

  const caseCount = input.cases.length;

  return {
    caseCount,
    precisionAtK: caseCount === 0 ? 0 : Number((precisionAccumulator / caseCount).toFixed(4)),
    meanReciprocalRank: caseCount === 0 ? 0 : Number((reciprocalRankAccumulator / caseCount).toFixed(4)),
    hitRate: caseCount === 0 ? 0 : Number((hits / caseCount).toFixed(4)),
    results,
  };
}
