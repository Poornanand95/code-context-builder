import type {
  AiAdapter,
  AiAdapterConfig,
  AiAdapterStatus,
  AiQueryAugmentation,
} from "./types.ts";
import { tokenize } from "./utils.ts";

const HEURISTIC_EXPANSIONS: Record<string, string[]> = {
  sdk: ["api", "client", "library"],
  graph: ["dependency", "edge", "relationship"],
  retrieval: ["search", "lookup", "context"],
  build: ["implement", "create", "generate"],
  auth: ["authentication", "login", "token"],
  retry: ["backoff", "resilience", "recovery"],
  repo: ["repository", "codebase", "project"],
};

export class HeuristicAiAdapter implements AiAdapter {
  readonly name = "heuristic";

  async prepareQuery(input: { query: string }): Promise<AiQueryAugmentation | null> {
    const additions = new Set<string>();

    for (const token of tokenize(input.query)) {
      for (const expansion of HEURISTIC_EXPANSIONS[token] ?? []) {
        additions.add(expansion);
      }
    }

    const additionalTerms = [...additions];
    if (additionalTerms.length === 0) {
      return null;
    }

    return {
      additionalTerms,
      alternativeQueries: additionalTerms.map((term) => `${input.query} ${term}`),
      reason: "Expanded the query through the optional heuristic AI adapter.",
    };
  }
}

export function createBuiltInAiAdapter(config?: AiAdapterConfig): AiAdapter | null {
  if (!config?.enabled) {
    return null;
  }

  switch (config.adapter) {
    case undefined:
    case "heuristic":
      return new HeuristicAiAdapter();
    default:
      return null;
  }
}

export function getAiStatus(input: {
  config?: AiAdapterConfig;
  source: AiAdapterStatus["source"];
  adapter: AiAdapter | null;
}): AiAdapterStatus {
  if (!input.config?.enabled) {
    return {
      enabled: false,
      active: false,
      source: input.source,
      reason: "AI adapter is not enabled for this scope.",
    };
  }

  if (!input.adapter) {
    return {
      enabled: true,
      active: false,
      adapter: input.config.adapter,
      model: input.config.model,
      source: input.source,
      reason: "AI was enabled, but no matching adapter was available locally.",
    };
  }

  return {
    enabled: true,
    active: true,
    adapter: input.adapter.name,
    model: input.config.model,
    source: input.source,
  };
}
