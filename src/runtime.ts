import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

import { createBuiltInAiAdapter, getAiStatus } from "./ai.ts";
import { LocalContextSdk } from "./sdk.ts";
import { SQLiteContextStore } from "./sqlite-store.ts";
import type {
  AiAdapter,
  AiAdapterConfig,
  AiAdapterStatus,
  DeveloperProfile,
  RepoRegistration,
  ScopeContext,
  ScopeInitInput,
} from "./types.ts";
import {
  createDeveloperId,
  createRepoId,
  ensureDir,
  normalizeRepoRoot,
  nowIso,
  readJsonFile,
  writeJsonFile,
} from "./utils.ts";

type ProfileFile = {
  developerId: string;
  profileName: string;
  ai?: AiAdapterConfig;
  createdAt: string;
  updatedAt: string;
};

type RepoFile = {
  developerId: string;
  repoId: string;
  repoRoot: string;
  repoName: string;
  originUrl?: string;
  ai?: AiAdapterConfig;
  createdAt: string;
  updatedAt: string;
};

export type OpenLocalContextOptions = {
  appHome?: string;
  profileName: string;
  repoRoot: string;
  repoName?: string;
  originUrl?: string;
  aiConfigOverride?: AiAdapterConfig;
  aiAdapter?: AiAdapter | null;
};

export function getAppHome(explicitAppHome?: string): string {
  return explicitAppHome ?? process.env.CONTEXT_BUILDER_HOME ?? join(homedir(), ".context_builder");
}

export function detectGitOrigin(repoRoot: string): string | undefined {
  const gitConfigPath = join(repoRoot, ".git", "config");
  if (!existsSync(gitConfigPath)) {
    return undefined;
  }

  const config = readFileSync(gitConfigPath, "utf8");
  const match = config.match(/\[remote "origin"\][\s\S]*?url = (.+)/);
  return match?.[1]?.trim();
}

export async function ensureLocalProfile(input: {
  appHome?: string;
  profileName: string;
}): Promise<DeveloperProfile> {
  const appHome = getAppHome(input.appHome);
  const developerId = createDeveloperId(input.profileName);
  const profileDir = join(appHome, "profiles", developerId);
  const configPath = join(profileDir, "config.json");
  const existing = readJsonFile<ProfileFile>(configPath);
  const createdAt = existing?.createdAt ?? nowIso();
  const updatedAt = nowIso();

  const profileFile: ProfileFile = {
    developerId,
    profileName: input.profileName,
    ai: existing?.ai,
    createdAt,
    updatedAt,
  };

  ensureDir(profileDir);
  writeJsonFile(configPath, profileFile);

  return {
    ...profileFile,
    configPath,
  };
}

export async function ensureRepoRegistration(input: {
  appHome?: string;
  profile: DeveloperProfile;
  repoRoot: string;
  repoName?: string;
  originUrl?: string;
}): Promise<RepoRegistration> {
  const appHome = getAppHome(input.appHome);
  const normalizedRepoRoot = normalizeRepoRoot(input.repoRoot);
  const originUrl = input.originUrl ?? detectGitOrigin(normalizedRepoRoot);
  const repoId = createRepoId({
    repoRoot: normalizedRepoRoot,
    originUrl,
  });
  const repoDir = join(appHome, "profiles", input.profile.developerId, "repos", repoId);
  const metadataPath = join(repoDir, "repo.json");
  const dbPath = join(repoDir, "context.db");
  const existing = readJsonFile<RepoFile>(metadataPath);
  const createdAt = existing?.createdAt ?? nowIso();
  const updatedAt = nowIso();
  const repoFile: RepoFile = {
    developerId: input.profile.developerId,
    repoId,
    repoRoot: normalizedRepoRoot,
    repoName: input.repoName ?? existing?.repoName ?? basename(normalizedRepoRoot),
    originUrl: originUrl ?? existing?.originUrl,
    ai: existing?.ai,
    createdAt,
    updatedAt,
  };

  ensureDir(repoDir);
  writeJsonFile(metadataPath, repoFile);

  return {
    ...repoFile,
    repoDir,
    dbPath,
    metadataPath,
  };
}

