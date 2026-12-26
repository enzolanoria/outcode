"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudOff,
  Code2,
  Copy,
  Cpu,
  Focus,
  History,
  Info,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  PanelBottomClose,
  PanelBottomOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sun,
  TerminalSquare,
  WifiOff,
} from "lucide-react";
import { SignOutButton } from "@/components/account/sign-out-button";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/primitives";
import { copyTextWithFallback } from "@/lib/clipboard";
import { toggleChromaticTheme } from "@/lib/theme/chromatic-shift";
import {
  BROWSER_NOTE,
  BROWSER_LABELS,
  EXECUTION_LIMITS,
  LANGUAGE_EXECUTION_SPECS,
  type CodeDraftSnapshot,
  type ExecutionAvailabilityInfo,
  type ExecutionLanguage,
  type ProblemPublicDetail,
  type SubmissionListItem,
  type SubmissionSnapshot,
} from "@/config/execution";
import type { BrowserRunner, BrowserResult } from "@/lib/execution/browser-runner";
import { CompletionStatusBadge } from "./practice-badges";
import { BrowserResults } from "./browser-results";
import { useCodeDrafts } from "@/hooks/use-code-drafts";
import { extractSubmissionDiagnostics, type EditorDiagnostic } from "@/lib/execution/diagnostics";
import {
  exitBrowserFullscreen,
  isNativeFullscreenSupported,
  requestBrowserFullscreen,
} from "@/lib/execution/fullscreen";
import {
  createSubmissionRealtimeClient,
  isTerminalSubmissionStatus,
  type SubmissionFetchResult,
  type SubmissionSyncTransportMode,
  type UserTicketFetchResult,
} from "@/lib/execution/realtime-client";
import {
  clampEditorHeightPct,
  clampFontSize,
  clampLeftWidthPct,
  DEFAULT_EDITOR_PREFERENCES,
  DEFAULT_WORKBENCH_LAYOUT,
  EDITOR_PREFERENCES_KEY,
  isBufferDirty,
  loadEditorPreferences,
  loadWorkbenchLayout,
  MAX_EDITOR_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
  saveEditorPreferences,
  saveWorkbenchLayout,
  WORKBENCH_LAYOUT_KEY,
  type EditorPreferences,
  type WorkbenchLayoutPreferences,
} from "@/lib/execution/workbench-state";
import type { MonacoRevealLocation } from "./monaco-code-editor";
import { OutputDiffView } from "./output-diff-view";
import { DifficultyBadge, SimulatedBadge, SubmissionVerdictBadge } from "./practice-badges";
import { ProblemStatement } from "./problem-statement";

const MonacoCodeEditor = dynamic(() => import("./monaco-code-editor"), {
  ssr: false,
  loading: () => (
    <div className="practice-editor-loading" role="status">
      Loading code editor…
    </div>
  ),
});

type MobilePaneTab = "problem" | "editor" | "results";
type OutputSubTab = "cases" | "results" | "history";

