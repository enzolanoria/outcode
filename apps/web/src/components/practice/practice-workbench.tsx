"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Cpu,
  History,
  Info,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Send,
  SlidersHorizontal,
  TerminalSquare,
  WifiOff,
} from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/primitives";
import {
  EXECUTION_LIMITS,
  LANGUAGE_EXECUTION_SPECS,
  type ExecutionAvailabilityInfo,
  type ExecutionLanguage,
  type ProblemPublicDetail,
  type SubmissionListItem,
  type SubmissionSnapshot,
} from "@/config/execution";
import {
  createSubmissionRealtimeClient,
  isTerminalSubmissionStatus,
  type SubmissionFetchResult,
  type SubmissionSyncTransportMode,
  type UserTicketFetchResult,
} from "@/lib/execution/realtime-client";
import {
  clampFontSize,
  createInitialCodeBuffers,
  DEFAULT_EDITOR_PREFERENCES,
  isBufferDirty,
  loadEditorPreferences,
  MAX_EDITOR_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
  resetBufferForLanguage,
  saveEditorPreferences,
  switchBufferLanguage,
  type CodeBufferMap,
  type EditorPreferences,
} from "@/lib/execution/workbench-state";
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

const EMPTY_PREFS_LISTENERS = new Set<() => void>();
let cachedPrefsRaw: string | null = null;
let cachedPrefsValue: EditorPreferences = DEFAULT_EDITOR_PREFERENCES;

