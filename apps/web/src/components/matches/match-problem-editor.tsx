"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Copy,
  Cpu,
  History,
  Info,
  Loader2,
  Lock,
  PanelBottomClose,
  PanelBottomOpen,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  TerminalSquare,
  WifiOff,
} from "lucide-react";
import type { MonacoRevealLocation } from "@/components/practice/monaco-code-editor";
import { OutputDiffView } from "@/components/practice/output-diff-view";
import { SubmissionVerdictBadge } from "@/components/practice/practice-badges";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/primitives";
import {
  EXECUTION_LIMITS,
  LANGUAGE_EXECUTION_SPECS,
  type CodeDraftSnapshot,
  type ExecutionLanguage,
  type SubmissionListItem,
  type SubmissionSnapshot,
} from "@/config/execution";
import type { MatchProblemProgress, MatchProblemSnapshot, MatchStatus } from "@/config/matches";
import { useCodeDrafts } from "@/hooks/use-code-drafts";
import { extractSubmissionDiagnostics, type EditorDiagnostic } from "@/lib/execution/diagnostics";
import {
  createSubmissionRealtimeClient,
  isTerminalSubmissionStatus,
  type SubmissionFetchResult,
  type SubmissionSyncTransportMode,
  type UserTicketFetchResult,
} from "@/lib/execution/realtime-client";
import { isBufferDirty, type EditorPreferences } from "@/lib/execution/workbench-state";

const MonacoCodeEditor = dynamic(() => import("@/components/practice/monaco-code-editor"), {
  ssr: false,
  loading: () => (
    <div className="practice-editor-loading" role="status">
      Loading code editor…
    </div>
  ),
});

type UnlockedMatchProblem = Extract<MatchProblemSnapshot, { locked: false }>;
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

export type CompetitiveExecutionInfo = {
  enabled: boolean;
  message: string;
};

