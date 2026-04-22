import type {
  Artifact,
  ContextEvent,
  Edge,
  QueryOptions,
  RetrievalReason,
  RetrievalResult,
} from "./types.ts";
import { normalizeText, tokenize } from "./utils.ts";

type RankInput = {
  query: string;
  artifacts: Artifact[];
  edges: Edge[];
  events: ContextEvent[];
  preferredArtifactIds?: string[];
  options?: QueryOptions;
};

function buildAdjacency(edges: Edge[]): Map<string, Edge[]> {
  const adjacency = new Map<string, Edge[]>();

  for (const edge of edges) {
    const fromEdges = adjacency.get(edge.fromArtifactId) ?? [];
    fromEdges.push(edge);
    adjacency.set(edge.fromArtifactId, fromEdges);

    const toEdges = adjacency.get(edge.toArtifactId) ?? [];
    toEdges.push(edge);
    adjacency.set(edge.toArtifactId, toEdges);
  }

  return adjacency;
}

function latestEventByArtifact(events: ContextEvent[]): Map<string, ContextEvent> {
  const latest = new Map<string, ContextEvent>();

  for (const event of events) {
    if (!event.artifactId) {
      continue;
    }

    const current = latest.get(event.artifactId);
    if (!current || current.occurredAt < event.occurredAt) {
      latest.set(event.artifactId, event);
    }
  }

  return latest;
}

export function rankArtifacts(input: RankInput): RetrievalResult[] {
  const queryTokens = tokenize(input.query);
  const normalizedQuery = normalizeText(input.query);
  const wantsPinnedContext = queryTokens.some((token) => ["pinned", "pin"].includes(token));
  const wantsRecentContext = queryTokens.some((token) => ["recent", "active", "session"].includes(token));
  const adjacency = buildAdjacency(input.edges);
  const latestEvents = latestEventByArtifact(input.events);
  const preferredIds = new Set(input.preferredArtifactIds ?? []);
  const results: RetrievalResult[] = [];

  const seedMatches = new Set<string>();

  for (const artifact of input.artifacts) {
    const searchable = normalizeText(
      [artifact.title, artifact.content ?? "", artifact.tags.join(" "), artifact.externalKey ?? ""].join(" "),
    );
    const reasons: RetrievalReason[] = [];
    let score = 0;
    let hasQuerySignal = false;

    if (preferredIds.has(artifact.artifactId)) {
      score += 5;
      reasons.push({
        code: "fts_candidate",
        detail: "Artifact was returned by the store search layer.",
        weight: 5,
      });
      seedMatches.add(artifact.artifactId);
      hasQuerySignal = true;
    }

    if (artifact.title.toLowerCase() === normalizedQuery) {
      score += 12;
      reasons.push({
        code: "exact_title_match",
        detail: "Artifact title exactly matches the query.",
        weight: 12,
      });
      hasQuerySignal = true;
    }

    const titleTokens = tokenize(artifact.title);
    const exactTokenMatches = queryTokens.filter((token) => titleTokens.includes(token)).length;
    if (exactTokenMatches > 0) {
      const weight = exactTokenMatches * 3;
      score += weight;
      reasons.push({
        code: "title_token_match",
        detail: `Matched ${exactTokenMatches} query token(s) in the title.`,
        weight,
      });
      seedMatches.add(artifact.artifactId);
      hasQuerySignal = true;
    }

    const lexicalMatches = queryTokens.filter((token) => searchable.includes(token)).length;
    if (lexicalMatches > 0) {
      const weight = lexicalMatches * 2;
      score += weight;
      reasons.push({
        code: "lexical_match",
        detail: `Matched ${lexicalMatches} query token(s) in artifact content or tags.`,
        weight,
      });
      seedMatches.add(artifact.artifactId);
      hasQuerySignal = true;
    }

    if (artifact.pinned && (hasQuerySignal || wantsPinnedContext)) {
      score += 4;
      reasons.push({
        code: "pinned",
        detail: "Artifact is pinned by the developer.",
        weight: 4,
      });
      hasQuerySignal = true;
    }

    const latestEvent = latestEvents.get(artifact.artifactId);
    if (latestEvent && (hasQuerySignal || wantsRecentContext)) {
      score += 1;
      reasons.push({
        code: "recent_activity",
        detail: `Recent activity recorded via ${latestEvent.eventType}.`,
        weight: 1,
      });
      hasQuerySignal = true;
    }

    if (score > 0 && hasQuerySignal) {
      results.push({ artifact, score, reasons });
    }
  }

  if (input.options?.includeGraphExpansion !== false) {
    const artifactById = new Map(input.artifacts.map((artifact) => [artifact.artifactId, artifact]));

    for (const seedId of seedMatches) {
      const connectedEdges = adjacency.get(seedId) ?? [];
      for (const edge of connectedEdges) {
        const neighborId = edge.fromArtifactId === seedId ? edge.toArtifactId : edge.fromArtifactId;
        const neighbor = artifactById.get(neighborId);
        if (!neighbor) {
          continue;
        }

        const result = results.find((candidate) => candidate.artifact.artifactId === neighborId);
        const weight = Math.max(1, Math.round(edge.weight * 2));
        const reason: RetrievalReason = {
          code: "graph_expansion",
          detail: `Connected to a directly matched artifact via ${edge.edgeType}.`,
          weight,
        };

        if (result) {
          result.score += weight;
          result.reasons.push(reason);
        } else {
          results.push({
            artifact: neighbor,
            score: weight,
            reasons: [reason],
          });
        }
      }
    }
  }

  return results
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }
      return right.artifact.updatedAt.localeCompare(left.artifact.updatedAt);
    })
    .slice(0, input.options?.limit ?? 10);
}
