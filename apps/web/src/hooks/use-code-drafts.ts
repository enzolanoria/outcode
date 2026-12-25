"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildDraftScopeKey,
  EXECUTION_LIMITS,
  type CodeDraftSnapshot,
  type ExecutionLanguage,
  type StarterCodeMap,
} from "@/config/execution";
import {
  buildLocalDraftKey,
  clearAllLocalDrafts,
  parseLocalDraftRecord,
  purgeOtherUsersLocalDrafts,
  readLocalDraft,
  reconcileCrossTabDraft,
  reconcileInitialDraft,
  removeLocalDraft,
  writeLocalDraft,
  type DraftConflictState,
  type DraftSaveStatus,
  type LocalDraftRecord,
} from "@/lib/execution/draft-storage";
import { createInitialCodeBuffers, type CodeBufferMap } from "@/lib/execution/workbench-state";

const AUTOSAVE_DEBOUNCE_MS = 1_200;
const SAVE_REQUEST_TIMEOUT_MS = 10_000;

type PerLanguageRecord<T> = Record<ExecutionLanguage, T>;

function safeLocalStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getUtf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export type UseCodeDraftsOptions = {
  userId: string;
  problemSlug: string;
  matchId?: string | null;
  supportedLanguages: readonly ExecutionLanguage[];
  starterCode: StarterCodeMap;
  initialDrafts: readonly CodeDraftSnapshot[];
  onServerDraftChange?: (language: ExecutionLanguage, draft: CodeDraftSnapshot | null) => void;
};

export type UseCodeDraftsResult = {
  buffers: CodeBufferMap;
  serverRevisions: PerLanguageRecord<number | null>;
  saveStatuses: PerLanguageRecord<DraftSaveStatus>;
  lastSavedAt: PerLanguageRecord<string | null>;
  saveErrors: PerLanguageRecord<string | null>;
  conflicts: PerLanguageRecord<DraftConflictState | null>;
  storageWarning: string | null;
  isOnline: boolean;
  hasUnsyncedEdits: boolean;
  pendingSignOutPrompt: boolean;
  updateBuffer: (language: ExecutionLanguage, nextCode: string) => void;
  saveNow: (
    language: ExecutionLanguage,
    options?: { forceOverwrite?: boolean },
  ) => Promise<boolean>;
  resetDraft: (
    language: ExecutionLanguage,
    options?: { force?: boolean },
  ) => Promise<{ ok: boolean; conflict?: boolean }>;
  resolveConflictKeepLocal: (language: ExecutionLanguage) => Promise<void>;
  resolveConflictLoadServer: (language: ExecutionLanguage) => void;
  cancelPendingSignOut: () => void;
  confirmSignOutDiscardUnsaved: () => void;
};