export function MatchProblemEditor({
  userId,
  matchId,
  matchStatus,
  canSubmit,
  executionInfo,
  problem,
  initialLanguage,
  initialDrafts,
  submissions,
  slotProgress,
  preferences,
  editorHeightPct,
  outputCollapsed,
  onToggleOutput,
  onResizeEditorHeight,
  onDraftChanged,
  onSubmissionUpdated,
  onTriggerMatchSync,
  onFocusResultsMobile,
  onFocusEditorMobile,
}: {
  userId: string;
  matchId: string;
  matchStatus: MatchStatus;
  canSubmit: boolean;
  executionInfo: CompetitiveExecutionInfo;
  problem: UnlockedMatchProblem;
  initialLanguage: ExecutionLanguage;
  initialDrafts: CodeDraftSnapshot[];
  submissions: SubmissionListItem[];
  slotProgress: MatchProblemProgress | null;
  preferences: EditorPreferences;
  editorHeightPct: number;
  outputCollapsed: boolean;
  onToggleOutput: () => void;
  onResizeEditorHeight: (nextPct: number) => void;
  onDraftChanged: (
    problemId: string,
    language: ExecutionLanguage,
    draft: CodeDraftSnapshot | null,
  ) => void;
  onSubmissionUpdated: (item: SubmissionListItem) => void;
  onTriggerMatchSync: () => void;
  onFocusResultsMobile?: () => void;
  onFocusEditorMobile?: () => void;
}) {
  const [language, setLanguage] = useState<ExecutionLanguage>(() =>
    problem.supportedLanguages.includes(initialLanguage)
      ? initialLanguage
      : (problem.supportedLanguages[0] ?? "cpp"),
  );

  const drafts = useCodeDrafts({
    userId,
    problemSlug: problem.slug,
    matchId,
    supportedLanguages: problem.supportedLanguages,
    starterCode: problem.starterCode,
    initialDrafts,
    onServerDraftChange: (lang, draft) => onDraftChanged(problem.problemId, lang, draft),
  });
  const { buffers } = drafts;

  const [outputTab, setOutputTab] = useState<OutputSubTab>("cases");
  const [selectedCaseIndex, setSelectedCaseIndex] = useState(0);
  const [useCustomInput, setUseCustomInput] = useState(false);
  const [customInput, setCustomInput] = useState(problem.publicTestCases[0]?.input ?? "");

  const [activeSubmission, setActiveSubmission] = useState<SubmissionSnapshot | null>(null);
  const [pendingAction, setPendingAction] = useState<"run" | "submit" | null>(null);
  const [loadingSubmissionId, setLoadingSubmissionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [transportMode, setTransportMode] = useState<SubmissionSyncTransportMode | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const [resubmitDialogOpen, setResubmitDialogOpen] = useState(false);
  const [snapshotExpanded, setSnapshotExpanded] = useState(false);
  const [copiedSnapshotId, setCopiedSnapshotId] = useState<string | null>(null);
  const [revealLocation, setRevealLocation] = useState<MonacoRevealLocation | null>(null);

  const centerColRef = useRef<HTMLDivElement>(null);
  const realtimeClientRef = useRef<ReturnType<typeof createSubmissionRealtimeClient> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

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

  const customInputBytes = useMemo(
    () => new TextEncoder().encode(customInput).length,
    [customInput],
  );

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
          onSubmissionUpdated(snapshotToListItem(snapshot));
          if (isTerminalSubmissionStatus(snapshot.status)) {
            setTransportMode(null);
            if (snapshot.kind === "submit") {
              // Ensure match standings & early-completion state synchronize promptly even on HTTP fallback.
              onTriggerMatchSync();
            }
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
    [fetchSubmissionById, fetchUserTicket, onSubmissionUpdated, onTriggerMatchSync],
  );

  const executeCode = useCallback(
    async (kind: "run" | "submit", options?: { skipSolvedConfirm?: boolean }) => {
      if (!canSubmit || matchStatus !== "active") {
        setActionError("Submissions are closed for your current match state.");
        setOutputTab("results");
        onFocusResultsMobile?.();
        return;
      }
      if (!executionInfo.enabled) {
        setActionError(executionInfo.message);
        setOutputTab("results");
        onFocusResultsMobile?.();
        return;
      }
      if (activeExecutionInFlight) return;

      if (kind === "submit" && slotProgress?.solved && !options?.skipSolvedConfirm) {
        setResubmitDialogOpen(true);
        return;
      }

      const activeLang = languageRef.current;
      const sourceCode = buffersRef.current[activeLang];
      if (!sourceCode.trim()) {
        setActionError("Write some code before running or submitting.");
        setOutputTab("results");
        onFocusResultsMobile?.();
        return;
      }

      setActionError(null);
      setPendingAction(kind);
      setOutputTab("results");
      onFocusResultsMobile?.();
      if (outputCollapsed) onToggleOutput();

      try {
        const clientRequestId =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `match-${matchId}-${Date.now()}`;

        const res = await fetch("/api/submissions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            problemSlug: problem.slug,
            language: activeLang,
            kind,
            matchId,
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
          setActionError("Your session expired. Sign in again to continue.");
          return;
        }
        if (!res.ok || data.status !== "ok" || !data.submission) {
          setActionError(data.error ?? "Could not start execution. Please try again.");
          if (res.status === 409 || res.status === 403) {
            onTriggerMatchSync();
          }
          return;
        }

        setActiveSubmission(data.submission);
        onSubmissionUpdated(snapshotToListItem(data.submission));
        trackSubmissionLive(data.submission);
      } catch {
        setActionError("Network error while contacting the execution service.");
      } finally {
        setPendingAction(null);
      }
    },
    [
      activeExecutionInFlight,
      canSubmit,
      customInput,
      executionInfo.enabled,
      executionInfo.message,
      matchId,
      matchStatus,
      onFocusResultsMobile,
      onSubmissionUpdated,
      onToggleOutput,
      onTriggerMatchSync,
      outputCollapsed,
      problem.slug,
      slotProgress?.solved,
      trackSubmissionLive,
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
      onSubmissionUpdated(snapshotToListItem(result.submission));
      setOutputTab("results");
      onFocusResultsMobile?.();
      if (outputCollapsed) onToggleOutput();
      if (!isTerminalSubmissionStatus(result.submission.status)) {
        trackSubmissionLive(result.submission);
      }
    } else if (result.kind === "unauthorized") {
      setActionError("Your session expired. Sign in again to view submission details.");
    } else {
      setActionError("Could not load submission details.");
    }
  }

  async function handleConfirmReset() {
    setResetPending(true);
    await drafts.resetDraft(language);
    setResetPending(false);
    setResetDialogOpen(false);
  }

  function handleJumpToDiagnostic(diag: EditorDiagnostic) {
    onFocusEditorMobile?.();
    setRevealLocation((prev) => ({
      line: diag.line,
      column: diag.column,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
  }

  async function handleCopySubmissionSnapshot(submission: SubmissionSnapshot) {
    try {
      await navigator.clipboard.writeText(submission.sourceCode);
      setCopiedSnapshotId(submission.id);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedSnapshotId((prev) => (prev === submission.id ? null : prev));
      }, 2000);
    } catch {
      // Clipboard blocked in restricted context.
    }
  }

  function startVerticalResize(event: React.PointerEvent<HTMLDivElement>) {
    const container = centerColRef.current;
    if (!container) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const rect = container.getBoundingClientRect();

    const onMove = (moveEvent: PointerEvent) => {
      if (rect.height <= 0) return;
      const pct = ((moveEvent.clientY - rect.top) / rect.height) * 100;
      onResizeEditorHeight(pct);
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

  const controlsDisabled = !canSubmit || !executionInfo.enabled || activeExecutionInFlight;

  return (
    <div
      ref={centerColRef}
      className="arena-center-col"
      style={{ "--arena-editor-pct": `${editorHeightPct}%` } as React.CSSProperties}
    >
      {/* Editor toolbar */}
      <section
        className="arena-editor-pane"
        aria-label={`Code editor for problem ${problem.label}`}
      >
        <div className="arena-editor-toolbar">
          <div className="arena-editor-toolbar-left">
            <label htmlFor={`arena-lang-${problem.slotIndex}`} className="sr-only">
              Programming language
            </label>
            <select
              id={`arena-lang-${problem.slotIndex}`}
              className="arena-lang-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value as ExecutionLanguage)}
              aria-label="Programming language"
            >
              {problem.supportedLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {LANGUAGE_EXECUTION_SPECS[lang].label}
                </option>
              ))}
            </select>

            <span
              className="practice-save-pill"
              data-status={currentSaveStatus}
              role="status"
              aria-live="polite"
              title={
                currentSaveError ??
                (currentLastSavedAt
                  ? `Draft revision ${currentRevision ?? 1} saved at ${formatTimestamp(currentLastSavedAt)}`
                  : "Match drafts save automatically per problem and language")
              }
            >
              {currentSaveStatus === "saving" ? (
                <>
                  <Loader2 size={12} className="arena-spin" aria-hidden="true" />
                  <span>Saving…</span>
                </>
              ) : currentSaveStatus === "saved" ? (
                <>
                  <Cloud size={12} aria-hidden="true" />
                  <span>Saved</span>
                </>
              ) : currentSaveStatus === "offline" ? (
                <>
                  <WifiOff size={12} aria-hidden="true" />
                  <span>Offline</span>
                </>
              ) : currentSaveStatus === "conflict" ? (
                <>
                  <AlertTriangle size={12} aria-hidden="true" />
                  <span>Conflict</span>
                </>
              ) : currentSaveStatus === "failed" ? (
                <>
                  <CloudOff size={12} aria-hidden="true" />
                  <span>Save failed</span>
                </>
              ) : (
                <>
                  <Cloud size={12} aria-hidden="true" />
                  <span>{dirty ? "Modified" : "Starter"}</span>
                </>
              )}
            </span>

            {slotProgress?.solved && (
              <span className="arena-solved-pill" role="status">
                <CheckCircle2 size={13} aria-hidden="true" />
                Solved (+{slotProgress.pointsAwarded} pts)
              </span>
            )}
          </div>

          <div className="arena-editor-toolbar-right">
            <button
              type="button"
              className="arena-icon-btn"
              onClick={() => setResetDialogOpen(true)}
              disabled={!canSubmit || !dirty || resetPending}
              title="Reset code to starter template"
              aria-label="Reset code to starter template"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span className="arena-btn-label">Reset</span>
            </button>

            <Button
              variant="secondary"
              className="arena-action-btn"
              onClick={() => void executeCode("run")}
              disabled={controlsDisabled}
              loading={pendingAction === "run"}
              title={
                !executionInfo.enabled
                  ? executionInfo.message
                  : "Run against public examples or custom input (Ctrl/Cmd+Enter · no penalty)"
              }
            >
              <Play size={14} aria-hidden="true" />
              <span>Run Code</span>
            </Button>

            <Button
              className="arena-action-btn"
              onClick={() => void executeCode("submit")}
              disabled={controlsDisabled}
              loading={pendingAction === "submit"}
              title={
                !executionInfo.enabled
                  ? executionInfo.message
                  : "Submit for official competitive grading (Ctrl/Cmd+Shift+Enter)"
              }
            >
              <Send size={14} aria-hidden="true" />
              <span>Submit</span>
            </Button>
          </div>
        </div>

        {/* Non-blocking status notices (execution unavailable, conflict, offline, storage warning) */}
        {!executionInfo.enabled && (
          <div className="arena-inline-banner" data-tone="warning" role="status">
            <Lock size={14} aria-hidden="true" />
            <span>
              <strong>Execution unavailable:</strong> {executionInfo.message} Your match code drafts
              still save automatically.
            </span>
          </div>
        )}

        {currentConflict && (
          <div className="arena-inline-banner" data-tone="conflict" role="alert">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>Draft changed in another tab or session.</span>
            <div className="arena-banner-actions">
              <button
                type="button"
                className="arena-mini-btn"
                onClick={() => void drafts.resolveConflictKeepLocal(language)}
              >
                Keep mine
              </button>
              <button
                type="button"
                className="arena-mini-btn"
                onClick={() => drafts.resolveConflictLoadServer(language)}
              >
                Load latest
              </button>
            </div>
          </div>
        )}

        {drafts.storageWarning && (
          <div className="arena-inline-banner" data-tone="info" role="status">
            <Info size={14} aria-hidden="true" />
            <span>{drafts.storageWarning}</span>
          </div>
        )}

        <div className="arena-monaco-wrap">
          <MonacoCodeEditor
            language={language}
            value={currentCode}
            preferences={preferences}
            readOnly={!canSubmit}
            diagnostics={diagnostics}
            revealLocation={revealLocation}
            onChange={(nextValue) => {
              if (!canSubmit) return;
              drafts.updateBuffer(languageRef.current, nextValue);
            }}
            onRunShortcut={() => void executeCode("run")}
            onSubmitShortcut={() => void executeCode("submit")}
            onSaveShortcut={() => {
              if (canSubmit) void drafts.saveNow(languageRef.current);
            }}
          />
        </div>
      </section>

      {/* Vertical splitter between editor and output panel */}
      {!outputCollapsed && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize code editor and output panel"
          aria-valuenow={editorHeightPct}
          aria-valuemin={30}
          aria-valuemax={82}
          tabIndex={0}
          className="arena-splitter-h"
          onPointerDown={startVerticalResize}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") {
              e.preventDefault();
              onResizeEditorHeight(editorHeightPct - 4);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              onResizeEditorHeight(editorHeightPct + 4);
            }
          }}
        />
      )}

      {/* Bottom output / cases / submission history pane */}
      <section className="arena-output-pane" aria-label="Test cases and execution results">
        <div className="arena-output-tabs" role="tablist" aria-label="Output views">
          <div className="arena-output-tabs-left">
            <button
              type="button"
              role="tab"
              aria-selected={outputTab === "cases"}
              className="arena-tab-btn"
              onClick={() => {
                setOutputTab("cases");
                if (outputCollapsed) onToggleOutput();
              }}
            >
              <TerminalSquare size={13} aria-hidden="true" />
              <span>Test Cases</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={outputTab === "results"}
              className="arena-tab-btn"
              onClick={() => {
                setOutputTab("results");
                if (outputCollapsed) onToggleOutput();
              }}
            >
              <CheckCircle2 size={13} aria-hidden="true" />
              <span>Results</span>
              {activeExecutionInFlight && (
                <Loader2 size={12} className="arena-spin" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={outputTab === "history"}
              className="arena-tab-btn"
              onClick={() => {
                setOutputTab("history");
                if (outputCollapsed) onToggleOutput();
              }}
            >
              <History size={13} aria-hidden="true" />
              <span>History ({submissions.length})</span>
            </button>
          </div>

          <div className="arena-output-tabs-right">
            {transportMode && activeExecutionInFlight && (
              <span className="arena-sync-tag" title="Execution status channel">
                <Radio size={11} aria-hidden="true" />
                {transportMode === "realtime" ? "Live" : "Polling"}
              </span>
            )}
            <button
              type="button"
              className="arena-icon-btn"
              onClick={onToggleOutput}
              aria-label={outputCollapsed ? "Expand output panel" : "Collapse output panel"}
              title={outputCollapsed ? "Expand output panel" : "Collapse output panel"}
            >
              {outputCollapsed ? (
                <PanelBottomOpen size={14} aria-hidden="true" />
              ) : (
                <PanelBottomClose size={14} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {!outputCollapsed && (
          <div className="arena-output-body">
            {outputTab === "cases" && (
              <div className="arena-cases-view">
                <div className="arena-case-pills">
                  {problem.publicTestCases.map((tc, idx) => (
                    <button
                      key={tc.orderIndex}
                      type="button"
                      className="arena-case-pill"
                      data-active={!useCustomInput && selectedCaseIndex === idx ? "true" : "false"}
                      onClick={() => {
                        setUseCustomInput(false);
                        setSelectedCaseIndex(idx);
                      }}
                    >
                      Case {idx + 1}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="arena-case-pill"
                    data-active={useCustomInput ? "true" : "false"}
                    onClick={() => setUseCustomInput(true)}
                  >
                    Custom Input
                  </button>
                </div>

                {useCustomInput ? (
                  <div className="arena-custom-input">
                    <div className="arena-custom-input-head">
                      <label htmlFor={`arena-stdin-${problem.slotIndex}`}>
                        Custom stdin (used by Run Code only · zero penalty)
                      </label>
                      <span className="arena-byte-count">
                        {customInputBytes} / {EXECUTION_LIMITS.MAX_CUSTOM_INPUT_BYTES} B
                      </span>
                    </div>
                    <textarea
                      id={`arena-stdin-${problem.slotIndex}`}
                      className="arena-stdin-area"
                      rows={4}
                      value={customInput}
                      onChange={(e) => setCustomInput(e.target.value)}
                      placeholder="Enter custom standard input…"
                      disabled={!canSubmit}
                    />
                  </div>
                ) : problem.publicTestCases[selectedCaseIndex] ? (
                  <div className="arena-sample-grid">
                    <div>
                      <span className="arena-sample-label">Input</span>
                      <pre className="arena-sample-pre">
                        {problem.publicTestCases[selectedCaseIndex].input || "(empty)"}
                      </pre>
                    </div>
                    <div>
                      <span className="arena-sample-label">Expected output</span>
                      <pre className="arena-sample-pre">
                        {problem.publicTestCases[selectedCaseIndex].expectedOutput}
                      </pre>
                    </div>
                  </div>
                ) : (
                  <p className="arena-empty-note">No public sample test cases for this problem.</p>
                )}
              </div>
            )}

            {outputTab === "results" && (
              <div className="arena-results-output">
                {actionError && (
                  <div className="arena-inline-banner" data-tone="danger" role="alert">
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>{actionError}</span>
                  </div>
                )}

                {!activeSubmission ? (
                  <p className="arena-empty-note">
                    Use <strong>Run Code</strong> to test against public examples or custom input
                    with zero penalty, or <strong>Submit</strong> for official graded scoring.
                  </p>
                ) : (
                  <div className="arena-submission-detail">
                    <div className="arena-submission-head">
                      <div className="arena-submission-badges">
                        <SubmissionVerdictBadge
                          status={activeSubmission.status}
                          verdict={activeSubmission.verdict}
                        />
                        <span className="arena-kind-tag">
                          {activeSubmission.kind === "submit" ? "Graded Submit" : "Run Code"}
                        </span>
                        <span className="arena-lang-tag">
                          {LANGUAGE_EXECUTION_SPECS[activeSubmission.language].label}
                        </span>
                      </div>

                      <div className="arena-submission-metrics">
                        {activeSubmission.runtimeMs !== null && (
                          <span>
                            <Clock size={12} aria-hidden="true" /> {activeSubmission.runtimeMs} ms
                          </span>
                        )}
                        {activeSubmission.memoryKb !== null && (
                          <span>
                            <Cpu size={12} aria-hidden="true" />{" "}
                            {formatMemory(activeSubmission.memoryKb)}
                          </span>
                        )}
                      </div>
                    </div>

                    {activeSubmission.verdict === "internal_error" && (
                      <p className="arena-penalty-note">
                        Infrastructure failure — this attempt does not add any competitive penalty
                        time.
                      </p>
                    )}

                    {activeSubmission.kind === "submit" && activeSubmission.hiddenSummary && (
                      <div className="arena-hidden-summary">
                        <Lock size={13} aria-hidden="true" />
                        <span>
                          Hidden tests: <strong>{activeSubmission.hiddenSummary.passed}</strong> /{" "}
                          <strong>{activeSubmission.hiddenSummary.total}</strong> passed
                          (confidential inputs and outputs are never disclosed).
                        </span>
                      </div>
                    )}

                    {diagnostics.length > 0 && (
                      <div className="arena-diagnostics-list">
                        <span className="arena-sample-label">Diagnostics (click to jump)</span>
                        <ul>
                          {diagnostics.map((diag, idx) => (
                            <li key={`${diag.line}-${diag.column}-${idx}`}>
                              <button
                                type="button"
                                className="arena-diag-btn"
                                onClick={() => handleJumpToDiagnostic(diag)}
                              >
                                <span className="arena-diag-loc">
                                  Ln {diag.line}, Col {diag.column}
                                </span>
                                <span>{diag.message}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {activeSubmission.compileOutput && (
                      <div className="arena-output-block">
                        <span className="arena-sample-label">Compiler output</span>
                        <pre className="arena-sample-pre">{activeSubmission.compileOutput}</pre>
                      </div>
                    )}

                    {activeSubmission.publicCaseResults.length > 0 && (
                      <div className="arena-public-cases">
                        {activeSubmission.publicCaseResults.map((caseRes) => {
                          const isCustomRun =
                            activeSubmission.kind === "run" &&
                            activeSubmission.customInput !== null;
                          return (
                            <div key={caseRes.orderIndex} className="arena-case-result-card">
                              <div className="arena-case-result-head">
                                <strong>
                                  {isCustomRun
                                    ? "Custom input"
                                    : `Public case ${caseRes.orderIndex + 1}`}
                                </strong>
                                <SubmissionVerdictBadge
                                  status="completed"
                                  verdict={caseRes.status}
                                />
                              </div>
                              {!isCustomRun && caseRes.expectedOutput !== null ? (
                                <OutputDiffView
                                  expectedOutput={caseRes.expectedOutput}
                                  actualOutput={caseRes.stdout ?? ""}
                                />
                              ) : (
                                <pre className="arena-sample-pre">
                                  {caseRes.stdout ?? "(no stdout)"}
                                </pre>
                              )}
                              {caseRes.stderr && (
                                <pre className="arena-sample-pre arena-stderr-pre">
                                  {caseRes.stderr}
                                </pre>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="arena-snapshot-toggle">
                      <button
                        type="button"
                        className="arena-mini-btn"
                        onClick={() => setSnapshotExpanded((v) => !v)}
                      >
                        {snapshotExpanded ? "Hide submitted code" : "View submitted code snapshot"}
                      </button>
                      <button
                        type="button"
                        className="arena-mini-btn"
                        onClick={() => void handleCopySubmissionSnapshot(activeSubmission)}
                      >
                        {copiedSnapshotId === activeSubmission.id ? (
                          <>
                            <Check size={12} aria-hidden="true" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy size={12} aria-hidden="true" /> Copy code
                          </>
                        )}
                      </button>
                    </div>
                    {snapshotExpanded && (
                      <pre className="arena-sample-pre">{activeSubmission.sourceCode}</pre>
                    )}
                  </div>
                )}
              </div>
            )}

            {outputTab === "history" && (
              <div className="arena-history-view">
                {submissions.length === 0 ? (
                  <p className="arena-empty-note">
                    No runs or submissions for Problem {problem.label} in this match yet.
                  </p>
                ) : (
                  <ul className="arena-history-list">
                    {submissions.map((item) => (
                      <li key={item.id} className="arena-history-row">
                        <button
                          type="button"
                          className="arena-history-btn"
                          onClick={() => void handleInspectSubmission(item.id)}
                          disabled={loadingSubmissionId === item.id}
                        >
                          <SubmissionVerdictBadge status={item.status} verdict={item.verdict} />
                          <span className="arena-kind-tag">
                            {item.kind === "submit" ? "Submit" : "Run"}
                          </span>
                          <span className="arena-lang-tag">
                            {LANGUAGE_EXECUTION_SPECS[item.language].label}
                          </span>
                          <span className="arena-history-time">
                            {formatTimestamp(item.createdAt)}
                          </span>
                          {loadingSubmissionId === item.id && (
                            <RefreshCw size={12} className="arena-spin" aria-hidden="true" />
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {resetDialogOpen && (
        <Dialog
          title={`Reset Problem ${problem.label} code?`}
          descriptionId="arena-reset-desc"
          onDismiss={() => setResetDialogOpen(false)}
          confirmation={{
            continueLabel: "Keep my code",
            leaveLabel: "Reset to starter",
            onLeave: () => void handleConfirmReset(),
          }}
        >
          <p id="arena-reset-desc">
            This replaces your {LANGUAGE_EXECUTION_SPECS[language].label} draft for Problem{" "}
            <strong>{problem.label}</strong> in this match with the starter template.
          </p>
        </Dialog>
      )}

      {resubmitDialogOpen && (
        <Dialog
          title={`Problem ${problem.label} is already solved`}
          descriptionId="arena-resubmit-desc"
          onDismiss={() => setResubmitDialogOpen(false)}
          confirmation={{
            continueLabel: "Cancel",
            leaveLabel: "Submit anyway",
            onLeave: () => {
              setResubmitDialogOpen(false);
              void executeCode("submit", { skipSolvedConfirm: true });
            },
          }}
        >
          <p id="arena-resubmit-desc">
            You already earned <strong>+{slotProgress?.pointsAwarded ?? 0} pts</strong> for Problem{" "}
            <strong>{problem.label}</strong>. Additional submissions will not change your points or
            penalty for this problem.
          </p>
        </Dialog>
      )}
    </div>
  );
}
