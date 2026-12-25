import type { CodeDraftSnapshot, ExecutionLanguage } from "@/config/execution";

export const LOCAL_DRAFT_PREFIX = "outcode-draft:v1:";

export type LocalDraftRecord = {
  userId: string;
  problemSlug: string;
  scopeKey: string;
  language: ExecutionLanguage;
  sourceCode: string;
  baseRevision: number | null;
  updatedAtMs: number;
  pendingSync: boolean;
};

export type DraftStorageLike = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem" | "key" | "length"
>;

export function buildLocalDraftKey(
  userId: string,
  scopeKey: string,
  problemSlug: string,
  language: ExecutionLanguage,
): string {
  return `${LOCAL_DRAFT_PREFIX}${userId}:${scopeKey}:${problemSlug}:${language}`;
}

export function parseLocalDraftRecord(raw: string | null): LocalDraftRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LocalDraftRecord>;
    if (
      typeof parsed.userId !== "string" ||
      !parsed.userId ||
      typeof parsed.problemSlug !== "string" ||
      !parsed.problemSlug ||
      typeof parsed.scopeKey !== "string" ||
      !parsed.scopeKey ||
      (parsed.language !== "python" &&
        parsed.language !== "cpp" &&
        parsed.language !== "javascript") ||
      typeof parsed.sourceCode !== "string" ||
      (parsed.baseRevision !== null &&
        (typeof parsed.baseRevision !== "number" || !Number.isInteger(parsed.baseRevision))) ||
      typeof parsed.updatedAtMs !== "number" ||
      !Number.isFinite(parsed.updatedAtMs) ||
      typeof parsed.pendingSync !== "boolean"
    ) {
      return null;
    }
    return {
      userId: parsed.userId,
      problemSlug: parsed.problemSlug,
      scopeKey: parsed.scopeKey,
      language: parsed.language,
      sourceCode: parsed.sourceCode,
      baseRevision: parsed.baseRevision,
      updatedAtMs: parsed.updatedAtMs,
      pendingSync: parsed.pendingSync,
    };
  } catch {
    return null;
  }
}

export function readLocalDraft(
  userId: string,
  scopeKey: string,
  problemSlug: string,
  language: ExecutionLanguage,
  storage?: DraftStorageLike | null,
): { ok: true; draft: LocalDraftRecord | null } | { ok: false; reason: "storage_unavailable" } {
  if (!storage) return { ok: false, reason: "storage_unavailable" };
  try {
    const key = buildLocalDraftKey(userId, scopeKey, problemSlug, language);
    const record = parseLocalDraftRecord(storage.getItem(key));
    if (
      record &&
      (record.userId !== userId ||
        record.scopeKey !== scopeKey ||
        record.problemSlug !== problemSlug ||
        record.language !== language)
    ) {
      return { ok: true, draft: null };
    }
    return { ok: true, draft: record };
  } catch {
    return { ok: false, reason: "storage_unavailable" };
  }
}

export function writeLocalDraft(
  record: LocalDraftRecord,
  storage?: DraftStorageLike | null,
): { ok: true } | { ok: false; reason: "quota_exceeded" | "storage_unavailable" } {
  if (!storage) return { ok: false, reason: "storage_unavailable" };
  const key = buildLocalDraftKey(
    record.userId,
    record.scopeKey,
    record.problemSlug,
    record.language,
  );
  try {
    storage.setItem(key, JSON.stringify(record));
    return { ok: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED") {
      return { ok: false, reason: "quota_exceeded" };
    }
    return { ok: false, reason: "storage_unavailable" };
  }
}

export function removeLocalDraft(
  userId: string,
  scopeKey: string,
  problemSlug: string,
  language: ExecutionLanguage,
  storage?: DraftStorageLike | null,
): void {
  if (!storage) return;
  try {
    storage.removeItem(buildLocalDraftKey(userId, scopeKey, problemSlug, language));
  } catch {
    // Ignore blocked storage cleanly.
  }
}

/**
 * Shared-browser privacy guard: purges any locally cached drafts belonging to another account
 * when a different user signs in on the same browser profile.
 */
