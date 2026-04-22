import { performance } from "node:perf_hooks";

import { assertScope } from "./scope.ts";
import type { ContextStore } from "./storage.ts";
import type {
  AiAdapter,
  AiAdapterStatus,
  AiQueryAugmentation,
  Artifact,
  CaptureEventInput,
  CreateArtifactInput,
  DiagnosticsSummary,
  ExportBundle,
  LinkArtifactsInput,
  QueryContextResult,
  QueryOptions,
  RetrievalLog,
  RetrievalReason,
  ScopeContext,
  ScopeInitInput,
} from "./types.ts";
import { createId, nowIso, percentile, tokenize } from "./utils.ts";
import { rankArtifacts } from "./ranker.ts";

export type LocalContextSdkOptions = {
  aiAdapter?: AiAdapter | null;
  aiStatus?: AiAdapterStatus;
};

export class LocalContextSdk {
  private scope: ScopeContext | null = null;
  private readonly store: ContextStore;
  private readonly aiAdapter: AiAdapter | null;
  private readonly aiStatus: AiAdapterStatus;

  constructor(store: ContextStore, options?: LocalContextSdkOptions) {
    this.store = store;
    this.aiAdapter = options?.aiAdapter ?? null;
    this.aiStatus = options?.aiStatus ?? {
      enabled: false,
      active: false,
      source: "default",
      reason: "AI adapter is not enabled for this scope.",
    };
  }

  async init(scope: ScopeInitInput): Promise<void> {
    this.scope = assertScope(scope);
    await this.store.initializeScope(scope);
  }

