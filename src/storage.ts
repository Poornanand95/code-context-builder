import type {
  Artifact,
  ContextEvent,
  Edge,
  RetrievalLog,
  ScopeInitInput,
  ScopeContext,
} from "./types.ts";

export interface ContextStore {
  initializeScope(input: ScopeInitInput): Promise<void>;
  searchArtifacts(scope: ScopeContext, query: string, limit: number): Promise<Artifact[]>;
  findArtifactByExternalKey(
    scope: ScopeContext,
    artifactType: Artifact["artifactType"],
    externalKey: string,
  ): Promise<Artifact | null>;
  upsertArtifact(artifact: Artifact): Promise<void>;
  getArtifact(scope: ScopeContext, artifactId: string): Promise<Artifact | null>;
  listArtifacts(scope: ScopeContext): Promise<Artifact[]>;
  addEdge(edge: Edge): Promise<void>;
  listEdges(scope: ScopeContext): Promise<Edge[]>;
  addEvent(event: ContextEvent): Promise<void>;
  listEvents(scope: ScopeContext): Promise<ContextEvent[]>;
  addRetrievalLog(log: RetrievalLog): Promise<void>;
  listRetrievalLogs(scope: ScopeContext): Promise<RetrievalLog[]>;
  close(): Promise<void>;
}