export function purgeOtherUsersLocalDrafts(
  currentUserId: string,
  storage?: DraftStorageLike | null,
): number {
  if (!storage) return 0;
  const ownPrefix = `${LOCAL_DRAFT_PREFIX}${currentUserId}:`;
  const toRemove: string[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(LOCAL_DRAFT_PREFIX) && !k.startsWith(ownPrefix)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      storage.removeItem(k);
    }
    return toRemove.length;
  } catch {
    return 0;
  }
}

/**
 * Clears every Outcode local code draft on sign-out so shared browsers never retain private code.
 */
export function clearAllLocalDrafts(storage?: DraftStorageLike | null): number {
  const target =
    storage ??
    (typeof window !== "undefined"
      ? (() => {
          try {
            return window.localStorage;
          } catch {
            return null;
          }
        })()
      : null);
  if (!target) return 0;
  const toRemove: string[] = [];
  try {
    for (let i = 0; i < target.length; i++) {
      const k = target.key(i);
      if (k && k.startsWith(LOCAL_DRAFT_PREFIX)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      target.removeItem(k);
    }
    return toRemove.length;
  } catch {
    return 0;
  }
}

export type DraftSaveStatus =
  "idle" | "saving" | "saved" | "offline" | "failed" | "conflict" | "storage_warning";

export type DraftConflictState = {
  language: ExecutionLanguage;
  localCode: string;
  localUpdatedAtMs: number;
  serverCode: string;
  serverRevision: number | null;
  serverUpdatedAt: string | null;
  reason: "server_conflict" | "cross_tab_conflict";
};

export type InitialDraftReconciliation = {
  code: string;
  serverRevision: number | null;
  lastSavedAt: string | null;
  saveStatus: DraftSaveStatus;
  needsServerSync: boolean;
  conflict: DraftConflictState | null;
  restoredFrom: "starter" | "server" | "local";
};

/**
 * Reconciles starter code, PostgreSQL draft, and localStorage draft on initial page load / refresh
 * without silently discarding unsaved offline edits or clobbering newer server revisions.
 */
export function reconcileInitialDraft(params: {
  language: ExecutionLanguage;
  starterCode: string;
  serverDraft: CodeDraftSnapshot | null;
  localDraft: LocalDraftRecord | null;
  isOnline: boolean;
}): InitialDraftReconciliation {
  const { language, starterCode, serverDraft, localDraft, isOnline } = params;

  if (!serverDraft && !localDraft) {
    return {
      code: starterCode,
      serverRevision: null,
      lastSavedAt: null,
      saveStatus: "idle",
      needsServerSync: false,
      conflict: null,
      restoredFrom: "starter",
    };
  }

  if (serverDraft && !localDraft) {
    return {
      code: serverDraft.sourceCode,
      serverRevision: serverDraft.revision,
      lastSavedAt: serverDraft.updatedAt,
      saveStatus: "saved",
      needsServerSync: false,
      conflict: null,
      restoredFrom: "server",
    };
  }

  if (!serverDraft && localDraft) {
    // If local draft thinks a server revision (> 0) existed, it was reset in another tab.
    if (localDraft.pendingSync && localDraft.baseRevision !== null && localDraft.baseRevision > 0) {
      return {
        code: localDraft.sourceCode,
        serverRevision: null,
        lastSavedAt: null,
        saveStatus: "conflict",
        needsServerSync: false,
        conflict: {
          language,
          localCode: localDraft.sourceCode,
          localUpdatedAtMs: localDraft.updatedAtMs,
          serverCode: starterCode,
          serverRevision: null,
          serverUpdatedAt: null,
          reason: "server_conflict",
        },
        restoredFrom: "local",
      };
    }

    if (!localDraft.pendingSync && localDraft.sourceCode === starterCode) {
      return {
        code: starterCode,
        serverRevision: null,
        lastSavedAt: null,
        saveStatus: "idle",
        needsServerSync: false,
        conflict: null,
        restoredFrom: "starter",
      };
    }

    return {
      code: localDraft.sourceCode,
      serverRevision: null,
      lastSavedAt: null,
      saveStatus: isOnline ? "saving" : "offline",
      needsServerSync: true,
      conflict: null,
      restoredFrom: "local",
    };
  }

  // Both serverDraft and localDraft exist.
  const srv = serverDraft!;
  const loc = localDraft!;

  if (loc.sourceCode === srv.sourceCode) {
    return {
      code: srv.sourceCode,
      serverRevision: srv.revision,
      lastSavedAt: srv.updatedAt,
      saveStatus: "saved",
      needsServerSync: false,
      conflict: null,
      restoredFrom: "server",
    };
  }

  if (!loc.pendingSync) {
    // Local cache was previously synced; trust authoritative server revision (newer edit from another tab/device).
    return {
      code: srv.sourceCode,
      serverRevision: srv.revision,
      lastSavedAt: srv.updatedAt,
      saveStatus: "saved",
      needsServerSync: false,
      conflict: null,
      restoredFrom: "server",
    };
  }

  // Local has unsynced edits (`pendingSync === true`).
  if (loc.baseRevision === srv.revision) {
    // Server did not advance since our offline/unflushed edit -> safe fast-forward sync!
    return {
      code: loc.sourceCode,
      serverRevision: srv.revision,
      lastSavedAt: srv.updatedAt,
      saveStatus: isOnline ? "saving" : "offline",
      needsServerSync: true,
      conflict: null,
      restoredFrom: "local",
    };
  }

  // Server advanced to a different revision while local had unsynced edits -> explicit conflict!
  return {
    code: loc.sourceCode,
    serverRevision: srv.revision,
    lastSavedAt: srv.updatedAt,
    saveStatus: "conflict",
    needsServerSync: false,
    conflict: {
      language,
      localCode: loc.sourceCode,
      localUpdatedAtMs: loc.updatedAtMs,
      serverCode: srv.sourceCode,
      serverRevision: srv.revision,
      serverUpdatedAt: srv.updatedAt,
      reason: "server_conflict",
    },
    restoredFrom: "local",
  };
}

export type CrossTabEventAction =
  | { kind: "ignore" }
  | { kind: "apply_remote"; code: string; serverRevision: number | null; savedAt: string | null }
  | { kind: "conflict"; conflict: DraftConflictState };

/**
 * Reconciles a `storage` event broadcast by another open browser tab editing the same draft.
 */
export function reconcileCrossTabDraft(params: {
  language: ExecutionLanguage;
  starterCode: string;
  currentCode: string;
  currentPendingSync: boolean;
  incoming: LocalDraftRecord | null;
}): CrossTabEventAction {
  const { language, starterCode, currentCode, currentPendingSync, incoming } = params;

  if (!incoming) {
    // Another tab removed/reset the draft.
    if (currentCode === starterCode) return { kind: "ignore" };
    if (!currentPendingSync) {
      return { kind: "apply_remote", code: starterCode, serverRevision: null, savedAt: null };
    }
    return {
      kind: "conflict",
      conflict: {
        language,
        localCode: currentCode,
        localUpdatedAtMs: Date.now(),
        serverCode: starterCode,
        serverRevision: null,
        serverUpdatedAt: null,
        reason: "cross_tab_conflict",
      },
    };
  }

  if (incoming.sourceCode === currentCode) {
    return {
      kind: "apply_remote",
      code: incoming.sourceCode,
      serverRevision: incoming.baseRevision,
      savedAt: incoming.pendingSync ? null : new Date(incoming.updatedAtMs).toISOString(),
    };
  }

  // Only adopt silently when this tab has no unsynced local edits AND the other tab saved a clean revision.
  if (!currentPendingSync && !incoming.pendingSync) {
    return {
      kind: "apply_remote",
      code: incoming.sourceCode,
      serverRevision: incoming.baseRevision,
      savedAt: new Date(incoming.updatedAtMs).toISOString(),
    };
  }

  // Both tabs have diverged -> surface explicit non-destructive conflict resolution.
  if (!incoming.pendingSync) {
    return {
      kind: "conflict",
      conflict: {
        language,
        localCode: currentCode,
        localUpdatedAtMs: Date.now(),
        serverCode: incoming.sourceCode,
        serverRevision: incoming.baseRevision,
        serverUpdatedAt: new Date(incoming.updatedAtMs).toISOString(),
        reason: "cross_tab_conflict",
      },
    };
  }

  return { kind: "ignore" };
}