export function useCodeDrafts({
  userId,
  problemSlug,
  matchId = null,
  supportedLanguages,
  starterCode,
  initialDrafts,
  onServerDraftChange,
}: UseCodeDraftsOptions): UseCodeDraftsResult {
  const scopeKey = buildDraftScopeKey(matchId);
  const onServerDraftChangeRef = useRef(onServerDraftChange);
  useEffect(() => {
    onServerDraftChangeRef.current = onServerDraftChange;
  }, [onServerDraftChange]);

  const initialServerDraftsByLang = useRef<Partial<Record<ExecutionLanguage, CodeDraftSnapshot>>>(
    Object.fromEntries(initialDrafts.map((d) => [d.language, d])),
  );

  // Initialize deterministically from SSR server drafts so hydration matches cleanly.
  const [buffers, setBuffers] = useState<CodeBufferMap>(() => {
    const base = createInitialCodeBuffers(starterCode);
    for (const draft of initialDrafts) {
      base[draft.language] = draft.sourceCode;
    }
    return base;
  });

  const [serverRevisions, setServerRevisions] = useState<PerLanguageRecord<number | null>>(() => {
    const byLang = Object.fromEntries(initialDrafts.map((d) => [d.language, d])) as Partial<
      Record<ExecutionLanguage, CodeDraftSnapshot>
    >;
    return {
      python: byLang.python?.revision ?? null,
      cpp: byLang.cpp?.revision ?? null,
      javascript: byLang.javascript?.revision ?? null,
    };
  });

  const [saveStatuses, setSaveStatuses] = useState<PerLanguageRecord<DraftSaveStatus>>(() => {
    const byLang = Object.fromEntries(initialDrafts.map((d) => [d.language, d])) as Partial<
      Record<ExecutionLanguage, CodeDraftSnapshot>
    >;
    return {
      python: byLang.python ? "saved" : "idle",
      cpp: byLang.cpp ? "saved" : "idle",
      javascript: byLang.javascript ? "saved" : "idle",
    };
  });

  const [lastSavedAt, setLastSavedAt] = useState<PerLanguageRecord<string | null>>(() => {
    const byLang = Object.fromEntries(initialDrafts.map((d) => [d.language, d])) as Partial<
      Record<ExecutionLanguage, CodeDraftSnapshot>
    >;
    return {
      python: byLang.python?.updatedAt ?? null,
      cpp: byLang.cpp?.updatedAt ?? null,
      javascript: byLang.javascript?.updatedAt ?? null,
    };
  });

  const [saveErrors, setSaveErrors] = useState<PerLanguageRecord<string | null>>({
    python: null,
    cpp: null,
    javascript: null,
  });

  const [conflicts, setConflicts] = useState<PerLanguageRecord<DraftConflictState | null>>({
    python: null,
    cpp: null,
    javascript: null,
  });

  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingSyncFlags, setPendingSyncFlags] = useState<PerLanguageRecord<boolean>>({
    python: false,
    cpp: false,
    javascript: false,
  });
  const [pendingSignOutPrompt, setPendingSignOutPrompt] = useState(false);

  // Refs for race-free async saves, debouncing, and stale-response rejection.
  const buffersRef = useRef(buffers);
  const serverRevisionsRef = useRef(serverRevisions);
  const pendingSyncRef = useRef(pendingSyncFlags);
  const conflictsRef = useRef(conflicts);
  const isOnlineRef = useRef(isOnline);
  const inFlightRef = useRef<PerLanguageRecord<boolean>>({
    python: false,
    cpp: false,
    javascript: false,
  });
  const inFlightPromiseRef = useRef<Partial<Record<ExecutionLanguage, Promise<boolean>>>>({});
  const resettingRef = useRef<PerLanguageRecord<boolean>>({
    python: false,
    cpp: false,
    javascript: false,
  });
  const rerunAfterFlightRef = useRef<PerLanguageRecord<boolean>>({
    python: false,
    cpp: false,
    javascript: false,
  });
  const saveSeqRef = useRef<PerLanguageRecord<number>>({ python: 0, cpp: 0, javascript: 0 });
  const debounceTimersRef = useRef<
    Partial<Record<ExecutionLanguage, ReturnType<typeof setTimeout>>>
  >({});
  const mountedRef = useRef(true);
  const signOutProceedRef = useRef<(() => void) | null>(null);
  const starterCodeRef = useRef(starterCode);
  const supportedLanguagesRef = useRef(supportedLanguages);

  useEffect(() => {
    buffersRef.current = buffers;
  }, [buffers]);

  useEffect(() => {
    serverRevisionsRef.current = serverRevisions;
  }, [serverRevisions]);

  useEffect(() => {
    pendingSyncRef.current = pendingSyncFlags;
  }, [pendingSyncFlags]);

  useEffect(() => {
    conflictsRef.current = conflicts;
  }, [conflicts]);

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  useEffect(() => {
    starterCodeRef.current = starterCode;
  }, [starterCode]);

  useEffect(() => {
    supportedLanguagesRef.current = supportedLanguages;
  }, [supportedLanguages]);

  const setPendingFlag = useCallback((lang: ExecutionLanguage, value: boolean) => {
    pendingSyncRef.current = { ...pendingSyncRef.current, [lang]: value };
    setPendingSyncFlags((prev) => (prev[lang] === value ? prev : { ...prev, [lang]: value }));
  }, []);

  const persistLocal = useCallback(
    (lang: ExecutionLanguage, code: string, baseRevision: number | null, pendingSync: boolean) => {
      const storage = safeLocalStorage();
      const record: LocalDraftRecord = {
        userId,
        problemSlug,
        scopeKey,
        language: lang,
        sourceCode: code,
        baseRevision,
        updatedAtMs: Date.now(),
        pendingSync,
      };
      const res = writeLocalDraft(record, storage);
      if (!res.ok) {
        setStorageWarning(
          res.reason === "quota_exceeded"
            ? "Browser local storage is full — drafts will still save to your account when online."
            : "Browser local storage is unavailable — drafts will save to your account when online.",
        );
      } else {
        setStorageWarning(null);
      }
      return res.ok;
    },
    [problemSlug, scopeKey, userId],
  );

  const saveToServerRef = useRef<
    ((lang: ExecutionLanguage, options?: { forceOverwrite?: boolean }) => Promise<boolean>) | null
  >(null);

  const saveToServer = useCallback(
    async (lang: ExecutionLanguage, options?: { forceOverwrite?: boolean }): Promise<boolean> => {
      if (!supportedLanguagesRef.current.includes(lang)) return false;

      if (resettingRef.current[lang]) {
        return false;
      }

      if (inFlightRef.current[lang]) {
        rerunAfterFlightRef.current[lang] = true;
        return false;
      }

      const codeToSave = buffersRef.current[lang];
      if (getUtf8ByteLength(codeToSave) > EXECUTION_LIMITS.MAX_SOURCE_CODE_BYTES) {
        setSaveStatuses((prev) => ({ ...prev, [lang]: "failed" }));
        setSaveErrors((prev) => ({
          ...prev,
          [lang]: "Draft exceeds the 64 KiB server save limit.",
        }));
        return false;
      }

      const onlineNow = typeof navigator === "undefined" ? true : navigator.onLine;
      if (!onlineNow) {
        setIsOnline(false);
        setSaveStatuses((prev) => ({ ...prev, [lang]: "offline" }));
        setSaveErrors((prev) => ({ ...prev, [lang]: null }));
        setPendingFlag(lang, true);
        persistLocal(lang, codeToSave, serverRevisionsRef.current[lang], true);
        return false;
      }

      const seq = (saveSeqRef.current[lang] += 1);
      inFlightRef.current[lang] = true;
      rerunAfterFlightRef.current[lang] = false;

      setSaveStatuses((prev) => ({ ...prev, [lang]: "saving" }));
      setSaveErrors((prev) => ({ ...prev, [lang]: null }));

      const expectedRevision = serverRevisionsRef.current[lang];
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), SAVE_REQUEST_TIMEOUT_MS);

      const runPromise = (async (): Promise<boolean> => {
        try {
          const res = await fetch("/api/drafts", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            cache: "no-store",
            signal: controller.signal,
            body: JSON.stringify({
              problemSlug,
              language: lang,
              matchId,
              sourceCode: codeToSave,
              expectedRevision,
              ...(options?.forceOverwrite ? { forceOverwrite: true } : {}),
            }),
          });

          if (!mountedRef.current || saveSeqRef.current[lang] !== seq) {
            return false;
          }

          const data = (await res.json().catch(() => ({}))) as {
            status?: string;
            error?: string;
            draft?: CodeDraftSnapshot;
            serverDraft?: CodeDraftSnapshot | null;
          };

          if (res.status === 409 && data.status === "conflict") {
            const srv = data.serverDraft ?? null;
            const conflictObj: DraftConflictState = {
              language: lang,
              localCode: buffersRef.current[lang],
              localUpdatedAtMs: Date.now(),
              serverCode: srv ? srv.sourceCode : (starterCodeRef.current[lang] ?? ""),
              serverRevision: srv ? srv.revision : null,
              serverUpdatedAt: srv ? srv.updatedAt : null,
              reason: "server_conflict",
            };
            conflictsRef.current = { ...conflictsRef.current, [lang]: conflictObj };
            setConflicts((prev) => ({ ...prev, [lang]: conflictObj }));
            setSaveStatuses((prev) => ({ ...prev, [lang]: "conflict" }));
            setSaveErrors((prev) => ({
              ...prev,
              [lang]: "Draft changed in another tab or session. Choose which version to keep.",
            }));
            setPendingFlag(lang, true);
            return false;
          }

          if (res.status === 401) {
            setSaveStatuses((prev) => ({ ...prev, [lang]: "failed" }));
            setSaveErrors((prev) => ({
              ...prev,
              [lang]: "Session expired — your draft is preserved locally until you sign in again.",
            }));
            setPendingFlag(lang, true);
            return false;
          }

          if (!res.ok || data.status !== "ok" || !data.draft) {
            setSaveStatuses((prev) => ({ ...prev, [lang]: "failed" }));
            setSaveErrors((prev) => ({
              ...prev,
              [lang]: data.error ?? "Could not save draft to server. Preserved locally.",
            }));
            setPendingFlag(lang, true);
            return false;
          }

          const savedDraft = data.draft;
          serverRevisionsRef.current = {
            ...serverRevisionsRef.current,
            [lang]: savedDraft.revision,
          };
          setServerRevisions((prev) => ({ ...prev, [lang]: savedDraft.revision }));
          setLastSavedAt((prev) => ({ ...prev, [lang]: savedDraft.updatedAt }));
          onServerDraftChangeRef.current?.(lang, savedDraft);
          if (conflictsRef.current[lang]) {
            conflictsRef.current = { ...conflictsRef.current, [lang]: null };
            setConflicts((prev) => ({ ...prev, [lang]: null }));
          }

          // If a confirmed reset is waiting on this in-flight save, do not write pre-reset code
          // back to localStorage or schedule a follow-up PUT that would race with DELETE.
          if (resettingRef.current[lang]) {
            return true;
          }

          const userTypedMore = buffersRef.current[lang] !== codeToSave;
          if (userTypedMore) {
            persistLocal(lang, buffersRef.current[lang], savedDraft.revision, true);
            setPendingFlag(lang, true);
            rerunAfterFlightRef.current[lang] = true;
          } else {
            persistLocal(lang, savedDraft.sourceCode, savedDraft.revision, false);
            setPendingFlag(lang, false);
            setSaveStatuses((prev) => ({ ...prev, [lang]: "saved" }));
            setSaveErrors((prev) => ({ ...prev, [lang]: null }));
          }
          return true;
        } catch {
          if (!mountedRef.current || saveSeqRef.current[lang] !== seq) return false;
          const offline = typeof navigator !== "undefined" && !navigator.onLine;
          setIsOnline(!offline);
          setSaveStatuses((prev) => ({ ...prev, [lang]: offline ? "offline" : "failed" }));
          setSaveErrors((prev) => ({
            ...prev,
            [lang]: offline
              ? null
              : "Network error saving draft — changes are preserved locally and will retry.",
          }));
          setPendingFlag(lang, true);
          return false;
        } finally {
          clearTimeout(timeoutId);
          inFlightRef.current[lang] = false;
          delete inFlightPromiseRef.current[lang];
          if (
            mountedRef.current &&
            !resettingRef.current[lang] &&
            rerunAfterFlightRef.current[lang] &&
            isOnlineRef.current
          ) {
            rerunAfterFlightRef.current[lang] = false;
            void saveToServerRef.current?.(lang);
          }
        }
      })();

      inFlightPromiseRef.current[lang] = runPromise;
      return runPromise;
    },
    [matchId, persistLocal, problemSlug, setPendingFlag],
  );

  useEffect(() => {
    saveToServerRef.current = saveToServer;
  }, [saveToServer]);

  // Client mount: shared-browser privacy purge + localStorage <-> PostgreSQL reconciliation.
  useEffect(() => {
    mountedRef.current = true;
    const storage = safeLocalStorage();
    const onlineNow = typeof navigator === "undefined" ? true : navigator.onLine;
    isOnlineRef.current = onlineNow;

    if (storage) {
      purgeOtherUsersLocalDrafts(userId, storage);
    }

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || !mountedRef.current) return;
      setIsOnline(onlineNow);

      const langsToSync: ExecutionLanguage[] = [];
      const nextBuffers = { ...buffersRef.current };
      const nextRevs = { ...serverRevisionsRef.current };
      const nextStatuses: PerLanguageRecord<DraftSaveStatus> = {
        python: "idle",
        cpp: "idle",
        javascript: "idle",
      };
      const nextSavedAt: PerLanguageRecord<string | null> = {
        python: null,
        cpp: null,
        javascript: null,
      };
      const nextConflicts: PerLanguageRecord<DraftConflictState | null> = {
        python: null,
        cpp: null,
        javascript: null,
      };
      const nextPending: PerLanguageRecord<boolean> = {
        python: false,
        cpp: false,
        javascript: false,
      };

      let sawStorageUnavailable = !storage;

      for (const lang of supportedLanguagesRef.current) {
        const serverDraft = initialServerDraftsByLang.current[lang] ?? null;
        const localRes = readLocalDraft(userId, scopeKey, problemSlug, lang, storage);
        if (!localRes.ok) sawStorageUnavailable = true;
        const localDraft = localRes.ok ? localRes.draft : null;

        const reconciled = reconcileInitialDraft({
          language: lang,
          starterCode: starterCodeRef.current[lang] ?? "",
          serverDraft,
          localDraft,
          isOnline: onlineNow,
        });

        nextBuffers[lang] = reconciled.code;
        nextRevs[lang] = reconciled.serverRevision;
        nextStatuses[lang] = reconciled.saveStatus;
        nextSavedAt[lang] = reconciled.lastSavedAt;
        nextConflicts[lang] = reconciled.conflict;
        nextPending[lang] = reconciled.needsServerSync || reconciled.conflict !== null;

        if (reconciled.needsServerSync && onlineNow) {
          langsToSync.push(lang);
        }
      }

      buffersRef.current = nextBuffers;
      serverRevisionsRef.current = nextRevs;
      pendingSyncRef.current = nextPending;
      conflictsRef.current = nextConflicts;
      setBuffers(nextBuffers);
      setServerRevisions(nextRevs);
      setSaveStatuses(nextStatuses);
      setLastSavedAt(nextSavedAt);
      setConflicts(nextConflicts);
      setPendingSyncFlags(nextPending);

      if (sawStorageUnavailable) {
        setStorageWarning(
          "Browser local storage is unavailable — drafts will save to your account when online.",
        );
      }

      for (const lang of langsToSync) {
        void saveToServer(lang);
      }
    });

    return () => {
      cancelled = true;
      mountedRef.current = false;
      for (const lang of supportedLanguagesRef.current) {
        const timer = debounceTimersRef.current[lang];
        if (timer) clearTimeout(timer);
      }
      debounceTimersRef.current = {};
    };
  }, [problemSlug, saveToServer, scopeKey, userId]);

  // Online / offline listeners: automatically synchronize pending local drafts on reconnect.
  useEffect(() => {
    const onOffline = () => {
      setIsOnline(false);
      isOnlineRef.current = false;
      setSaveStatuses((prev) => {
        const next = { ...prev };
        for (const lang of supportedLanguagesRef.current) {
          if (pendingSyncRef.current[lang] && next[lang] !== "conflict") {
            next[lang] = "offline";
          }
        }
        return next;
      });
    };

    const onOnline = () => {
      setIsOnline(true);
      isOnlineRef.current = true;
      for (const lang of supportedLanguagesRef.current) {
        if (pendingSyncRef.current[lang] && !conflictsRef.current[lang]) {
          void saveToServer(lang);
        }
      }
    };

    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [saveToServer]);

  // Cross-tab synchronization via window `storage` events.
  useEffect(() => {
    const keyToLang = new Map<string, ExecutionLanguage>(
      supportedLanguages.map((lang) => [
        buildLocalDraftKey(userId, scopeKey, problemSlug, lang),
        lang,
      ]),
    );

    const onStorage = (event: StorageEvent) => {
      if (!event.key) return;
      const lang = keyToLang.get(event.key);
      if (!lang) return;

      const incoming = parseLocalDraftRecord(event.newValue);
      const decision = reconcileCrossTabDraft({
        language: lang,
        starterCode: starterCode[lang] ?? "",
        currentCode: buffersRef.current[lang],
        currentPendingSync: pendingSyncRef.current[lang],
        incoming,
      });

      if (decision.kind === "apply_remote") {
        buffersRef.current = { ...buffersRef.current, [lang]: decision.code };
        serverRevisionsRef.current = {
          ...serverRevisionsRef.current,
          [lang]: decision.serverRevision,
        };
        setBuffers((prev) => ({ ...prev, [lang]: decision.code }));
        setServerRevisions((prev) => ({ ...prev, [lang]: decision.serverRevision }));
        setLastSavedAt((prev) => ({ ...prev, [lang]: decision.savedAt }));
        setSaveStatuses((prev) => ({
          ...prev,
          [lang]: decision.serverRevision !== null ? "saved" : "idle",
        }));
        setConflicts((prev) => (prev[lang] ? { ...prev, [lang]: null } : prev));
        setPendingFlag(lang, false);
      } else if (decision.kind === "conflict") {
        setConflicts((prev) => ({ ...prev, [lang]: decision.conflict }));
        setSaveStatuses((prev) => ({ ...prev, [lang]: "conflict" }));
        setSaveErrors((prev) => ({
          ...prev,
          [lang]: "Another browser tab updated this draft. Choose which version to keep.",
        }));
      }
    };

    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [problemSlug, scopeKey, setPendingFlag, starterCode, supportedLanguages, userId]);

  // Pagehide best-effort flush: write synchronously to localStorage + keepalive PUT for pending drafts.
  useEffect(() => {
    const onPageHide = () => {
      for (const lang of supportedLanguages) {
        if (!pendingSyncRef.current[lang]) continue;
        const code = buffersRef.current[lang];
        const rev = serverRevisionsRef.current[lang];
        persistLocal(lang, code, rev, true);

        if (
          typeof navigator !== "undefined" &&
          navigator.onLine &&
          getUtf8ByteLength(code) <= EXECUTION_LIMITS.MAX_SOURCE_CODE_BYTES
        ) {
          try {
            void fetch("/api/drafts", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              keepalive: true,
              body: JSON.stringify({
                problemSlug,
                language: lang,
                matchId,
                sourceCode: code,
                expectedRevision: rev,
              }),
            });
          } catch {
            // Local draft is already saved synchronously above.
          }
        }
      }
    };

    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [matchId, persistLocal, problemSlug, supportedLanguages]);

  // Safe sign-out coordination: flush pending edits before sign-out; confirm if unsynced edits would be discarded.
  useEffect(() => {
    const onBeforeSignOut = (event: Event) => {
      const custom = event as CustomEvent<{ proceed?: () => void }>;
      const proceed = custom.detail?.proceed;
      const dirtyLangs = supportedLanguagesRef.current.filter(
        (lang) => pendingSyncRef.current[lang] || conflictsRef.current[lang] !== null,
      );
      if (dirtyLangs.length === 0 || !proceed) return;

      // Cancel immediate sign-out so we can try flushing cleanly first.
      event.preventDefault();

      void (async () => {
        let allSynced = true;
        for (const lang of dirtyLangs) {
          if (conflictsRef.current[lang]) {
            allSynced = false;
            continue;
          }
          const ok = await saveToServer(lang);
          if (!ok) allSynced = false;
        }
        if (allSynced) {
          clearAllLocalDrafts(safeLocalStorage());
          proceed();
        } else {
          signOutProceedRef.current = proceed;
          setPendingSignOutPrompt(true);
        }
      })();
    };

    const onSignedOut = () => {
      clearAllLocalDrafts(safeLocalStorage());
    };

    window.addEventListener("outcode:before-sign-out", onBeforeSignOut);
    window.addEventListener("outcode:signed-out", onSignedOut);
    return () => {
      window.removeEventListener("outcode:before-sign-out", onBeforeSignOut);
      window.removeEventListener("outcode:signed-out", onSignedOut);
    };
  }, [saveToServer]);

  const updateBuffer = useCallback(
    (lang: ExecutionLanguage, nextCode: string) => {
      buffersRef.current = { ...buffersRef.current, [lang]: nextCode };
      setBuffers((prev) => ({ ...prev, [lang]: nextCode }));
      setPendingFlag(lang, true);

      // Persist immediately to localStorage for refresh/crash recovery.
      persistLocal(lang, nextCode, serverRevisionsRef.current[lang], true);

      // Clear any previous debounce timer for this language.
      const existingTimer = debounceTimersRef.current[lang];
      if (existingTimer) clearTimeout(existingTimer);

      // If a conflict is currently open, let the user explicitly resolve it rather than auto-retrying.
      if (conflictsRef.current[lang]) return;

      const onlineNow = typeof navigator === "undefined" ? true : navigator.onLine;
      if (!onlineNow) {
        setIsOnline(false);
        setSaveStatuses((prev) => ({ ...prev, [lang]: "offline" }));
        return;
      }

      setSaveStatuses((prev) => ({ ...prev, [lang]: "saving" }));
      debounceTimersRef.current[lang] = setTimeout(() => {
        delete debounceTimersRef.current[lang];
        void saveToServer(lang);
      }, AUTOSAVE_DEBOUNCE_MS);
    },
    [persistLocal, saveToServer, setPendingFlag],
  );

  const saveNow = useCallback(
    async (lang: ExecutionLanguage, options?: { forceOverwrite?: boolean }) => {
      const existingTimer = debounceTimersRef.current[lang];
      if (existingTimer) {
        clearTimeout(existingTimer);
        delete debounceTimersRef.current[lang];
      }
      return saveToServer(lang, options);
    },
    [saveToServer],
  );

  const resetDraft = useCallback(
    async (
      lang: ExecutionLanguage,
      options?: { force?: boolean },
    ): Promise<{ ok: boolean; conflict?: boolean }> => {
      if (resettingRef.current[lang]) {
        return { ok: false };
      }

      const existingTimer = debounceTimersRef.current[lang];
      if (existingTimer) {
        clearTimeout(existingTimer);
        delete debounceTimersRef.current[lang];
      }

      // Mark reset in progress BEFORE awaiting any in-flight PUT so the completing PUT
      // updates serverRevisionsRef cleanly without scheduling a competing follow-up PUT.
      resettingRef.current[lang] = true;
      rerunAfterFlightRef.current[lang] = false;

      try {
        const inFlight = inFlightPromiseRef.current[lang];
        if (inFlight) {
          await inFlight.catch(() => false);
        }
        if (!mountedRef.current) return { ok: false };

        const starter = starterCodeRef.current[lang] ?? "";
        const expectedRevision = serverRevisionsRef.current[lang];
        const onlineNow = typeof navigator === "undefined" ? true : navigator.onLine;

        // Always bump saveSeq to discard any stale response.
        saveSeqRef.current[lang] += 1;

        if (onlineNow) {
          inFlightRef.current[lang] = true;
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), SAVE_REQUEST_TIMEOUT_MS);
          try {
            const res = await fetch("/api/drafts", {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              cache: "no-store",
              signal: controller.signal,
              body: JSON.stringify({
                problemSlug,
                language: lang,
                matchId,
                expectedRevision: expectedRevision ?? 0,
                ...(options?.force ? { force: true } : {}),
              }),
            });
            if (!mountedRef.current) return { ok: false };
            const data = (await res.json().catch(() => ({}))) as {
              status?: string;
              serverDraft?: CodeDraftSnapshot | null;
            };
            if (res.status === 409 && data.status === "conflict" && data.serverDraft) {
              const conflictObj: DraftConflictState = {
                language: lang,
                localCode: buffersRef.current[lang],
                localUpdatedAtMs: Date.now(),
                serverCode: data.serverDraft.sourceCode,
                serverRevision: data.serverDraft.revision,
                serverUpdatedAt: data.serverDraft.updatedAt,
                reason: "server_conflict",
              };
              conflictsRef.current = { ...conflictsRef.current, [lang]: conflictObj };
              setConflicts((prev) => ({ ...prev, [lang]: conflictObj }));
              setSaveStatuses((prev) => ({ ...prev, [lang]: "conflict" }));
              setSaveErrors((prev) => ({
                ...prev,
                [lang]:
                  "Another tab saved a newer draft before reset. Choose whether to load it or overwrite.",
              }));
              return { ok: false, conflict: true };
            }
            if (!res.ok && res.status !== 404) {
              setSaveStatuses((prev) => ({ ...prev, [lang]: "failed" }));
              setSaveErrors((prev) => ({
                ...prev,
                [lang]: "Reset applied locally, but server cleanup failed. Retry when online.",
              }));
              buffersRef.current = { ...buffersRef.current, [lang]: starter };
              setBuffers((prev) => ({ ...prev, [lang]: starter }));
              persistLocal(lang, starter, expectedRevision, true);
              setPendingFlag(lang, true);
              return { ok: false };
            }
          } catch {
            if (!mountedRef.current) return { ok: false };
            buffersRef.current = { ...buffersRef.current, [lang]: starter };
            setBuffers((prev) => ({ ...prev, [lang]: starter }));
            persistLocal(lang, starter, expectedRevision, true);
            setPendingFlag(lang, true);
            setSaveStatuses((prev) => ({ ...prev, [lang]: "offline" }));
            return { ok: false };
          } finally {
            clearTimeout(timeoutId);
            inFlightRef.current[lang] = false;
          }
        } else if (expectedRevision !== null) {
          buffersRef.current = { ...buffersRef.current, [lang]: starter };
          setBuffers((prev) => ({ ...prev, [lang]: starter }));
          persistLocal(lang, starter, expectedRevision, true);
          setPendingFlag(lang, true);
          setSaveStatuses((prev) => ({ ...prev, [lang]: "offline" }));
          return { ok: true };
        }

        removeLocalDraft(userId, scopeKey, problemSlug, lang, safeLocalStorage());
        buffersRef.current = { ...buffersRef.current, [lang]: starter };
        serverRevisionsRef.current = { ...serverRevisionsRef.current, [lang]: null };
        conflictsRef.current = { ...conflictsRef.current, [lang]: null };
        setBuffers((prev) => ({ ...prev, [lang]: starter }));
        setServerRevisions((prev) => ({ ...prev, [lang]: null }));
        setLastSavedAt((prev) => ({ ...prev, [lang]: null }));
        setSaveStatuses((prev) => ({ ...prev, [lang]: "idle" }));
        setSaveErrors((prev) => ({ ...prev, [lang]: null }));
        setConflicts((prev) => ({ ...prev, [lang]: null }));
        setPendingFlag(lang, false);
        onServerDraftChangeRef.current?.(lang, null);
        return { ok: true };
      } finally {
        resettingRef.current[lang] = false;
      }
    },
    [matchId, persistLocal, problemSlug, scopeKey, setPendingFlag, userId],
  );

  const resolveConflictKeepLocal = useCallback(
    async (lang: ExecutionLanguage) => {
      const ok = await saveNow(lang, { forceOverwrite: true });
      if (ok) {
        setConflicts((prev) => ({ ...prev, [lang]: null }));
      }
    },
    [saveNow],
  );

  const resolveConflictLoadServer = useCallback(
    (lang: ExecutionLanguage) => {
      const conflict = conflicts[lang];
      if (!conflict) return;
      saveSeqRef.current[lang] += 1;
      buffersRef.current = { ...buffersRef.current, [lang]: conflict.serverCode };
      serverRevisionsRef.current = {
        ...serverRevisionsRef.current,
        [lang]: conflict.serverRevision,
      };
      setBuffers((prev) => ({ ...prev, [lang]: conflict.serverCode }));
      setServerRevisions((prev) => ({ ...prev, [lang]: conflict.serverRevision }));
      setLastSavedAt((prev) => ({ ...prev, [lang]: conflict.serverUpdatedAt }));
      setSaveStatuses((prev) => ({
        ...prev,
        [lang]: conflict.serverRevision !== null ? "saved" : "idle",
      }));
      setSaveErrors((prev) => ({ ...prev, [lang]: null }));
      setConflicts((prev) => ({ ...prev, [lang]: null }));
      setPendingFlag(lang, false);

      if (conflict.serverRevision !== null) {
        persistLocal(lang, conflict.serverCode, conflict.serverRevision, false);
      } else {
        removeLocalDraft(userId, scopeKey, problemSlug, lang, safeLocalStorage());
      }
    },
    [conflicts, persistLocal, problemSlug, scopeKey, setPendingFlag, userId],
  );

  const cancelPendingSignOut = useCallback(() => {
    signOutProceedRef.current = null;
    setPendingSignOutPrompt(false);
  }, []);

  const confirmSignOutDiscardUnsaved = useCallback(() => {
    const proceed = signOutProceedRef.current;
    signOutProceedRef.current = null;
    setPendingSignOutPrompt(false);
    clearAllLocalDrafts(safeLocalStorage());
    proceed?.();
  }, []);

  const hasUnsyncedEdits = supportedLanguages.some(
    (lang) => pendingSyncFlags[lang] || conflicts[lang] !== null,
  );

  return {
    buffers,
    serverRevisions,
    saveStatuses,
    lastSavedAt,
    saveErrors,
    conflicts,
    storageWarning,
    isOnline,
    hasUnsyncedEdits,
    pendingSignOutPrompt,
    updateBuffer,
    saveNow,
    resetDraft,
    resolveConflictKeepLocal,
    resolveConflictLoadServer,
    cancelPendingSignOut,
    confirmSignOutDiscardUnsaved,
  };
}