function subscribeEditorPreferences(listener: () => void) {
  EMPTY_PREFS_LISTENERS.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    EMPTY_PREFS_LISTENERS.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function getClientEditorPreferencesSnapshot(): EditorPreferences {
  try {
    const raw = window.localStorage.getItem("outcode-editor-prefs-v1");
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

export function PracticeWorkbench({
  problem,
  initialLanguage,
  initialSubmissions,
  executionAvailability,
}: {
  problem: ProblemPublicDetail;
  initialLanguage: ExecutionLanguage;
  initialSubmissions: SubmissionListItem[];
  executionAvailability: ExecutionAvailabilityInfo;
}) {
  const [language, setLanguage] = useState<ExecutionLanguage>(initialLanguage);
  const [buffers, setBuffers] = useState<CodeBufferMap>(() =>
    createInitialCodeBuffers(problem.starterCode),
  );
  const preferences = useSyncExternalStore(
    subscribeEditorPreferences,
    getClientEditorPreferencesSnapshot,
    getServerEditorPreferencesSnapshot,
  );
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  // Desktop split percentages & responsive mobile tab state.
  const [leftWidthPct, setLeftWidthPct] = useState(40);
  const [editorHeightPct, setEditorHeightPct] = useState(60);
  const [mobilePane, setMobilePane] = useState<MobilePaneTab>("editor");
  const [outputTab, setOutputTab] = useState<OutputSubTab>("cases");

  // Public test case selection vs. custom input mode.
  const [selectedCaseIndex, setSelectedCaseIndex] = useState<number>(0);
  const [useCustomInput, setUseCustomInput] = useState(false);
  const [customInput, setCustomInput] = useState(problem.publicTestCases[0]?.input ?? "");

  // Submission execution & realtime state.
  const [submissions, setSubmissions] = useState<SubmissionListItem[]>(initialSubmissions);
  const [activeSubmission, setActiveSubmission] = useState<SubmissionSnapshot | null>(null);
  const [pendingAction, setPendingAction] = useState<"run" | "submit" | null>(null);
  const [loadingSubmissionId, setLoadingSubmissionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [transportMode, setTransportMode] = useState<SubmissionSyncTransportMode | null>(null);

  const workbenchGridRef = useRef<HTMLDivElement>(null);
  const rightColumnRef = useRef<HTMLDivElement>(null);
  const realtimeClientRef = useRef<ReturnType<typeof createSubmissionRealtimeClient> | null>(null);
  const buffersRef = useRef(buffers);
  const languageRef = useRef(language);

  useEffect(() => {
    buffersRef.current = buffers;
  }, [buffers]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    return () => {
      realtimeClientRef.current?.stop();
      realtimeClientRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !resetDialogOpen && !document.querySelector("dialog[open]")) {
        setFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen, resetDialogOpen]);

  const currentCode = buffers[language];
  const dirty = useMemo(
    () => isBufferDirty(buffers, problem.starterCode, language),
    [buffers, problem.starterCode, language],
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
    for (const listener of EMPTY_PREFS_LISTENERS) {
      listener();
    }
  }

  function handleLanguageChange(nextLanguage: ExecutionLanguage) {
    if (nextLanguage === language) return;
    const switched = switchBufferLanguage(buffers, language, nextLanguage, currentCode);
    setBuffers(switched.buffers);
    setLanguage(switched.language);
  }

  function handleCodeChange(nextValue: string) {
    setBuffers((prev) => ({
      ...prev,
      [languageRef.current]: nextValue,
    }));
  }

  function handleConfirmReset() {
    setBuffers((prev) => resetBufferForLanguage(prev, problem.starterCode, language));
    setResetDialogOpen(false);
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
        return;
      }
      if (activeExecutionInFlight) return;

      const activeLang = languageRef.current;
      const sourceCode = buffersRef.current[activeLang];
      if (!sourceCode.trim()) {
        setActionError("Write some code before running or submitting.");
        setOutputTab("results");
        setMobilePane("results");
        return;
      }

      setActionError(null);
      setPendingAction(kind);
      setOutputTab("results");
      setMobilePane("results");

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
      executionAvailability,
      problem.slug,
      trackSubmissionLive,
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
      setLeftWidthPct(Math.min(62, Math.max(24, Math.round(pct))));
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
      setEditorHeightPct(Math.min(78, Math.max(30, Math.round(pct))));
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
      className={`practice-workbench${fullscreen ? " practice-workbench--fullscreen" : ""}`}
      data-mobile-pane={mobilePane}
    >
      <div className="practice-wb-topbar">
        <div className="practice-wb-title-group">
          <Link href="/practice" className="practice-back-link">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Practice</span>
          </Link>
          <span className="practice-wb-divider" aria-hidden="true" />
          <span className="practice-wb-problem-name">{problem.title}</span>
          <DifficultyBadge difficulty={problem.difficulty} />
        </div>

        <div className="practice-wb-controls">
          <label className="practice-lang-select">
            <span className="sr-only">Programming language</span>
            <select
              aria-label="Programming language"
              value={language}
              disabled={problem.supportedLanguages.length <= 1}
              onChange={(e) => handleLanguageChange(e.target.value as ExecutionLanguage)}
            >
              {problem.supportedLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {LANGUAGE_EXECUTION_SPECS[lang].label}
                </option>
              ))}
            </select>
          </label>

          <div className="practice-font-controls" role="group" aria-label="Editor font size">
            <button
              type="button"
              className="practice-tool-btn"
              aria-label="Decrease font size"
              disabled={preferences.fontSize <= MIN_EDITOR_FONT_SIZE}
              onClick={() => updatePreferences({ fontSize: preferences.fontSize - 1 })}
            >
              <Minus size={14} aria-hidden="true" />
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
              <Plus size={14} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            className="practice-tool-btn"
            aria-expanded={prefsOpen}
            aria-controls="editor-preferences-panel"
            onClick={() => setPrefsOpen((open) => !open)}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span className="practice-tool-label">Preferences</span>
          </button>

          <button
            type="button"
            className="practice-tool-btn"
            disabled={!dirty}
            title={
              dirty
                ? `Reset ${LANGUAGE_EXECUTION_SPECS[language].label} code to starter template`
                : "Code matches the starter template"
            }
            onClick={() => setResetDialogOpen(true)}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span className="practice-tool-label">Reset</span>
          </button>

          <button
            type="button"
            className="practice-tool-btn"
            aria-pressed={fullscreen}
            aria-label={fullscreen ? "Exit fullscreen workbench" : "Enter fullscreen workbench"}
            onClick={() => setFullscreen((f) => !f)}
          >
            {fullscreen ? (
              <Minimize2 size={15} aria-hidden="true" />
            ) : (
              <Maximize2 size={15} aria-hidden="true" />
            )}
            <span className="practice-tool-label">{fullscreen ? "Exit" : "Fullscreen"}</span>
          </button>

          <div className="practice-exec-actions">
            <Button
              variant="secondary"
              className="practice-action-btn"
              disabled={!executionAvailability.enabled || activeExecutionInFlight}
              data-loading={pendingAction === "run" ? "true" : undefined}
              aria-busy={pendingAction === "run" ? "true" : undefined}
              aria-describedby={
                !executionAvailability.enabled ? "execution-disabled-note" : undefined
              }
              onClick={() => void executeCode("run")}
            >
              <Play size={15} aria-hidden="true" />
              <span>{pendingAction === "run" ? "Running…" : "Run Code"}</span>
            </Button>

            <Button
              variant="primary"
              className="practice-action-btn"
              disabled={!executionAvailability.enabled || activeExecutionInFlight}
              data-loading={pendingAction === "submit" ? "true" : undefined}
              aria-busy={pendingAction === "submit" ? "true" : undefined}
              aria-describedby={
                !executionAvailability.enabled ? "execution-disabled-note" : undefined
              }
              onClick={() => void executeCode("submit")}
            >
              <Send size={15} aria-hidden="true" />
              <span>{pendingAction === "submit" ? "Submitting…" : "Submit Code"}</span>
            </Button>
          </div>
        </div>
      </div>

      {prefsOpen && (
        <section
          id="editor-preferences-panel"
          className="practice-prefs-bar"
          aria-label="Editor preferences"
        >
          <div className="practice-pref-item">
            <span>Tab size</span>
            <div className="practice-pref-toggle" role="group" aria-label="Tab size">
              {([2, 4] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-pressed={preferences.tabSize === size}
                  onClick={() => updatePreferences({ tabSize: size })}
                >
                  {size} spaces
                </button>
              ))}
            </div>
          </div>

          <div className="practice-pref-item">
            <span>Word wrap</span>
            <button
              type="button"
              className="practice-pref-pill"
              aria-pressed={preferences.wordWrap === "on"}
              onClick={() =>
                updatePreferences({ wordWrap: preferences.wordWrap === "on" ? "off" : "on" })
              }
            >
              {preferences.wordWrap === "on" ? "On" : "Off"}
            </button>
          </div>

          <div className="practice-pref-item">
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

          <span className="practice-pref-shortcuts">
            Shortcuts: <code>Ctrl/Cmd+Enter</code> Run · <code>Ctrl/Cmd+Shift+Enter</code> Submit ·{" "}
            <code>Ctrl+Shift+M</code> toggle Tab focus
          </span>
        </section>
      )}

      {!executionAvailability.enabled && (
        <div id="execution-disabled-note" className="practice-wb-status-bar" role="status">
          <Info size={15} aria-hidden="true" />
          <span>
            <strong>Execution disabled:</strong> {executionAvailability.message} Run Code and Submit
            Code are disabled so no unexecutable jobs are queued.
          </span>
        </div>
      )}

      {executionAvailability.enabled && executionAvailability.isSimulated && (
        <div className="practice-wb-status-bar" data-variant="simulated" role="status">
          <SimulatedBadge />
          <span>
            Development mock execution active — verdicts are simulated and never genuine sandbox
            execution results.
          </span>
        </div>
      )}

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
        style={{ "--practice-left-pct": `${leftWidthPct}%` } as React.CSSProperties}
      >
        <section className="practice-pane practice-pane--problem" aria-label="Problem description">
          <ProblemStatement
            problem={problem}
            language={language}
            onSelectSample={(index) => {
              setSelectedCaseIndex(index);
              setUseCustomInput(false);
              setOutputTab("cases");
              setMobilePane("results");
            }}
          />
        </section>

        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize problem and editor panels"
          aria-valuemin={24}
          aria-valuemax={62}
          aria-valuenow={leftWidthPct}
          className="practice-splitter practice-splitter--vertical"
          onPointerDown={startHorizontalResize}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              setLeftWidthPct((v) => Math.max(24, v - 3));
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              setLeftWidthPct((v) => Math.min(62, v + 3));
            }
          }}
        />

        <div
          ref={rightColumnRef}
          className="practice-wb-right"
          style={{ "--practice-editor-pct": `${editorHeightPct}%` } as React.CSSProperties}
        >
          <section className="practice-pane practice-pane--editor" aria-label="Code editor">
            <div className="practice-pane-header">
              <span className="practice-file-pill">
                <TerminalSquare size={14} aria-hidden="true" />
                {LANGUAGE_EXECUTION_SPECS[language].sourceFileName}
                {dirty && <span className="practice-dirty-tag">Modified</span>}
              </span>
              <span className="practice-editor-hint">
                In-session buffer · Switching languages preserves edits
              </span>
            </div>
            <div className="practice-editor-body">
              <MonacoCodeEditor
                language={language}
                value={currentCode}
                preferences={preferences}
                onChange={handleCodeChange}
                onRunShortcut={() => void executeCode("run")}
                onSubmitShortcut={() => void executeCode("submit")}
              />
            </div>
          </section>

          <div
            role="separator"
            tabIndex={0}
            aria-orientation="horizontal"
            aria-label="Resize editor and output panels"
            aria-valuemin={30}
            aria-valuemax={78}
            aria-valuenow={editorHeightPct}
            className="practice-splitter practice-splitter--horizontal"
            onPointerDown={startVerticalResize}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setEditorHeightPct((v) => Math.max(30, v - 4));
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setEditorHeightPct((v) => Math.min(78, v + 4));
              }
            }}
          />

          <section
            className="practice-pane practice-pane--output"
            aria-label="Test cases and results"
          >
            <div className="practice-output-tabs" role="tablist" aria-label="Output sections">
              <button
                type="button"
                role="tab"
                aria-selected={outputTab === "cases"}
                onClick={() => setOutputTab("cases")}
              >
                Test Cases
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={outputTab === "results"}
                onClick={() => setOutputTab("results")}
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
                onClick={() => setOutputTab("history")}
              >
                <History size={14} aria-hidden="true" />
                Submissions ({submissions.length})
              </button>

              {transportMode && (
                <span className="practice-sync-chip" data-mode={transportMode}>
                  {transportMode === "realtime" ? (
                    <>
                      <Radio size={13} aria-hidden="true" /> Live
                    </>
                  ) : transportMode === "fallback" ? (
                    <>
                      <WifiOff size={13} aria-hidden="true" /> HTTP sync
                    </>
                  ) : (
                    <>
                      <Clock size={13} aria-hidden="true" /> Connecting
                    </>
                  )}
                </span>
              )}
            </div>

            <div className="practice-output-body">
              {outputTab === "cases" && (
                <div className="practice-cases-panel">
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
                      <label htmlFor="practice-custom-stdin">
                        Custom stdin (used only by Run Code, never by Submit Code)
                      </label>
                      <textarea
                        id="practice-custom-stdin"
                        rows={5}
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
                    <div className="practice-notice" role="status">
                      <Info size={17} aria-hidden="true" />
                      <div>
                        <strong>Code execution is currently disabled.</strong>{" "}
                        <span>
                          {executionAvailability.message} You can still write code, switch
                          languages, and inspect public test cases.
                        </span>
                      </div>
                    </div>
                  )}

                  {actionError && (
                    <div className="practice-error-banner" role="alert">
                      <AlertTriangle size={16} aria-hidden="true" />
                      <span>{actionError}</span>
                    </div>
                  )}

                  {activeSubmission ? (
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
                            <Clock size={14} aria-hidden="true" />
                            {activeSubmission.runtimeMs !== null
                              ? `${activeSubmission.runtimeMs} ms`
                              : "—"}
                          </span>
                          <span>
                            <Cpu size={14} aria-hidden="true" />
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
                              <CheckCircle2 size={15} aria-hidden="true" />
                              <span>
                                Passed <strong>{activeSubmission.passedCount}</strong> of{" "}
                                <strong>{activeSubmission.totalCount}</strong> test{" "}
                                {activeSubmission.totalCount === 1 ? "case" : "cases"}.
                              </span>
                            </p>
                          )}

                          {activeSubmission.hiddenSummary.total > 0 && (
                            <div className="practice-hidden-summary">
                              <Lock size={14} aria-hidden="true" />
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
                                  <div className="practice-io-grid">
                                    {tc.input !== null && (
                                      <div>
                                        <span className="practice-io-label">Input</span>
                                        <pre className="practice-io-pre">{tc.input.trimEnd()}</pre>
                                      </div>
                                    )}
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
                  {submissions.length === 0 ? (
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
          title={`Reset ${LANGUAGE_EXECUTION_SPECS[language].label} code?`}
          descriptionId="reset-code-desc"
          onDismiss={() => setResetDialogOpen(false)}
          confirmation={{
            continueLabel: "Keep my code",
            leaveLabel: "Reset to starter code",
            onLeave: handleConfirmReset,
          }}
        >
          <p id="reset-code-desc">
            This will replace your current {LANGUAGE_EXECUTION_SPECS[language].label} buffer with
            the default starter template for <strong>{problem.title}</strong>. Your in-session code
            in other languages will not be affected.
          </p>
        </Dialog>
      )}
    </div>
  );
}