  async createArtifact(input: CreateArtifactInput): Promise<string> {
    const scope = assertScope(this.scope);
    const timestamp = nowIso();
    const artifactId = createId("artifact");
    const artifact: Artifact = {
      artifactId,
      developerId: scope.developerId,
      repoId: scope.repoId,
      artifactType: input.artifactType,
      externalKey: input.externalKey,
      title: input.title,
      content: input.content,
      tags: input.tags ?? [],
      pinned: false,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    await this.store.upsertArtifact(artifact);
    return artifactId;
  }

  async upsertArtifact(input: CreateArtifactInput): Promise<string> {
    const scope = assertScope(this.scope);
    const existing =
      input.externalKey
        ? await this.store.findArtifactByExternalKey(scope, input.artifactType, input.externalKey)
        : null;

    if (!existing) {
      return this.createArtifact(input);
    }

    await this.store.upsertArtifact({
      ...existing,
      title: input.title,
      externalKey: input.externalKey,
      content: input.content,
      tags: input.tags ?? existing.tags,
      updatedAt: nowIso(),
    });

    return existing.artifactId;
  }

  async createNote(input: Omit<CreateArtifactInput, "artifactType">): Promise<string> {
    const noteId = await this.createArtifact({
      ...input,
      artifactType: "note",
    });
    await this.captureEvent({
      eventType: "note_added",
      artifactId: noteId,
      payload: {},
    });
    return noteId;
  }

  async createTask(input: Omit<CreateArtifactInput, "artifactType">): Promise<string> {
    const taskId = await this.createArtifact({
      ...input,
      artifactType: "task",
    });
    await this.captureEvent({
      eventType: "task_created",
      artifactId: taskId,
      payload: {},
    });
    return taskId;
  }

  async captureEvent(input: CaptureEventInput): Promise<void> {
    const scope = assertScope(this.scope);
    if (input.artifactId) {
      const artifact = await this.store.getArtifact(scope, input.artifactId);
      if (!artifact) {
        throw new Error(`Artifact not found for event: ${input.artifactId}`);
      }
    }

    const event = {
      eventId: createId("event"),
      developerId: scope.developerId,
      repoId: scope.repoId,
      eventType: input.eventType,
      artifactId: input.artifactId,
      payload: input.payload ?? {},
      occurredAt: nowIso(),
    };

    await this.store.addEvent(event);
  }

  async linkArtifacts(input: LinkArtifactsInput): Promise<void> {
    const scope = assertScope(this.scope);
    const [fromArtifact, toArtifact] = await Promise.all([
      this.store.getArtifact(scope, input.fromArtifactId),
      this.store.getArtifact(scope, input.toArtifactId),
    ]);

    if (!fromArtifact || !toArtifact) {
      throw new Error("Both linked artifacts must exist in the same scope.");
    }

    const edge = {
      edgeId: createId("edge"),
      developerId: scope.developerId,
      repoId: scope.repoId,
      fromArtifactId: input.fromArtifactId,
      toArtifactId: input.toArtifactId,
      edgeType: input.edgeType,
      weight: input.weight ?? 1,
      source: input.source ?? "user",
      createdAt: nowIso(),
    };

    await this.store.addEdge(edge);
  }

  async pinArtifact(artifactId: string): Promise<void> {
    const scope = assertScope(this.scope);
    const artifact = await this.store.getArtifact(scope, artifactId);

    if (!artifact) {
      throw new Error(`Artifact not found: ${artifactId}`);
    }

    await this.store.upsertArtifact({
      ...artifact,
      pinned: true,
      updatedAt: nowIso(),
    });

    await this.captureEvent({
      eventType: "artifact_pinned",
      artifactId,
      payload: {},
    });
  }

  async queryContext(query: string, options?: QueryOptions): Promise<QueryContextResult> {
    const scope = assertScope(this.scope);
    const startedAt = performance.now();
    const [artifacts, edges, events, searchCandidates] = await Promise.all([
      this.store.listArtifacts(scope),
      this.store.listEdges(scope),
      this.store.listEvents(scope),
      this.store.searchArtifacts(scope, query, options?.limit ?? 10),
    ]);

    const preferredArtifactIds = new Set(searchCandidates.map((artifact) => artifact.artifactId));
    const aiPreferredArtifactIds = new Set<string>();
    let effectiveQuery = query;
    let aiAugmentation: AiQueryAugmentation | null = null;

    if (this.aiStatus.active && this.aiAdapter?.prepareQuery) {
      aiAugmentation = await this.aiAdapter.prepareQuery({
        query,
        scope,
        artifacts,
      });

      if (aiAugmentation) {
        const additionalTerms = aiAugmentation.additionalTerms ?? [];
        const alternativeQueries = aiAugmentation.alternativeQueries ?? [];
        const expandedTerms = additionalTerms.filter((term) => {
          return !tokenize(query).includes(term);
        });

        if (expandedTerms.length > 0) {
          effectiveQuery = [query, ...expandedTerms].join(" ");
        }

        const searchQueries = new Set<string>([
          ...alternativeQueries,
          ...expandedTerms,
        ]);

        for (const alternativeQuery of searchQueries) {
          const results = await this.store.searchArtifacts(scope, alternativeQuery, options?.limit ?? 10);
          for (const artifact of results) {
            preferredArtifactIds.add(artifact.artifactId);
            aiPreferredArtifactIds.add(artifact.artifactId);
          }
        }
      }
    }

    const ranked = rankArtifacts({
      query: effectiveQuery,
      artifacts,
      edges,
      events,
      preferredArtifactIds: [...preferredArtifactIds],
      options,
    });

    if (this.aiStatus.active) {
      const aiReasonText = aiAugmentation?.reason ?? `Boosted by optional AI adapter ${this.aiStatus.adapter}.`;
      for (const result of ranked) {
        if (!aiPreferredArtifactIds.has(result.artifact.artifactId)) {
          continue;
        }

        const reason: RetrievalReason = {
          code: "ai_adapter_boost",
          detail: aiReasonText,
          weight: 2,
        };
        result.score += 2;
        result.reasons.push(reason);
      }

      if (this.aiAdapter?.rerank) {
        const signals = await this.aiAdapter.rerank({
          query,
          scope,
          results: ranked,
        });

        for (const signal of signals ?? []) {
          const result = ranked.find((entry) => entry.artifact.artifactId === signal.artifactId);
          if (!result) {
            continue;
          }

          result.score += signal.scoreDelta;
          result.reasons.push({
            code: "ai_adapter_rerank",
            detail: signal.reason,
            weight: signal.scoreDelta,
          });
        }
      }
    }

    ranked.sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }
      return right.artifact.updatedAt.localeCompare(left.artifact.updatedAt);
    });

    const response = {
      scope,
      query,
      results: ranked.map((result) => {
        if (options?.includeExplanation === false) {
          return {
            ...result,
            reasons: [],
          };
        }
        return result;
      }),
    };

    if (options?.logQuery !== false) {
      const log: RetrievalLog = {
        queryId: createId("query"),
        developerId: scope.developerId,
        repoId: scope.repoId,
        queryText: query,
        topResults: response.results.map((entry) => entry.artifact.artifactId),
        latencyMs: Number((performance.now() - startedAt).toFixed(2)),
        createdAt: nowIso(),
      };
      await this.store.addRetrievalLog(log);
    }

    return response;
  }

  async getSessionContext(): Promise<QueryContextResult> {
    return this.queryContext("session recent pinned active", {
      limit: 10,
      includeGraphExpansion: true,
      includeExplanation: true,
    });
  }

  async listArtifacts(): Promise<Artifact[]> {
    const scope = assertScope(this.scope);
    return this.store.listArtifacts(scope);
  }

  async listEdges() {
    const scope = assertScope(this.scope);
    return this.store.listEdges(scope);
  }

  async listEvents() {
    const scope = assertScope(this.scope);
    return this.store.listEvents(scope);
  }

  async listRetrievalLogs() {
    const scope = assertScope(this.scope);
    return this.store.listRetrievalLogs(scope);
  }

  getAiStatus(): AiAdapterStatus {
    return this.aiStatus;
  }

  async exportScope(): Promise<ExportBundle> {
    const scope = assertScope(this.scope);
    const [artifacts, edges, events, retrievalLogs] = await Promise.all([
      this.store.listArtifacts(scope),
      this.store.listEdges(scope),
      this.store.listEvents(scope),
      this.store.listRetrievalLogs(scope),
    ]);

    return {
      version: "0.1.0",
      exportedAt: nowIso(),
      scope,
      artifacts,
      edges,
      events,
      retrievalLogs,
    };
  }

  async getDiagnostics(): Promise<DiagnosticsSummary> {
    const scope = assertScope(this.scope);
    const [artifacts, edges, events, retrievalLogs] = await Promise.all([
      this.store.listArtifacts(scope),
      this.store.listEdges(scope),
      this.store.listEvents(scope),
      this.store.listRetrievalLogs(scope),
    ]);

    const artifactsByType: DiagnosticsSummary["artifactsByType"] = {};
    for (const artifact of artifacts) {
      artifactsByType[artifact.artifactType] = (artifactsByType[artifact.artifactType] ?? 0) + 1;
    }

    const latencies = retrievalLogs.map((entry) => entry.latencyMs);

    return {
      scope,
      artifactCount: artifacts.length,
      edgeCount: edges.length,
      eventCount: events.length,
      retrievalLogCount: retrievalLogs.length,
      artifactsByType,
      latencyMs: {
        p50: percentile(latencies, 50),
        p95: percentile(latencies, 95),
      },
      recentQueries: retrievalLogs
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
        .slice(0, 5),
    };
  }

  async close(): Promise<void> {
    await this.store.close();
  }
}
