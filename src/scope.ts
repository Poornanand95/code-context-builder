import { ScopeError } from "./errors.ts";
import type { ScopeContext } from "./types.ts";

export function assertScope(scope: ScopeContext | null | undefined): ScopeContext {
  if (!scope?.developerId || !scope.repoId) {
    throw new ScopeError("Both developerId and repoId are required.");
  }

  return scope;
}

export function assertSameScope(
  scope: ScopeContext,
  candidate: { developerId: string; repoId: string },
): void {
  if (scope.developerId !== candidate.developerId || scope.repoId !== candidate.repoId) {
    throw new ScopeError("Cross-developer or cross-repo access is not allowed.");
  }
}