export async function configureProfileAi(input: {
  appHome?: string;
  profileName: string;
  ai: AiAdapterConfig;
}): Promise<DeveloperProfile> {
  const profile = await ensureLocalProfile({
    appHome: input.appHome,
    profileName: input.profileName,
  });
  const existing = readJsonFile<ProfileFile>(profile.configPath);
  const updated: ProfileFile = {
    developerId: profile.developerId,
    profileName: profile.profileName,
    ai: input.ai,
    createdAt: existing?.createdAt ?? profile.createdAt,
    updatedAt: nowIso(),
  };
  writeJsonFile(profile.configPath, updated);

  return {
    ...updated,
    configPath: profile.configPath,
  };
}

export async function configureRepoAi(input: {
  appHome?: string;
  profileName: string;
  repoRoot: string;
  repoName?: string;
  originUrl?: string;
  ai: AiAdapterConfig;
}): Promise<RepoRegistration> {
  const appHome = getAppHome(input.appHome);
  const profile = await ensureLocalProfile({
    appHome,
    profileName: input.profileName,
  });
  const repo = await ensureRepoRegistration({
    appHome,
    profile,
    repoRoot: input.repoRoot,
    repoName: input.repoName,
    originUrl: input.originUrl,
  });
  const existing = readJsonFile<RepoFile>(repo.metadataPath);
  const updated: RepoFile = {
    developerId: repo.developerId,
    repoId: repo.repoId,
    repoRoot: repo.repoRoot,
    repoName: repo.repoName,
    originUrl: repo.originUrl,
    ai: input.ai,
    createdAt: existing?.createdAt ?? repo.createdAt,
    updatedAt: nowIso(),
  };
  writeJsonFile(repo.metadataPath, updated);

  return {
    ...updated,
    repoDir: repo.repoDir,
    dbPath: repo.dbPath,
    metadataPath: repo.metadataPath,
  };
}

function resolveAiConfig(input: {
  profile: DeveloperProfile;
  repo: RepoRegistration;
  override?: AiAdapterConfig;
}): {
  config?: AiAdapterConfig;
  source: AiAdapterStatus["source"];
} {
  if (input.override) {
    return {
      config: input.override,
      source: "override",
    };
  }

  if (input.repo.ai) {
    return {
      config: input.repo.ai,
      source: "repo",
    };
  }

  if (input.profile.ai) {
    return {
      config: input.profile.ai,
      source: "profile",
    };
  }

  return {
    config: undefined,
    source: "default",
  };
}

export async function openLocalContext(input: OpenLocalContextOptions): Promise<{
  appHome: string;
  profile: DeveloperProfile;
  repo: RepoRegistration;
  scope: ScopeContext;
  store: SQLiteContextStore;
  sdk: LocalContextSdk;
  aiStatus: AiAdapterStatus;
}> {
  const appHome = getAppHome(input.appHome);
  const profile = await ensureLocalProfile({
    appHome,
    profileName: input.profileName,
  });
  const repo = await ensureRepoRegistration({
    appHome,
    profile,
    repoRoot: input.repoRoot,
    repoName: input.repoName,
    originUrl: input.originUrl,
  });

  const scope: ScopeContext = {
    developerId: profile.developerId,
    repoId: repo.repoId,
  };

  const resolvedAi = resolveAiConfig({
    profile,
    repo,
    override: input.aiConfigOverride,
  });
  const aiAdapter = input.aiAdapter ?? createBuiltInAiAdapter(resolvedAi.config);
  const aiStatus = getAiStatus({
    config: resolvedAi.config,
    source: resolvedAi.source,
    adapter: aiAdapter,
  });

  const store = new SQLiteContextStore(repo.dbPath);
  const sdk = new LocalContextSdk(store, {
    aiAdapter,
    aiStatus,
  });
  const scopeInit: ScopeInitInput = {
    ...scope,
    profileName: profile.profileName,
    repoRoot: repo.repoRoot,
    repoName: repo.repoName,
    originUrl: repo.originUrl,
  };
  await sdk.init(scopeInit);

  return {
    appHome,
    profile,
    repo,
    scope,
    store,
    sdk,
    aiStatus,
  };
}