function formatMemory(memoryKb: number | null): string {
  if (memoryKb === null) return "—";
  if (memoryKb >= 1024) return `${(memoryKb / 1024).toFixed(1)} MB`;
  return `${memoryKb} KB`;
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function snapshotToListItem(snapshot: SubmissionSnapshot): SubmissionListItem {
  return {
    id: snapshot.id,
    problemId: snapshot.problemId,
    problemSlug: snapshot.problemSlug,
    problemTitle: snapshot.problemTitle,
    problemVersion: snapshot.problemVersion,
    kind: snapshot.kind,
    language: snapshot.language,
    status: snapshot.status,
    verdict: snapshot.verdict,
    statusSeq: snapshot.statusSeq,
    executionMode: snapshot.executionMode,
    isSimulated: snapshot.isSimulated,
    passedCount: snapshot.passedCount,
    totalCount: snapshot.totalCount,
    hiddenSummary: snapshot.hiddenSummary,
    runtimeMs: snapshot.runtimeMs,
    memoryKb: snapshot.memoryKb,
    createdAt: snapshot.createdAt,
    completedAt: snapshot.completedAt,
  };
}

const PREFS_LISTENERS = new Set<() => void>();
let cachedPrefsRaw: string | null = null;
let cachedPrefsValue: EditorPreferences = DEFAULT_EDITOR_PREFERENCES;

function subscribeEditorPreferences(listener: () => void) {
  PREFS_LISTENERS.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    PREFS_LISTENERS.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function getClientEditorPreferencesSnapshot(): EditorPreferences {
  try {
    const raw = window.localStorage.getItem(EDITOR_PREFERENCES_KEY);
    if (raw === cachedPrefsRaw) return cachedPrefsValue;
    cachedPrefsRaw = raw;
    cachedPrefsValue = loadEditorPreferences(window.localStorage);
    return cachedPrefsValue;
  } catch {
    return DEFAULT_EDITOR_PREFERENCES;
  }
}

function getServerEditorPreferencesSnapshot(): EditorPreferences {
  return DEFAULT_EDITOR_PREFERENCES;
}

const LAYOUT_LISTENERS = new Set<() => void>();
let cachedLayoutRaw: string | null = null;
let cachedLayoutValue: WorkbenchLayoutPreferences = DEFAULT_WORKBENCH_LAYOUT;

function subscribeWorkbenchLayout(listener: () => void) {
  LAYOUT_LISTENERS.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    LAYOUT_LISTENERS.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function getClientWorkbenchLayoutSnapshot(): WorkbenchLayoutPreferences {
  try {
    const raw = window.localStorage.getItem(WORKBENCH_LAYOUT_KEY);
    if (raw === cachedLayoutRaw) return cachedLayoutValue;
    cachedLayoutRaw = raw;
    cachedLayoutValue = loadWorkbenchLayout(window.localStorage);
    return cachedLayoutValue;
  } catch {
    return DEFAULT_WORKBENCH_LAYOUT;
  }
}

function getServerWorkbenchLayoutSnapshot(): WorkbenchLayoutPreferences {
  return DEFAULT_WORKBENCH_LAYOUT;
}

function subscribeNativeFullscreen(listener: () => void) {
  document.addEventListener("fullscreenchange", listener);
  return () => document.removeEventListener("fullscreenchange", listener);
}

function getClientNativeFullscreenSnapshot(): boolean {
  return Boolean(document.fullscreenElement);
}

function getServerNativeFullscreenSnapshot(): boolean {
  return false;
}

export function PracticeWorkbench({
  userId,
  problem,
  initialLanguage,
  initialDrafts,
  initialSubmissions,
  initialChecks,
  executionAvailability,
}: {
  userId: string;
  problem: ProblemPublicDetail;
  initialLanguage: ExecutionLanguage;
  initialDrafts: CodeDraftSnapshot[];
  initialSubmissions: SubmissionListItem[];
  initialChecks: { language: string; publicPassed: number; publicTotal: number }[];
  executionAvailability: ExecutionAvailabilityInfo;
}) {
  const [language, setLanguage] = useState<ExecutionLanguage>(initialLanguage);
  const drafts = useCodeDrafts({
    userId,
    problemSlug: problem.slug,
    matchId: null,
    supportedLanguages: problem.supportedLanguages,
    starterCode: problem.starterCode,
    initialDrafts,
  });
  const { buffers } = drafts;
  const preferences = useSyncExternalStore(
    subscribeEditorPreferences,
    getClientEditorPreferencesSnapshot,
    getServerEditorPreferencesSnapshot,
  );
  const layout = useSyncExternalStore(
    subscribeWorkbenchLayout,
    getClientWorkbenchLayoutSnapshot,
    getServerWorkbenchLayoutSnapshot,
  );
  const isNativeFullscreen = useSyncExternalStore(
    subscribeNativeFullscreen,
    getClientNativeFullscreenSnapshot,
    getServerNativeFullscreenSnapshot,
  );

  // Separate editor-only focus mode (collapses both Description & Output panels without
  // overwriting the user's saved layout preferences).
  const [editorFocusMode, setEditorFocusMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [execInfoOpen, setExecInfoOpen] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const [restoreSnapshotConfirm, setRestoreSnapshotConfirm] = useState<{
    language: ExecutionLanguage;
    sourceCode: string;
  } | null>(null);
  const [copiedSnapshotId, setCopiedSnapshotId] = useState<string | null>(null);
  const [snapshotExpanded, setSnapshotExpanded] = useState(false);
  const [revealLocation, setRevealLocation] = useState<MonacoRevealLocation | null>(null);

  // Mobile/tablet active pane & output panel tab.
  const [mobilePane, setMobilePane] = useState<MobilePaneTab>("editor");
  const [outputTab, setOutputTab] = useState<OutputSubTab>("cases");

  // Public test case selection vs. custom input mode.
  const [selectedCaseIndex, setSelectedCaseIndex] = useState<number>(0);
  const [useCustomInput, setUseCustomInput] = useState(false);
  const [customInput, setCustomInput] = useState(problem.publicTestCases[0]?.input ?? "");

  const browser = executionAvailability.mode === "browser";
  const [checks, setChecks] = useState(initialChecks);
  const runner = useRef<BrowserRunner | null>(null);
  const [browserResult, setBrowserResult] = useState<BrowserResult | null>(null);
  const [progress, setProgress] = useState("");
  useEffect(
    () => () => {
      runner.current?.dispose();
      runner.current = null;
    },
    [],
  );

  // Submission execution & realtime state.
  const [submissions, setSubmissions] = useState<SubmissionListItem[]>(initialSubmissions);
  const [activeSubmission, setActiveSubmission] = useState<SubmissionSnapshot | null>(null);
  const [pendingAction, setPendingAction] = useState<"run" | "submit" | null>(null);
  const [loadingSubmissionId, setLoadingSubmissionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [transportMode, setTransportMode] = useState<SubmissionSyncTransportMode | null>(null);

  const workbenchGridRef = useRef<HTMLDivElement>(null);
  const rightColumnRef = useRef<HTMLDivElement>(null);
  const settingsWrapRef = useRef<HTMLDivElement>(null);
  const execStatusWrapRef = useRef<HTMLDivElement>(null);
  const realtimeClientRef = useRef<ReturnType<typeof createSubmissionRealtimeClient> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const buffersRef = useRef(buffers);
  const languageRef = useRef(language);
  const layoutRef = useRef(layout);

  useEffect(() => {
    buffersRef.current = buffers;
  }, [buffers]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    layoutRef.current = layout;
  }, [layout]);

  useEffect(() => {
    return () => {
      realtimeClientRef.current?.stop();
      realtimeClientRef.current = null;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Close popovers on outside click and support Escape for popovers & editor focus mode.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (
        settingsOpen &&
        event.target instanceof Node &&
        !settingsWrapRef.current?.contains(event.target)
      ) {
        setSettingsOpen(false);
      }
      if (
        execInfoOpen &&
        event.target instanceof Node &&
        !execStatusWrapRef.current?.contains(event.target)
      ) {
        setExecInfoOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector("dialog[open]")) return;
      if (settingsOpen) {
        setSettingsOpen(false);
        return;
      }
      if (execInfoOpen) {
        setExecInfoOpen(false);
        return;
      }
      if (editorFocusMode && !document.fullscreenElement) {
        setEditorFocusMode(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [editorFocusMode, execInfoOpen, settingsOpen]);

  const effectiveDescCollapsed = editorFocusMode || layout.descriptionCollapsed;
  const effectiveOutputCollapsed = editorFocusMode || layout.outputCollapsed;

  const currentCode = buffers[language];
  const currentSaveStatus = drafts.saveStatuses[language];
  const currentLastSavedAt = drafts.lastSavedAt[language];
  const currentSaveError = drafts.saveErrors[language];
  const currentConflict = drafts.conflicts[language];
  const currentRevision = drafts.serverRevisions[language];

  const dirty = useMemo(
    () => isBufferDirty(buffers, problem.starterCode, language),
    [buffers, problem.starterCode, language],
  );
  const diagnostics = useMemo(
    () => extractSubmissionDiagnostics(activeSubmission, language),
    [activeSubmission, language],
  );
  const activeExecutionInFlight =
    pendingAction !== null ||
    (activeSubmission !== null && !isTerminalSubmissionStatus(activeSubmission.status));

  function updatePreferences(patch: Partial<EditorPreferences>) {
    const next: EditorPreferences = {
      ...preferences,
      ...patch,
      fontSize: patch.fontSize !== undefined ? clampFontSize(patch.fontSize) : preferences.fontSize,
    };
    cachedPrefsValue = next;
    cachedPrefsRaw = JSON.stringify(next);
    saveEditorPreferences(next, window.localStorage);
    for (const listener of PREFS_LISTENERS) {
      listener();
    }
  }

  const updateLayout = useCallback((patch: Partial<WorkbenchLayoutPreferences>) => {
    const prev = layoutRef.current;
    const next: WorkbenchLayoutPreferences = {
      leftWidthPct:
        patch.leftWidthPct !== undefined
          ? clampLeftWidthPct(patch.leftWidthPct)
          : prev.leftWidthPct,
      editorHeightPct:
        patch.editorHeightPct !== undefined
          ? clampEditorHeightPct(patch.editorHeightPct)
          : prev.editorHeightPct,
      descriptionCollapsed:
        patch.descriptionCollapsed !== undefined
          ? patch.descriptionCollapsed
          : prev.descriptionCollapsed,
      outputCollapsed:
        patch.outputCollapsed !== undefined ? patch.outputCollapsed : prev.outputCollapsed,
    };
    cachedLayoutValue = next;
    cachedLayoutRaw = JSON.stringify(next);
    saveWorkbenchLayout(next, window.localStorage);
    for (const listener of LAYOUT_LISTENERS) {
      listener();
    }
  }, []);

  function toggleTheme() {
    toggleChromaticTheme();
  }

  async function handleToggleNativeFullscreen() {
    if (document.fullscreenElement) {
      await exitBrowserFullscreen();
    } else if (isNativeFullscreenSupported()) {
      await requestBrowserFullscreen();
    }
  }

  function handleToggleDescriptionPanel() {
    if (editorFocusMode) {
      setEditorFocusMode(false);
      updateLayout({ descriptionCollapsed: false });
      return;
    }
    updateLayout({ descriptionCollapsed: !layout.descriptionCollapsed });
  }

  function handleToggleOutputPanel() {
    if (editorFocusMode) {
      setEditorFocusMode(false);
      updateLayout({ outputCollapsed: false });
      return;
    }
    updateLayout({ outputCollapsed: !layout.outputCollapsed });
  }

  function handleOpenOutputTab(tab: OutputSubTab) {
    setOutputTab(tab);
    if (editorFocusMode) setEditorFocusMode(false);
    if (layout.outputCollapsed) updateLayout({ outputCollapsed: false });
  }

  function handleLanguageChange(nextLanguage: ExecutionLanguage) {
    if (nextLanguage === language) return;
    setLanguage(nextLanguage);
  }

  const { updateBuffer } = drafts;
  const handleCodeChange = useCallback(
    (nextValue: string) => {
      updateBuffer(languageRef.current, nextValue);
    },
    [updateBuffer],
  );

  async function handleConfirmReset() {
    setResetPending(true);
    await drafts.resetDraft(language);
    setResetPending(false);
    setResetDialogOpen(false);
  }

  function handleJumpToDiagnostic(diag: EditorDiagnostic) {
    setMobilePane("editor");
    setRevealLocation((prev) => ({
      line: diag.line,
      column: diag.column,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
  }

  async function handleCopySubmissionSnapshot(submission: SubmissionSnapshot) {
    const copied = await copyTextWithFallback(submission.sourceCode);
    if (!copied) return;
    setCopiedSnapshotId(submission.id);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopiedSnapshotId((prev) => (prev === submission.id ? null : prev));
    }, 2000);
  }

  function handleRequestLoadSnapshot(submission: SubmissionSnapshot) {
    if (!problem.supportedLanguages.includes(submission.language)) return;
    if (buffers[submission.language] === submission.sourceCode) {
      setLanguage(submission.language);
      setMobilePane("editor");
      return;
    }
    setRestoreSnapshotConfirm({
      language: submission.language,
      sourceCode: submission.sourceCode,
    });
  }

  function handleConfirmLoadSnapshot() {
    if (!restoreSnapshotConfirm) return;
    setLanguage(restoreSnapshotConfirm.language);
    drafts.updateBuffer(restoreSnapshotConfirm.language, restoreSnapshotConfirm.sourceCode);
    setRestoreSnapshotConfirm(null);
    setMobilePane("editor");
  }

  const upsertSubmissionHistory = useCallback((snapshot: SubmissionSnapshot) => {
    const item = snapshotToListItem(snapshot);
    setSubmissions((prev) => {
      const idx = prev.findIndex((existing) => existing.id === item.id);
      if (idx === -1) return [item, ...prev].slice(0, 30);
      const next = [...prev];
      next[idx] = item;
      return next;
    });
  }, []);

  const fetchSubmissionById = useCallback(async (id: string): Promise<SubmissionFetchResult> => {
    try {
      const res = await fetch(`/api/submissions/${encodeURIComponent(id)}`, {
        method: "GET",
        cache: "no-store",
      });
      if (res.status === 401) return { kind: "unauthorized" };
      if (res.status === 404) return { kind: "not_found" };
      if (!res.ok) return { kind: "transient_error" };
      const data = (await res.json()) as { status?: string; submission?: SubmissionSnapshot };
      if (data.status === "ok" && data.submission) {
        return { kind: "ok", submission: data.submission };
      }
      return { kind: "transient_error" };
    } catch {
      return { kind: "transient_error" };
    }
  }, []);

  const fetchUserTicket = useCallback(async (): Promise<UserTicketFetchResult> => {
    try {
      const res = await fetch("/api/realtime/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ scope: "user" }),
      });
      if (res.status === 401) return { kind: "unauthorized" };
      if (res.status === 503 || res.status === 429) return { kind: "unavailable" };
      if (!res.ok) return { kind: "transient_error" };
      const data = (await res.json()) as {
        status?: string;
        token?: string;
        url?: string;
        userId?: string;
      };
      if (data.status === "ok" && data.token && data.url && data.userId) {
        return { kind: "ok", token: data.token, url: data.url, userId: data.userId };
      }
      return { kind: "unavailable" };
    } catch {
      return { kind: "transient_error" };
    }
  }, []);

  const trackSubmissionLive = useCallback(
    (initialSnapshot: SubmissionSnapshot) => {
      realtimeClientRef.current?.stop();
      realtimeClientRef.current = null;

      if (isTerminalSubmissionStatus(initialSnapshot.status)) {
        setTransportMode(null);
        return;
      }

      const client = createSubmissionRealtimeClient({
        submissionId: initialSnapshot.id,
        initialSnapshot,
        fetchUserTicket,
        fetchSubmission: fetchSubmissionById,
        onSnapshot(snapshot) {
          setActiveSubmission(snapshot);
          upsertSubmissionHistory(snapshot);
          if (isTerminalSubmissionStatus(snapshot.status)) {
            setTransportMode(null);
          }
        },
        onTransportChange(mode) {
          setTransportMode(mode);
        },
        onUnauthorized() {
          setActionError("Your session expired. Sign in again to continue.");
          setTransportMode(null);
        },
      });
      realtimeClientRef.current = client;
      client.start();
    },
    [fetchSubmissionById, fetchUserTicket, upsertSubmissionHistory],
  );

  const executeCode = useCallback(
    async (kind: "run" | "submit") => {
      if (!executionAvailability.enabled) {
        setActionError(executionAvailability.message);
        setOutputTab("results");
        setMobilePane("results");
        if (editorFocusMode) setEditorFocusMode(false);
        if (layoutRef.current.outputCollapsed) updateLayout({ outputCollapsed: false });
        return;
      }
      if (activeExecutionInFlight) return;

      const activeLang = languageRef.current;
      const sourceCode = buffersRef.current[activeLang];
      if (!sourceCode.trim()) {
        setActionError("Write some code before running or submitting.");
        setOutputTab("results");
        setMobilePane("results");
        if (editorFocusMode) setEditorFocusMode(false);
        if (layoutRef.current.outputCollapsed) updateLayout({ outputCollapsed: false });
        return;
      }

      setActionError(null);
      setPendingAction(kind);
      setOutputTab("results");
      setMobilePane("results");
      if (editorFocusMode) setEditorFocusMode(false);
      if (layoutRef.current.outputCollapsed) updateLayout({ outputCollapsed: false });

      if (browser) {
        setActiveSubmission(null);
        setBrowserResult(null);
        setProgress("Starting browser sandbox…");
        try {
          const { BrowserRunner } = await import("@/lib/execution/browser-runner");
          runner.current ??= new BrowserRunner();
          const result = await runner.current.run(
            problem,
            activeLang,
            sourceCode,
            kind === "submit" ? null : useCustomInput ? customInput : selectedCaseIndex,
            setProgress,
          );
          setBrowserResult(result);
          setProgress(result.check ? "Saving check…" : "");
          if (result.check) {
            const response = await fetch("/api/practice/browser-check", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                problemSlug: problem.slug,
                language: activeLang,
                publicPassed: result.passed,
              }),
              signal: AbortSignal.timeout(15000),
            });
            const data = await response.json();
            const saved =
              response.ok && data.status === "saved" && data.check?.publicTotal === result.total;
            if (saved)
              setChecks((prev) => [data.check, ...prev.filter((c) => c.language !== activeLang)]);
            setProgress(
              saved
                ? "Check saved"
                : response.status === 429
                  ? "Not saved · Try again in a minute"
                  : "Check not saved · Refresh and try again",
            );
          }
        } catch {
          setProgress("");
          setActionError(
            "Could not finish the browser run or save the check. Check your connection, input size and available browser memory.",
          );
        } finally {
          setPendingAction(null);
        }
        return;
      }
      try {
        const clientRequestId =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `req-${Date.now()}`;

        const res = await fetch("/api/submissions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            problemSlug: problem.slug,
            language: activeLang,
            kind,
            sourceCode,
            ...(kind === "run" && useCustomInput ? { customInput } : {}),
            clientRequestId,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          status?: string;
          error?: string;
          submission?: SubmissionSnapshot;
        };

        if (res.status === 401) {
          setActionError("Your session expired. Sign in again to run or submit code.");
          return;
        }
        if (!res.ok || data.status !== "ok" || !data.submission) {
          setActionError(data.error ?? "Could not start execution. Please try again.");
          return;
        }

        setActiveSubmission(data.submission);
        upsertSubmissionHistory(data.submission);
        trackSubmissionLive(data.submission);
      } catch {
        setActionError("Network error while contacting the execution service.");
      } finally {
        setPendingAction(null);
      }
    },
    [
      activeExecutionInFlight,
      customInput,
      editorFocusMode,
      executionAvailability,
      problem,
      browser,
      selectedCaseIndex,
      trackSubmissionLive,
      updateLayout,
      upsertSubmissionHistory,
      useCustomInput,
    ],
  );

  async function handleInspectSubmission(id: string) {
    setLoadingSubmissionId(id);
    setActionError(null);
    const result = await fetchSubmissionById(id);
    setLoadingSubmissionId(null);
    if (result.kind === "ok") {
      setActiveSubmission(result.submission);
      upsertSubmissionHistory(result.submission);
      setOutputTab("results");
      setMobilePane("results");
      if (editorFocusMode) setEditorFocusMode(false);
      if (layout.outputCollapsed) updateLayout({ outputCollapsed: false });
      if (!isTerminalSubmissionStatus(result.submission.status)) {
        trackSubmissionLive(result.submission);
      }
    } else if (result.kind === "unauthorized") {
      setActionError("Your session expired. Sign in again to view submission details.");
    } else {
      setActionError("Could not load submission details.");
    }
  }

  function startHorizontalResize(event: React.PointerEvent<HTMLDivElement>) {
    const container = workbenchGridRef.current;
    if (!container) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const rect = container.getBoundingClientRect();

    const onMove = (moveEvent: PointerEvent) => {
      if (rect.width <= 0) return;
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      updateLayout({ leftWidthPct: pct });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function startVerticalResize(event: React.PointerEvent<HTMLDivElement>) {
    const container = rightColumnRef.current;
    if (!container) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const rect = container.getBoundingClientRect();

    const onMove = (moveEvent: PointerEvent) => {
      if (rect.height <= 0) return;
      const pct = ((moveEvent.clientY - rect.top) / rect.height) * 100;
      updateLayout({ editorHeightPct: pct });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  const customInputBytes = useMemo(
    () => new TextEncoder().encode(customInput).length,
    [customInput],
  );

  return (
    <div
      className="practice-workbench"
      data-mobile-pane={mobilePane}
      data-desc-collapsed={effectiveDescCollapsed ? "true" : "false"}
      data-output-collapsed={effectiveOutputCollapsed ? "true" : "false"}
      data-focus-mode={editorFocusMode ? "true" : "false"}
      data-native-fullscreen={isNativeFullscreen ? "true" : "false"}
    >
      <div role="banner" className="practice-ws-header">
        <div className="practice-ws-left">
          <Link
            href="/practice"
            className="practice-ws-back"
            aria-label="Back to Practice"
            onClick={() => {
              void exitBrowserFullscreen();
            }}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Practice</span>
          </Link>

          <span className="practice-wb-divider" aria-hidden="true" />

          <h1 className="practice-ws-title" title={problem.title}>
            {problem.title}
          </h1>
          <DifficultyBadge difficulty={problem.difficulty} />

          <div
            className="practice-ws-panel-toggles practice-desktop-only"
            role="group"
            aria-label="Workspace panels"
          >
            <button
              type="button"
              className="practice-ws-icon-btn"
              aria-pressed={!effectiveDescCollapsed}
              aria-label={
                effectiveDescCollapsed ? "Show description panel" : "Hide description panel"
              }
              title={effectiveDescCollapsed ? "Show description" : "Hide description"}
              onClick={handleToggleDescriptionPanel}
            >
              {effectiveDescCollapsed ? (
                <PanelLeftOpen size={15} aria-hidden="true" />
              ) : (
                <PanelLeftClose size={15} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className="practice-ws-icon-btn"
              aria-pressed={!effectiveOutputCollapsed}
              aria-label={effectiveOutputCollapsed ? "Show results panel" : "Hide results panel"}
              title={
                effectiveOutputCollapsed ? "Show test cases & results" : "Hide test cases & results"
              }
              onClick={handleToggleOutputPanel}
            >
              {effectiveOutputCollapsed ? (
                <PanelBottomOpen size={15} aria-hidden="true" />
              ) : (
                <PanelBottomClose size={15} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <div className="practice-ws-right">
          <label className="practice-ws-lang">
            <span className="sr-only">Programming language</span>
            <select
              aria-label="Programming language"
              value={language}
              disabled={
                problem.supportedLanguages.length <= 1 || (browser && activeExecutionInFlight)
              }
              onChange={(e) => handleLanguageChange(e.target.value as ExecutionLanguage)}
            >
              {problem.supportedLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {browser ? BROWSER_LABELS[lang] : LANGUAGE_EXECUTION_SPECS[lang].label}
                </option>
              ))}
            </select>
          </label>

          {browser ? (
            <div ref={execStatusWrapRef} className="practice-ws-popover-wrap">
              <button
                type="button"
                className="practice-ws-status-pill"
                aria-label="Browser practice limits"
                aria-expanded={execInfoOpen}
                onClick={() => setExecInfoOpen((o) => !o)}
              >
                <Info size={13} aria-hidden="true" />
                <span>Browser</span>
              </button>
              {execInfoOpen && (
                <div className="practice-ws-popover practice-ws-popover--info" role="status">
                  <strong>Public tests only</strong>
                  <p>{BROWSER_NOTE}</p>
                </div>
              )}
            </div>
          ) : !executionAvailability.enabled ? (
            <div ref={execStatusWrapRef} className="practice-ws-popover-wrap">
              <button
                type="button"
                className="practice-ws-status-pill"
                aria-label="Execution disabled status"
                aria-expanded={execInfoOpen}
                aria-controls="execution-disabled-popover"
                onClick={() => setExecInfoOpen((open) => !open)}
              >
                <Info size={13} aria-hidden="true" />
                <span>Execution off</span>
              </button>
              <span id="execution-disabled-note" className="sr-only">
                Execution disabled: {executionAvailability.message} Run Code and Submit Code are
                disabled so no unexecutable jobs are queued.
              </span>
              {execInfoOpen && (
                <div
                  id="execution-disabled-popover"
                  className="practice-ws-popover practice-ws-popover--info"
                  role="status"
                >
                  <strong>Execution disabled</strong>
                  <p>
                    {executionAvailability.message} Run Code and Submit Code stay disabled so no
                    unexecutable jobs are queued. You can still write code, switch languages, save
                    drafts, and inspect public test cases.
                  </p>
                </div>
              )}
            </div>
          ) : executionAvailability.isSimulated ? (
            <SimulatedBadge />
          ) : null}

          <div className="practice-ws-exec">
            <Button
              variant="secondary"
              className="practice-ws-action"
              disabled={!executionAvailability.enabled || activeExecutionInFlight}
              data-loading={pendingAction === "run" ? "true" : undefined}
              aria-busy={pendingAction === "run" ? "true" : undefined}
              aria-describedby={
                !executionAvailability.enabled ? "execution-disabled-note" : undefined
              }
              onClick={() => void executeCode("run")}
            >
              <Play size={14} aria-hidden="true" />
              <span>{pendingAction === "run" ? "Running…" : "Run"}</span>
            </Button>

            <Button
              variant="primary"
              className="practice-ws-action"
              disabled={!executionAvailability.enabled || activeExecutionInFlight}
              data-loading={pendingAction === "submit" ? "true" : undefined}
              aria-busy={pendingAction === "submit" ? "true" : undefined}
              aria-describedby={
                !executionAvailability.enabled ? "execution-disabled-note" : undefined
              }
              onClick={() => void executeCode("submit")}
            >
              <Send size={14} aria-hidden="true" />
              <span>
                {browser
                  ? pendingAction === "submit"
                    ? "Checking…"
                    : "Check"
                  : pendingAction === "submit"
                    ? "Submitting…"
                    : "Submit"}
              </span>
            </Button>
          </div>

          <div className="practice-ws-utility">
            <button
              type="button"
              className="practice-ws-tool practice-desktop-only"
              aria-pressed={editorFocusMode}
              aria-label={editorFocusMode ? "Exit editor focus mode" : "Editor focus mode"}
              title={editorFocusMode ? "Exit editor focus (Esc)" : "Focus editor only"}
              onClick={() => setEditorFocusMode((f) => !f)}
            >
              <Focus size={14} aria-hidden="true" />
              <span className="practice-ws-tool-label">
                {editorFocusMode ? "Exit Focus" : "Focus"}
              </span>
            </button>

            <button
              type="button"
              className="practice-ws-tool"
              aria-pressed={isNativeFullscreen}
              aria-label={isNativeFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
              title={
                isNativeFullscreen ? "Exit browser fullscreen (Esc)" : "Enter browser fullscreen"
              }
              onClick={() => void handleToggleNativeFullscreen()}
            >
              {isNativeFullscreen ? (
                <Minimize2 size={14} aria-hidden="true" />
              ) : (
                <Maximize2 size={14} aria-hidden="true" />
              )}
              <span className="practice-ws-tool-label">
                {isNativeFullscreen ? "Exit Fullscreen" : "Fullscreen"}
              </span>
            </button>

            <button
              type="button"
              className="practice-ws-icon-btn theme-toggle"
              aria-label="Toggle color theme"
              title="Toggle dark / light theme"
              onClick={toggleTheme}
            >
              <span className="to-light">
                <Sun size={15} aria-hidden="true" />
                <span className="sr-only">Switch to light mode</span>
              </span>
              <span className="to-dark">
                <Moon size={15} aria-hidden="true" />
                <span className="sr-only">Switch to dark mode</span>
              </span>
            </button>

            <div ref={settingsWrapRef} className="practice-ws-popover-wrap">
              <button
                type="button"
                className="practice-ws-icon-btn"
                aria-expanded={settingsOpen}
                aria-controls="editor-settings-menu"
                aria-label="Workspace settings"
                title="Editor & workspace settings"
                onClick={() => setSettingsOpen((open) => !open)}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
              </button>

              {settingsOpen && (
                <section
                  id="editor-settings-menu"
                  className="practice-ws-popover practice-ws-settings-menu"
                  aria-label="Workspace settings"
                >
                  <div className="practice-settings-row">
                    <span>Font size</span>
                    <div
                      className="practice-font-controls"
                      role="group"
                      aria-label="Editor font size"
                    >
                      <button
                        type="button"
                        className="practice-tool-btn"
                        aria-label="Decrease font size"
                        disabled={preferences.fontSize <= MIN_EDITOR_FONT_SIZE}
                        onClick={() => updatePreferences({ fontSize: preferences.fontSize - 1 })}
                      >
                        <Minus size={13} aria-hidden="true" />
                      </button>
                      <span className="practice-font-value" aria-live="polite">
                        {preferences.fontSize}px
                      </span>
                      <button
                        type="button"
                        className="practice-tool-btn"
                        aria-label="Increase font size"
                        disabled={preferences.fontSize >= MAX_EDITOR_FONT_SIZE}
                        onClick={() => updatePreferences({ fontSize: preferences.fontSize + 1 })}
                      >
                        <Plus size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="practice-settings-row">
                    <span>Tab size</span>
                    <div className="practice-pref-toggle" role="group" aria-label="Tab size">
                      {([2, 4] as const).map((size) => (
                        <button
                          key={size}
                          type="button"
                          aria-pressed={preferences.tabSize === size}
                          onClick={() => updatePreferences({ tabSize: size })}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="practice-settings-row">
                    <span>Word wrap</span>
                    <button
                      type="button"
                      className="practice-pref-pill"
                      aria-pressed={preferences.wordWrap === "on"}
                      onClick={() =>
                        updatePreferences({
                          wordWrap: preferences.wordWrap === "on" ? "off" : "on",
                        })
                      }
                    >
                      {preferences.wordWrap === "on" ? "On" : "Off"}
                    </button>
                  </div>

                  <div className="practice-settings-row">
                    <span>Minimap</span>
                    <button
                      type="button"
                      className="practice-pref-pill"
                      aria-pressed={preferences.minimap}
                      onClick={() => updatePreferences({ minimap: !preferences.minimap })}
                    >
                      {preferences.minimap ? "On" : "Off"}
                    </button>
                  </div>

                  <div className="practice-settings-row">
                    <span>Auto fullscreen on open</span>
                    <button
                      type="button"
                      className="practice-pref-pill"
                      aria-pressed={preferences.autoFullscreen}
                      onClick={() =>
                        updatePreferences({ autoFullscreen: !preferences.autoFullscreen })
                      }
                    >
                      {preferences.autoFullscreen ? "On" : "Off"}
                    </button>
                  </div>

                  <div className="practice-settings-divider" />

                  <div className="practice-settings-row">
                    <span>Panel layout</span>
                    <button
                      type="button"
                      className="practice-pref-pill"
                      onClick={() => {
                        setEditorFocusMode(false);
                        updateLayout(DEFAULT_WORKBENCH_LAYOUT);
                      }}
                    >
                      Reset 35 / 65
                    </button>
                  </div>

                  <div className="practice-settings-shortcuts">
                    <span>
                      <code>Ctrl/Cmd+S</code> Save · <code>Ctrl/Cmd+Enter</code> Run ·{" "}
                      <code>Ctrl/Cmd+Shift+Enter</code> {browser ? "Check" : "Submit"} ·{" "}
                      <code>Ctrl+Shift+M</code> Tab focus · <code>Esc</code> Exit focus/fullscreen
                    </span>
                  </div>

                  <div className="practice-settings-divider" />

                  <div className="practice-settings-account">
                    <Link
                      href="/dashboard"
                      className="practice-settings-link"
                      onClick={() => {
                        void exitBrowserFullscreen();
                      }}
                    >
                      Dashboard
                    </Link>
                    <SignOutButton className="practice-ws-signout" />
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="practice-mobile-tabs" role="tablist" aria-label="Workbench panels">
        {(
          [
            { id: "problem", label: "Problem" },
            { id: "editor", label: "Editor" },
            { id: "results", label: "Test & Results" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={mobilePane === tab.id}
            onClick={() => setMobilePane(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        ref={workbenchGridRef}
        className="practice-wb-grid"
        style={{ "--practice-left-pct": `${layout.leftWidthPct}%` } as React.CSSProperties}
      >
        {effectiveDescCollapsed && (
          <div className="practice-collapsed-rail practice-desktop-only">
            <button
              type="button"
              className="practice-rail-btn"
              aria-label="Expand problem description panel"
              title="Show description"
              onClick={handleToggleDescriptionPanel}
            >
              <PanelLeftOpen size={15} aria-hidden="true" />
              <span>Problem</span>
            </button>
          </div>
        )}

        <section className="practice-pane practice-pane--problem" aria-label="Problem description">
          <ProblemStatement
            browser={browser}
            problem={problem}
            language={language}
            onCollapse={handleToggleDescriptionPanel}
            onSelectSample={(index) => {
              setSelectedCaseIndex(index);
              setUseCustomInput(false);
              handleOpenOutputTab("cases");
              setMobilePane("results");
            }}
          />
        </section>

        {!effectiveDescCollapsed && (
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize problem and editor panels"
            aria-valuemin={22}
            aria-valuemax={55}
            aria-valuenow={layout.leftWidthPct}
            className="practice-splitter practice-splitter--vertical"
            onPointerDown={startHorizontalResize}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                updateLayout({ leftWidthPct: layout.leftWidthPct - 3 });
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                updateLayout({ leftWidthPct: layout.leftWidthPct + 3 });
              }
            }}
          />
        )}

        <div
          ref={rightColumnRef}
          className="practice-wb-right"
          style={{ "--practice-editor-pct": `${layout.editorHeightPct}%` } as React.CSSProperties}
        >
          <section className="practice-pane practice-pane--editor" aria-label="Code editor">
            <div className="practice-pane-header">
              <div className="practice-editor-meta">
                <span className="practice-file-pill">
                  <TerminalSquare size={13} aria-hidden="true" />
                  {LANGUAGE_EXECUTION_SPECS[language].sourceFileName}
                  {dirty && <span className="practice-dirty-tag">Modified</span>}
                </span>

                <button
                  type="button"
                  className="practice-editor-reset-btn"
                  disabled={!dirty && currentRevision === null}
                  title={
                    dirty || currentRevision !== null
                      ? `Reset ${browser ? BROWSER_LABELS[language] : LANGUAGE_EXECUTION_SPECS[language].label} draft to starter template`
                      : "Code matches the starter template"
                  }
                  onClick={() => setResetDialogOpen(true)}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>

              <div className="practice-draft-status" role="status" aria-live="polite">
                {currentSaveStatus === "saving" ? (
                  <span className="practice-save-pill" data-state="saving">
                    <Loader2 size={12} className="practice-spin" aria-hidden="true" />
                    <span>Saving…</span>
                  </span>
                ) : currentSaveStatus === "saved" ? (
                  <span className="practice-save-pill" data-state="saved">
                    <Cloud size={12} aria-hidden="true" />
                    <span>
                      Saved
                      {currentLastSavedAt ? ` · ${formatTimestamp(currentLastSavedAt)}` : ""}
                      {currentRevision !== null ? ` (rev ${currentRevision})` : ""}
                    </span>
                  </span>
                ) : currentSaveStatus === "offline" ? (
                  <span className="practice-save-pill" data-state="offline">
                    <CloudOff size={12} aria-hidden="true" />
                    <span>Offline · saved locally</span>
                  </span>
                ) : currentSaveStatus === "conflict" ? (
                  <span className="practice-save-pill" data-state="conflict">
                    <AlertTriangle size={12} aria-hidden="true" />
                    <span>Draft conflict</span>
                  </span>
                ) : currentSaveStatus === "failed" ? (
                  <span className="practice-save-pill" data-state="failed">
                    <AlertTriangle size={12} aria-hidden="true" />
                    <span>Save failed</span>
                    <button
                      type="button"
                      className="practice-retry-save-btn"
                      onClick={() => void drafts.saveNow(language)}
                    >
                      <RefreshCw size={11} aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  </span>
                ) : (
                  <span className="practice-save-pill" data-state="idle">
                    <Cloud size={12} aria-hidden="true" />
                    <span>Starter template</span>
                  </span>
                )}
              </div>
            </div>

            {drafts.storageWarning && (
              <div className="practice-draft-banner" data-variant="warning" role="status">
                <Info size={14} aria-hidden="true" />
                <span>{drafts.storageWarning}</span>
              </div>
            )}

            {currentSaveError && currentSaveStatus === "failed" && (
              <div className="practice-draft-banner" data-variant="error" role="alert">
                <AlertTriangle size={14} aria-hidden="true" />
                <span>{currentSaveError}</span>
                <button
                  type="button"
                  className="practice-banner-btn"
                  onClick={() => void drafts.saveNow(language)}
                >
                  Retry save
                </button>
              </div>
            )}

            {currentConflict && (
              <div className="practice-conflict-banner" role="alert">
                <div className="practice-conflict-copy">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <div>
                    <strong>
                      {currentConflict.reason === "cross_tab_conflict"
                        ? "Another tab updated this draft."
                        : "A newer draft exists on the server."}
                    </strong>{" "}
                    <span>
                      {currentConflict.serverRevision !== null
                        ? `Server is at rev ${currentConflict.serverRevision}${
                            currentConflict.serverUpdatedAt
                              ? ` (${formatTimestamp(currentConflict.serverUpdatedAt)})`
                              : ""
                          }.`
                        : "The draft was reset to starter code elsewhere."}{" "}
                      Your edits are kept in this editor until you choose.
                    </span>
                  </div>
                </div>
                <div className="practice-conflict-actions">
                  <button
                    type="button"
                    className="practice-banner-btn"
                    onClick={() => drafts.resolveConflictLoadServer(language)}
                  >
                    {currentConflict.serverRevision !== null
                      ? `Load server (rev ${currentConflict.serverRevision})`
                      : "Load starter code"}
                  </button>
                  <button
                    type="button"
                    className="practice-banner-btn practice-banner-btn--accent"
                    onClick={() => void drafts.resolveConflictKeepLocal(language)}
                  >
                    Keep my local edits
                  </button>
                </div>
              </div>
            )}

            <div className="practice-editor-body">
              <MonacoCodeEditor
                languageLabel={browser ? BROWSER_LABELS[language] : undefined}
                language={language}
                value={currentCode}
                preferences={preferences}
                diagnostics={diagnostics}
                revealLocation={revealLocation}
                onChange={handleCodeChange}
                onRunShortcut={() => void executeCode("run")}
                onSubmitShortcut={() => void executeCode("submit")}
                onSaveShortcut={() => void drafts.saveNow(language)}
              />
            </div>
          </section>

          {!effectiveOutputCollapsed && (
            <div
              role="separator"
              tabIndex={0}
              aria-orientation="horizontal"
              aria-label="Resize editor and output panels"
              aria-valuemin={30}
              aria-valuemax={82}
              aria-valuenow={layout.editorHeightPct}
              className="practice-splitter practice-splitter--horizontal"
              onPointerDown={startVerticalResize}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  updateLayout({ editorHeightPct: layout.editorHeightPct - 4 });
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  updateLayout({ editorHeightPct: layout.editorHeightPct + 4 });
                }
              }}
            />
          )}

          <section
            className="practice-pane practice-pane--output"
            aria-label="Test cases and results"
          >
            <div className="practice-output-tabs" role="tablist" aria-label="Output sections">
              <button
                type="button"
                role="tab"
                aria-selected={outputTab === "cases"}
                onClick={() => handleOpenOutputTab("cases")}
              >
                Test Cases
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={outputTab === "results"}
                onClick={() => handleOpenOutputTab("results")}
              >
                Results
                {activeSubmission && (
                  <span className="practice-tab-indicator" data-status={activeSubmission.status} />
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={outputTab === "history"}
                onClick={() => handleOpenOutputTab("history")}
              >
                <History size={13} aria-hidden="true" />
                {browser
                  ? "Checks (" + checks.length + ")"
                  : "Submissions (" + submissions.length + ")"}
              </button>

              {transportMode && (
                <span className="practice-sync-chip" data-mode={transportMode}>
                  {transportMode === "realtime" ? (
                    <>
                      <Radio size={12} aria-hidden="true" /> Live
                    </>
                  ) : transportMode === "fallback" ? (
                    <>
                      <WifiOff size={12} aria-hidden="true" /> HTTP sync
                    </>
                  ) : (
                    <>
                      <Clock size={12} aria-hidden="true" /> Connecting
                    </>
                  )}
                </span>
              )}

              <button
                type="button"
                className="practice-pane-icon-btn practice-output-collapse-btn practice-desktop-only"
                aria-label={
                  effectiveOutputCollapsed ? "Expand results panel" : "Collapse results panel"
                }
                title={effectiveOutputCollapsed ? "Expand results" : "Collapse results"}
                onClick={handleToggleOutputPanel}
              >
                {effectiveOutputCollapsed ? (
                  <ChevronUp size={15} aria-hidden="true" />
                ) : (
                  <ChevronDown size={15} aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="practice-output-body">
              {outputTab === "cases" && (
                <div className="practice-cases-panel">
                  {browser && <p className="practice-hidden-note">{BROWSER_NOTE}</p>}
                  <div className="practice-case-pills" role="group" aria-label="Select test case">
                    {problem.publicTestCases.map((tc, index) => (
                      <button
                        key={tc.id}
                        type="button"
                        className="practice-filter-chip"
                        aria-pressed={!useCustomInput && selectedCaseIndex === index}
                        onClick={() => {
                          setUseCustomInput(false);
                          setSelectedCaseIndex(index);
                        }}
                      >
                        Case {index + 1}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="practice-filter-chip"
                      aria-pressed={useCustomInput}
                      onClick={() => setUseCustomInput(true)}
                    >
                      Custom Input
                    </button>
                  </div>

                  {useCustomInput ? (
                    <div className="practice-custom-input">
                      <label htmlFor="practice-custom-stdin">Custom stdin (Run only)</label>
                      <textarea
                        id="practice-custom-stdin"
                        rows={4}
                        value={customInput}
                        onChange={(e) => setCustomInput(e.target.value)}
                        placeholder="Enter custom input for Run Code…"
                      />
                      <span className="practice-byte-counter">
                        {customInputBytes.toLocaleString()} /{" "}
                        {EXECUTION_LIMITS.MAX_CUSTOM_INPUT_BYTES.toLocaleString()} bytes
                      </span>
                    </div>
                  ) : (
                    problem.publicTestCases[selectedCaseIndex] && (
                      <div className="practice-io-grid">
                        <div>
                          <span className="practice-io-label">Input</span>
                          <pre className="practice-io-pre">
                            {problem.publicTestCases[selectedCaseIndex].input.trimEnd()}
                          </pre>
                        </div>
                        <div>
                          <span className="practice-io-label">Expected output</span>
                          <pre className="practice-io-pre">
                            {problem.publicTestCases[selectedCaseIndex].expectedOutput.trimEnd()}
                          </pre>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}

              {outputTab === "results" && (
                <div className="practice-results-panel" aria-live="polite">
                  {!executionAvailability.enabled && (
                    <div className="practice-notice practice-notice--compact" role="status">
                      <Info size={15} aria-hidden="true" />
                      <span>
                        <strong>Code execution is currently disabled.</strong>{" "}
                        {executionAvailability.message}
                      </span>
                    </div>
                  )}

                  {actionError && (
                    <div className="practice-error-banner" role="alert">
                      <AlertTriangle size={15} aria-hidden="true" />
                      <span>{actionError}</span>
                    </div>
                  )}

                  {browser && !activeSubmission ? (
                    <BrowserResults result={browserResult} progress={progress} />
                  ) : activeSubmission ? (
                    <div className="practice-result-card">
                      <div className="practice-result-head">
                        <div className="practice-result-badges">
                          <SubmissionVerdictBadge
                            status={activeSubmission.status}
                            verdict={activeSubmission.verdict}
                            isSimulated={activeSubmission.isSimulated}
                          />
                          <span className="practice-kind-pill">
                            {activeSubmission.kind === "submit" ? "Submit" : "Run"} ·{" "}
                            {LANGUAGE_EXECUTION_SPECS[activeSubmission.language].label}
                          </span>
                          {activeSubmission.isSimulated && <SimulatedBadge />}
                        </div>
                        <div className="practice-result-metrics">
                          <span>
                            <Clock size={13} aria-hidden="true" />
                            {activeSubmission.runtimeMs !== null
                              ? `${activeSubmission.runtimeMs} ms`
                              : "—"}
                          </span>
                          <span>
                            <Cpu size={13} aria-hidden="true" />
                            {formatMemory(activeSubmission.memoryKb)}
                          </span>
                        </div>
                      </div>

                      {activeSubmission.isSimulated && (
                        <p className="practice-simulated-note">
                          Evaluated by the development mock execution adapter. This verdict is
                          simulated and does not represent genuine sandbox code execution.
                        </p>
                      )}

                      {activeSubmission.status === "queued" ||
                      activeSubmission.status === "running" ? (
                        <p className="practice-pending-copy">
                          {activeSubmission.status === "queued"
                            ? "Waiting for an available execution worker…"
                            : "Evaluating test cases on the server…"}
                        </p>
                      ) : (
                        <>
                          {diagnostics.length > 0 && (
                            <div className="practice-diag-list-block">
                              <span className="practice-io-label">
                                Diagnostics ({diagnostics.length}) — click to jump in editor
                              </span>
                              <ul className="practice-diag-list">
                                {diagnostics.map((diag) => (
                                  <li key={diag.id}>
                                    <button
                                      type="button"
                                      className="practice-diag-item"
                                      data-severity={diag.severity}
                                      onClick={() => handleJumpToDiagnostic(diag)}
                                    >
                                      <span className="practice-diag-loc">
                                        Ln {diag.line}, Col {diag.column}
                                      </span>
                                      <span className="practice-diag-msg">
                                        {diag.caseLabel ? `[${diag.caseLabel}] ` : ""}
                                        {diag.message}
                                      </span>
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {activeSubmission.compileOutput && (
                            <div className="practice-diag-block">
                              <span className="practice-io-label">Compiler diagnostics</span>
                              <pre className="practice-io-pre practice-io-pre--error">
                                {activeSubmission.compileOutput}
                              </pre>
                            </div>
                          )}

                          {activeSubmission.totalCount > 0 && (
                            <p className="practice-pass-summary">
                              <CheckCircle2 size={14} aria-hidden="true" />
                              <span>
                                Passed <strong>{activeSubmission.passedCount}</strong> of{" "}
                                <strong>{activeSubmission.totalCount}</strong> test{" "}
                                {activeSubmission.totalCount === 1 ? "case" : "cases"}.
                              </span>
                            </p>
                          )}

                          {activeSubmission.hiddenSummary.total > 0 && (
                            <div className="practice-hidden-summary">
                              <Lock size={13} aria-hidden="true" />
                              <span>
                                Hidden tests:{" "}
                                <strong>{activeSubmission.hiddenSummary.passed}</strong> /{" "}
                                <strong>{activeSubmission.hiddenSummary.total}</strong> passed
                                (hidden inputs and outputs remain private).
                              </span>
                            </div>
                          )}

                          {activeSubmission.publicCaseResults.length > 0 && (
                            <div className="practice-case-results">
                              {activeSubmission.publicCaseResults.map((tc) => (
                                <article key={tc.orderIndex} className="practice-case-result">
                                  <div className="practice-case-result-head">
                                    <span>
                                      {activeSubmission.customInput !== null
                                        ? "Custom Input"
                                        : `Sample Case ${tc.orderIndex + 1}`}
                                    </span>
                                    <SubmissionVerdictBadge
                                      status="completed"
                                      verdict={tc.status}
                                      isSimulated={activeSubmission.isSimulated}
                                    />
                                  </div>
                                  <div className="practice-case-io-stack">
                                    {tc.input !== null && (
                                      <div>
                                        <span className="practice-io-label">Input</span>
                                        <pre className="practice-io-pre">{tc.input.trimEnd()}</pre>
                                      </div>
                                    )}
                                    {tc.expectedOutput !== null && tc.stdout !== null ? (
                                      <OutputDiffView
                                        expectedOutput={tc.expectedOutput}
                                        actualOutput={tc.stdout}
                                      />
                                    ) : (
                                      <div className="practice-io-grid">
                                        {tc.expectedOutput !== null && (
                                          <div>
                                            <span className="practice-io-label">Expected</span>
                                            <pre className="practice-io-pre">
                                              {tc.expectedOutput.trimEnd()}
                                            </pre>
                                          </div>
                                        )}
                                        {tc.stdout !== null && (
                                          <div>
                                            <span className="practice-io-label">Actual output</span>
                                            <pre className="practice-io-pre">
                                              {tc.stdout.trimEnd() || "(empty)"}
                                            </pre>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                    {tc.stderr && (
                                      <div>
                                        <span className="practice-io-label">Standard error</span>
                                        <pre className="practice-io-pre practice-io-pre--error">
                                          {tc.stderr.trimEnd()}
                                        </pre>
                                      </div>
                                    )}
                                  </div>
                                </article>
                              ))}
                            </div>
                          )}

                          <div className="practice-snapshot-box">
                            <div className="practice-snapshot-head">
                              <button
                                type="button"
                                className="practice-snapshot-toggle"
                                aria-expanded={snapshotExpanded}
                                onClick={() => setSnapshotExpanded((open) => !open)}
                              >
                                <Code2 size={14} aria-hidden="true" />
                                <span>
                                  Submitted code snapshot (read-only · v
                                  {activeSubmission.problemVersion})
                                </span>
                              </button>
                              <div className="practice-snapshot-actions">
                                <button
                                  type="button"
                                  className="practice-banner-btn"
                                  onClick={() =>
                                    void handleCopySubmissionSnapshot(activeSubmission)
                                  }
                                >
                                  {copiedSnapshotId === activeSubmission.id ? (
                                    <>
                                      <Check size={12} aria-hidden="true" />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy size={12} aria-hidden="true" />
                                      <span>Copy</span>
                                    </>
                                  )}
                                </button>
                                {problem.supportedLanguages.includes(activeSubmission.language) && (
                                  <button
                                    type="button"
                                    className="practice-banner-btn"
                                    onClick={() => handleRequestLoadSnapshot(activeSubmission)}
                                  >
                                    Load into editor
                                  </button>
                                )}
                              </div>
                            </div>
                            {snapshotExpanded && (
                              <pre className="practice-io-pre practice-snapshot-code">
                                {activeSubmission.sourceCode}
                              </pre>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    executionAvailability.enabled && (
                      <p className="practice-empty-results">
                        Run Code to test against public sample cases or Custom Input, or Submit Code
                        to evaluate all public and hidden test cases.
                      </p>
                    )
                  )}
                </div>
              )}

              {outputTab === "history" && (
                <div className="practice-history-panel">
                  {browser ? (
                    <div className="practice-case-results">
                      <p>Latest browser check per language · Public tests only</p>
                      {checks.length === 0 && <p>No saved checks yet.</p>}
                      {checks.map((check) => (
                        <article key={check.language} className="practice-case-result">
                          <strong>{BROWSER_LABELS[check.language as ExecutionLanguage]}</strong> ·{" "}
                          {check.publicPassed} / {check.publicTotal} passed{" "}
                          {check.publicTotal === problem.publicTestCount &&
                            check.publicPassed === check.publicTotal && (
                              <CompletionStatusBadge status="browser_checked" />
                            )}
                        </article>
                      ))}
                    </div>
                  ) : submissions.length === 0 ? (
                    <p className="practice-empty-results">
                      No submissions yet for {problem.title}.
                    </p>
                  ) : (
                    <ul className="practice-history-list">
                      {submissions.map((item) => (
                        <li key={item.id} className="practice-history-row">
                          <div className="practice-history-main">
                            <SubmissionVerdictBadge
                              status={item.status}
                              verdict={item.verdict}
                              isSimulated={item.isSimulated}
                            />
                            <span className="practice-kind-pill">
                              {item.kind === "submit" ? "Submit" : "Run"} ·{" "}
                              {LANGUAGE_EXECUTION_SPECS[item.language].label}
                            </span>
                            {item.isSimulated && <SimulatedBadge />}
                          </div>
                          <div className="practice-history-meta">
                            <span>
                              {item.totalCount > 0 ? `${item.passedCount}/${item.totalCount}` : "—"}
                            </span>
                            <span>{item.runtimeMs !== null ? `${item.runtimeMs} ms` : "—"}</span>
                            <span>{formatTimestamp(item.createdAt)}</span>
                            <button
                              type="button"
                              className="practice-sample-jump"
                              disabled={loadingSubmissionId === item.id}
                              data-loading={loadingSubmissionId === item.id ? "true" : undefined}
                              aria-busy={loadingSubmissionId === item.id ? "true" : undefined}
                              onClick={() => void handleInspectSubmission(item.id)}
                            >
                              {loadingSubmissionId === item.id ? "Loading…" : "View"}
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {resetDialogOpen && (
        <Dialog
          title={`Reset ${browser ? BROWSER_LABELS[language] : LANGUAGE_EXECUTION_SPECS[language].label} code?`}
          descriptionId="reset-code-desc"
          onDismiss={() => {
            if (!resetPending) setResetDialogOpen(false);
          }}
          confirmation={{
            continueLabel: "Keep my code",
            leaveLabel: resetPending ? "Resetting…" : "Reset to starter code",
            onLeave: () => void handleConfirmReset(),
          }}
        >
          <p id="reset-code-desc">
            This will replace your current{" "}
            {browser ? BROWSER_LABELS[language] : LANGUAGE_EXECUTION_SPECS[language].label} draft
            (both locally and saved to your account) with the default starter template for{" "}
            <strong>{problem.title}</strong>. Your drafts in other languages and past submission
            snapshots will not be affected.
          </p>
        </Dialog>
      )}

      {restoreSnapshotConfirm && (
        <Dialog
          title="Load submitted snapshot into editor?"
          descriptionId="load-snapshot-desc"
          onDismiss={() => setRestoreSnapshotConfirm(null)}
          confirmation={{
            continueLabel: "Keep current draft",
            leaveLabel: "Load snapshot",
            onLeave: handleConfirmLoadSnapshot,
          }}
        >
          <p id="load-snapshot-desc">
            Loading this read-only submission snapshot will replace your current{" "}
            <strong>{LANGUAGE_EXECUTION_SPECS[restoreSnapshotConfirm.language].label}</strong>{" "}
            editor buffer. The historical submission snapshot itself remains immutable.
          </p>
        </Dialog>
      )}

      {drafts.pendingSignOutPrompt && (
        <Dialog
          title="Sign out with unsynced local changes?"
          descriptionId="signout-draft-desc"
          onDismiss={drafts.cancelPendingSignOut}
          confirmation={{
            continueLabel: "Stay and keep local draft",
            leaveLabel: "Sign out and discard unsaved edits",
            onLeave: drafts.confirmSignOutDiscardUnsaved,
          }}
        >
          <p id="signout-draft-desc">
            Some edits could not be saved to your account yet (you may be offline or have an
            unresolved draft conflict). For shared-browser privacy, signing out clears all local
            browser drafts.
          </p>
        </Dialog>
      )}
    </div>
  );
}
