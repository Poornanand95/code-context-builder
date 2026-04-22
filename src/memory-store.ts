import { assertSameScope } from "./scope.ts";
import type {
  Artifact,
  ContextEvent,
  Edge,
  RetrievalLog,
  ScopeInitInput,
  ScopeContext,
} from "./types.ts";
import type { ContextStore } from "./storage.ts";

export class InMemoryContextStore implements ContextStore {
  private readonly artifacts = new Map<string, Artifact>();
  private readonly edges = new Map<string, Edge>();
  private readonly events = new Map<string, ContextEvent>();
  private readonly retrievalLogs = new Map<string, RetrievalLog>();

  async initializeScope(_input: ScopeInitInput): Promise<void> {}

  async searchArtifacts(scope: ScopeContext, query: string, limit: number): Promise<Artifact[]> {
    const normalized = query.toLowerCase();
    return (await this.listArtifacts(scope))
      .filter((artifact) => {
        return [artifact.title, artifact.content ?? "", artifact.tags.join(" "), artifact.externalKey ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(normalized);
      })
      .slice(0, limit);
  }

  async findArtifactByExternalKey(
    scope: ScopeContext,
    artifactType: Artifact["artifactType"],
    externalKey: string,
  ): Promise<Artifact | null> {
    const artifact = [...this.artifacts.values()].find((candidate) => {
      return (
        candidate.developerId === scope.developerId &&
        candidate.repoId === scope.repoId &&
        candidate.artifactType === artifactType &&
        candidate.externalKey === externalKey
      );
    });

    return artifact ?? null;
  }

  async upsertArtifact(artifact: Artifact): Promise<void> {
    this.artifacts.set(artifact.artifactId, artifact);
  }

  async getArtifact(scope: ScopeContext, artifactId: string): Promise<Artifact | null> {
    const artifact = this.artifacts.get(artifactId) ?? null;
    if (!artifact) {
      return null;
    }

    assertSameScope(scope, artifact);
    return artifact;
  }

  async listArtifacts(scope: ScopeContext): Promise<Artifact[]> {
    return [...this.artifacts.values()].filter((artifact) => {
      return artifact.developerId === scope.developerId && artifact.repoId === scope.repoId;
    });
  }

  async addEdge(edge: Edge): Promise<void> {
    const existing = [...this.edges.values()].find((candidate) => {
      return (
        candidate.developerId === edge.developerId &&
        candidate.repoId === edge.repoId &&
        candidate.fromArtifactId === edge.fromArtifactId &&
        candidate.toArtifactId === edge.toArtifactId &&
        candidate.edgeType === edge.edgeType &&
        candidate.source === edge.source
      );
    });

    this.edges.set(existing?.edgeId ?? edge.edgeId, existing ? { ...existing, ...edge } : edge);
  }

  async listEdges(scope: ScopeContext): Promise<Edge[]> {
    return [...this.edges.values()].filter((edge) => {
      return edge.developerId === scope.developerId && edge.repoId === scope.repoId;
    });
  }

  async addEvent(event: ContextEvent): Promise<void> {
    this.events.set(event.eventId, event);
  }

  async listEvents(scope: ScopeContext): Promise<ContextEvent[]> {
    return [...this.events.values()].filter((event) => {
      return event.developerId === scope.developerId && event.repoId === scope.repoId;
    });
  }

  async addRetrievalLog(log: RetrievalLog): Promise<void> {
    this.retrievalLogs.set(log.queryId, log);
  }

  async listRetrievalLogs(scope: ScopeContext): Promise<RetrievalLog[]> {
    return [...this.retrievalLogs.values()].filter((log) => {
      return log.developerId === scope.developerId && log.repoId === scope.repoId;
    });
  }

  async close(): Promise<void> {}
}
