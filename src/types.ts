export type ArtifactType =
  | "file"
  | "symbol"
  | "note"
  | "task"
  | "command"
  | "session";

export type EdgeType =
  | "imports"
  | "references"
  | "defines"
  | "related_to"
  | "note_for"
  | "task_for"
  | "session_touch";

export type EventType =
  | "file_opened"
  | "file_edited"
  | "command_executed"
  | "note_added"
  | "task_created"
  | "artifact_pinned"
  | "repo_scanned";

export type ScopeContext = {
  developerId: string;
  repoId: string;
};

export type ScopeInitInput = ScopeContext & {
  profileName?: string;
  repoRoot?: string;
  repoName?: string;
  originUrl?: string;
};

export type AiAdapterSource = "default" | "profile" | "repo" | "override";

export type AiAdapterConfig = {
  enabled: boolean;
  adapter?: string;
  model?: string;
  settings?: Record<string, unknown>;
};

export type AiAdapterStatus = {
  enabled: boolean;
  active: boolean;
  adapter?: string;
  model?: string;
  source: AiAdapterSource;
  reason?: string;
};

export type DeveloperProfile = {
  developerId: string;
  profileName: string;
  configPath: string;
  ai?: AiAdapterConfig;
  createdAt: string;
  updatedAt: string;
};

export type RepoRegistration = {
  developerId: string;
  repoId: string;
  repoRoot: string;
  repoName: string;
  repoDir: string;
  dbPath: string;
  metadataPath: string;
  originUrl?: string;
  ai?: AiAdapterConfig;
  createdAt: string;
  updatedAt: string;
};

export type Artifact = {
  artifactId: string;
  developerId: string;
  repoId: string;
  artifactType: ArtifactType;
  externalKey?: string;
  title: string;
  content?: string;
  tags: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Edge = {
  edgeId: string;
  developerId: string;
  repoId: string;
  fromArtifactId: string;
  toArtifactId: string;
  edgeType: EdgeType;
  weight: number;
  source: "scanner" | "user" | "event" | "inference";
  createdAt: string;
};

export type ContextEvent = {
  eventId: string;
  developerId: string;
  repoId: string;
  eventType: EventType;
  artifactId?: string;
  payload: Record<string, unknown>;
  occurredAt: string;
};

export type CaptureEventInput = {
  eventType: EventType;
  artifactId?: string;
  payload?: Record<string, unknown>;
};

export type CreateArtifactInput = {
  artifactType: ArtifactType;
  title: string;
  externalKey?: string;
  content?: string;
  tags?: string[];
};

export type LinkArtifactsInput = {
  fromArtifactId: string;
  toArtifactId: string;
  edgeType: EdgeType;
  weight?: number;
  source?: Edge["source"];
};

export type QueryOptions = {
  limit?: number;
  includeGraphExpansion?: boolean;
  includeExplanation?: boolean;
  logQuery?: boolean;
};

export type RetrievalReason = {
  code: string;
  detail: string;
  weight: number;
};

export type RetrievalResult = {
  artifact: Artifact;
  score: number;
  reasons: RetrievalReason[];
};

export type QueryContextResult = {
  scope: ScopeContext;
  query: string;
  results: RetrievalResult[];
};

export type AiQueryAugmentation = {
  additionalTerms?: string[];
  alternativeQueries?: string[];
  reason?: string;
};

export type AiRerankSignal = {
  artifactId: string;
  scoreDelta: number;
  reason: string;
};

export interface AiAdapter {
  name: string;
  prepareQuery?(input: {
    query: string;
    scope: ScopeContext;
    artifacts: Artifact[];
  }): Promise<AiQueryAugmentation | null>;
  rerank?(input: {
    query: string;
    scope: ScopeContext;
    results: RetrievalResult[];
  }): Promise<AiRerankSignal[] | null>;
}

export type BenchmarkCase = {
  query: string;
  expectedTitles?: string[];
  expectedArtifactIds?: string[];
};

export type BenchmarkCaseResult = {
  query: string;
  reciprocalRank: number;
  hit: boolean;
  matchedTitle?: string;
  topTitles: string[];
};

export type BenchmarkReport = {
  caseCount: number;
  precisionAtK: number;
  meanReciprocalRank: number;
  hitRate: number;
  results: BenchmarkCaseResult[];
};

export type RetrievalLog = {
  queryId: string;
  developerId: string;
  repoId: string;
  queryText: string;
  topResults: string[];
  latencyMs: number;
  feedbackSignal?: string;
  createdAt: string;
};

export type ExportBundle = {
  version: string;
  exportedAt: string;
  scope: ScopeContext;
  artifacts: Artifact[];
  edges: Edge[];
  events: ContextEvent[];
  retrievalLogs: RetrievalLog[];
};

export type DiagnosticsSummary = {
  scope: ScopeContext;
  artifactCount: number;
  edgeCount: number;
  eventCount: number;
  retrievalLogCount: number;
  artifactsByType: Partial<Record<ArtifactType, number>>;
  latencyMs: {
    p50: number;
    p95: number;
  };
  recentQueries: RetrievalLog[];
};

export type ScanResult = {
  scope: ScopeContext;
  scannedFiles: number;
  linkedEdges: number;
  discoveredSymbols: number;
  skippedFiles: string[];
};
