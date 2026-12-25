"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Clock,
  Flag,
  Focus,
  LayoutDashboard,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  SlidersHorizontal,
  Sun,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { leaveRoomAction } from "@/app/(account)/rooms/actions";
import { DifficultyBadge } from "@/components/practice/practice-badges";
import { MarkdownBlocks } from "@/components/practice/problem-statement";
import { RoomConnectionBadge } from "@/components/rooms/room-status-badges";
import { Dialog } from "@/components/ui/dialog";
import { Button, ButtonLink } from "@/components/ui/primitives";
import type { CodeDraftSnapshot, ExecutionLanguage, SubmissionListItem } from "@/config/execution";
import { isTerminalMatchStatus, type MatchSnapshot } from "@/config/matches";
import { useMatchRealtime } from "@/hooks/use-match-realtime";
import {
  exitBrowserFullscreen,
  isNativeFullscreenSupported,
  requestBrowserFullscreen,
} from "@/lib/execution/fullscreen";
import {
  clampFontSize,
  DEFAULT_EDITOR_PREFERENCES,
  EDITOR_PREFERENCES_KEY,
  loadEditorPreferences,
  MAX_EDITOR_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
  saveEditorPreferences,
  type EditorPreferences,
} from "@/lib/execution/workbench-state";
import {
  ARENA_LAYOUT_KEY,
  clampArenaEditorHeightPct,
  clampArenaLeftPct,
  clampArenaRightPct,
  computeSyncedRemainingMs,
  DEFAULT_ARENA_LAYOUT,
  formatMatchClockMs,
  loadArenaLayout,
  saveArenaLayout,
  shouldAcceptIncomingMatchSnapshot,
  shouldTriggerMatchBoundarySync,
  type ArenaLayoutPreferences,
} from "@/lib/matches/arena-state";
import type { MatchTerminalAccessOutcome } from "@/lib/matches/realtime-client";
import { MatchCountdownOverlay } from "./match-countdown-overlay";
import { MatchProblemEditor, type CompetitiveExecutionInfo } from "./match-problem-editor";
import { MatchResultsView } from "./match-results-view";
import { MatchStandingsPanel } from "./match-standings-panel";

type MobileArenaTab = "problem" | "editor" | "results" | "standings";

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

const ARENA_LAYOUT_LISTENERS = new Set<() => void>();
let cachedArenaLayoutRaw: string | null = null;
let cachedArenaLayoutValue: ArenaLayoutPreferences = DEFAULT_ARENA_LAYOUT;

function subscribeArenaLayout(listener: () => void) {
  ARENA_LAYOUT_LISTENERS.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    ARENA_LAYOUT_LISTENERS.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function getClientArenaLayoutSnapshot(): ArenaLayoutPreferences {
  try {
    const raw = window.localStorage.getItem(ARENA_LAYOUT_KEY);
    if (raw === cachedArenaLayoutRaw) return cachedArenaLayoutValue;
    cachedArenaLayoutRaw = raw;
    cachedArenaLayoutValue = loadArenaLayout(window.localStorage);
    return cachedArenaLayoutValue;
  } catch {
    return DEFAULT_ARENA_LAYOUT;
  }
}

function getServerArenaLayoutSnapshot(): ArenaLayoutPreferences {
  return DEFAULT_ARENA_LAYOUT;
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

export function MatchArena({
  initialMatch,
  initialLanguage,
  initialDraftsByProblemId,
  initialSubmissions,
  executionInfo,
}: {
  initialMatch: MatchSnapshot;
  initialLanguage: ExecutionLanguage;
  initialDraftsByProblemId: Record<string, CodeDraftSnapshot[]>;
  initialSubmissions: SubmissionListItem[];
  executionInfo: CompetitiveExecutionInfo;
}) {
  const router = useRouter();
  const [match, setMatch] = useState<MatchSnapshot>(initialMatch);
  const latestMatchRef = useRef<MatchSnapshot>(initialMatch);

  const [selectedSlotIndex, setSelectedSlotIndex] = useState(0);
  const [mobileTab, setMobileTab] = useState<MobileArenaTab>("problem");
  const [draftsByProblemId, setDraftsByProblemId] =
    useState<Record<string, CodeDraftSnapshot[]>>(initialDraftsByProblemId);
  const [submissions, setSubmissions] = useState<SubmissionListItem[]>(initialSubmissions);
  const [editorFocusMode, setEditorFocusMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [forfeitDialogOpen, setForfeitDialogOpen] = useState(false);
  const [forfeiting, setForfeiting] = useState(false);
  const [forfeitError, setForfeitError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [syncIssue, setSyncIssue] = useState<string | null>(null);
  const [accessRevoked, setAccessRevoked] = useState<MatchTerminalAccessOutcome | null>(null);

  const preferences = useSyncExternalStore(
    subscribeEditorPreferences,
    getClientEditorPreferencesSnapshot,
    getServerEditorPreferencesSnapshot,
  );
  const layout = useSyncExternalStore(
    subscribeArenaLayout,
    getClientArenaLayoutSnapshot,
    getServerArenaLayoutSnapshot,
  );
  const isNativeFullscreen = useSyncExternalStore(
    subscribeNativeFullscreen,
    getClientNativeFullscreenSnapshot,
    getServerNativeFullscreenSnapshot,
  );

  const gridRef = useRef<HTMLDivElement>(null);
  const settingsWrapRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef(layout);
  const lastBoundarySyncAtRef = useRef<number>(0);
  // Presentation-only synchronized timer (reconciles against server via triggerSyncNow at phase boundaries).
  const [nowMs, setNowMs] = useState(() => Date.parse(initialMatch.serverNow) || Date.now());

  useEffect(() => {
    layoutRef.current = layout;
  }, [layout]);

  const handleIncomingSnapshot = useCallback((incoming: MatchSnapshot) => {
    if (!shouldAcceptIncomingMatchSnapshot(latestMatchRef.current, incoming)) {
      return;
    }
    if (incoming.status !== latestMatchRef.current.status) {
      lastBoundarySyncAtRef.current = 0;
    }
    latestMatchRef.current = incoming;
    setMatch(incoming);
    setNowMs(Date.now());
  }, []);

  const { connectionState, presenceAvailable, presenceByUser, clockOffsetMs, triggerSyncNow } =
    useMatchRealtime({
      matchId: initialMatch.id,
      roomCode: initialMatch.roomCode,
      enabled: !accessRevoked && !isTerminalMatchStatus(match.status),
      latestMatchRef,
      onSnapshot: handleIncomingSnapshot,
      onAccessRevoked: (outcome) => setAccessRevoked(outcome),
      onSyncIssueChange: (issue) => setSyncIssue(issue),
    });

  const clockOffsetRef = useRef(clockOffsetMs);
  useEffect(() => {
    clockOffsetRef.current = clockOffsetMs;
  }, [clockOffsetMs]);

  useEffect(() => {
    if (isTerminalMatchStatus(match.status) || accessRevoked) return;
    const intervalMs = match.status === "countdown" ? 200 : 1_000;
    const tick = () => {
      if (document.hidden) return;
      const currentNow = Date.now();
      setNowMs(currentNow);

      const currentMatch = latestMatchRef.current;
      if (
        shouldTriggerMatchBoundarySync({
          status: currentMatch.status,
          countdownEndsAt: currentMatch.countdownEndsAt,
          endsAt: currentMatch.endsAt,
          finalizationGraceEndsAt: currentMatch.finalizationGraceEndsAt,
          nowMs: currentNow,
          clockOffsetMs: clockOffsetRef.current,
          lastBoundarySyncAtMs: lastBoundarySyncAtRef.current,
        })
      ) {
        lastBoundarySyncAtRef.current = currentNow;
        triggerSyncNow();
      }
    };
    const onVisibility = () => {
      if (!document.hidden) {
        tick();
      }
    };
    const timer = setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [accessRevoked, match.status, triggerSyncNow]);

  // Close settings popover or Editor Focus Mode on Escape / outside click.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (
        settingsOpen &&
        event.target instanceof Node &&
        !settingsWrapRef.current?.contains(event.target)
      ) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector("dialog[open]")) return;
      if (settingsOpen) {
        setSettingsOpen(false);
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
  }, [editorFocusMode, settingsOpen]);

  const updatePreferences = useCallback(
    (patch: Partial<EditorPreferences>) => {
      const next: EditorPreferences = {
        ...preferences,
        ...patch,
        fontSize:
          patch.fontSize !== undefined ? clampFontSize(patch.fontSize) : preferences.fontSize,
      };
      cachedPrefsValue = next;
      cachedPrefsRaw = JSON.stringify(next);
      saveEditorPreferences(next, window.localStorage);
      for (const listener of PREFS_LISTENERS) listener();
    },
    [preferences],
  );

  const updateLayout = useCallback((patch: Partial<ArenaLayoutPreferences>) => {
    const prev = layoutRef.current;
    const next: ArenaLayoutPreferences = {
      leftWidthPct:
        patch.leftWidthPct !== undefined
          ? clampArenaLeftPct(patch.leftWidthPct)
          : prev.leftWidthPct,
      rightWidthPct:
        patch.rightWidthPct !== undefined
          ? clampArenaRightPct(patch.rightWidthPct)
          : prev.rightWidthPct,
      editorHeightPct:
        patch.editorHeightPct !== undefined
          ? clampArenaEditorHeightPct(patch.editorHeightPct)
          : prev.editorHeightPct,
      leftCollapsed: patch.leftCollapsed !== undefined ? patch.leftCollapsed : prev.leftCollapsed,
      rightCollapsed:
        patch.rightCollapsed !== undefined ? patch.rightCollapsed : prev.rightCollapsed,
      outputCollapsed:
        patch.outputCollapsed !== undefined ? patch.outputCollapsed : prev.outputCollapsed,
    };
    cachedArenaLayoutValue = next;
    cachedArenaLayoutRaw = JSON.stringify(next);
    saveArenaLayout(window.localStorage, next);
    for (const listener of ARENA_LAYOUT_LISTENERS) listener();
  }, []);

  function toggleTheme() {
    const root = document.documentElement;
    const nextTheme = root.dataset.theme === "light" ? "dark" : "light";
    root.dataset.theme = nextTheme;
    try {
      window.localStorage.setItem("outcode-theme", nextTheme);
    } catch {
      // Ignore blocked storage.
    }
  }

  async function handleToggleNativeFullscreen() {
    if (document.fullscreenElement) {
      await exitBrowserFullscreen();
    } else if (isNativeFullscreenSupported()) {
      await requestBrowserFullscreen();
    }
  }

  async function handleCancelMatch() {
    if (cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(match.id)}/cancel`, {
        method: "POST",
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        error?: string;
        match?: MatchSnapshot;
      };
      if (!res.ok || data.status !== "ok") {
        setCancelError(data.error ?? "Could not cancel the match.");
        triggerSyncNow();
        return;
      }
      if (data.match) {
        handleIncomingSnapshot(data.match);
      }
      router.push(`/rooms/${match.roomCode}`);
      router.refresh();
    } catch {
      setCancelError("Network error while cancelling match.");
    } finally {
      setCancelling(false);
    }
  }

  async function handleConfirmForfeit() {
    if (forfeiting) return;
    setForfeiting(true);
    setForfeitError(null);
    setForfeitDialogOpen(false);
    try {
      const result = await leaveRoomAction({ code: match.roomCode });
      if (
        result.status === "left" ||
        result.status === "not_member" ||
        result.status === "closed"
      ) {
        triggerSyncNow();
        return;
      }
      setForfeitError(
        result.status === "invalid" ? result.error : "Could not forfeit right now. Try again.",
      );
    } catch {
      setForfeitError("Could not forfeit right now. Try again.");
    } finally {
      setForfeiting(false);
    }
  }

  const handleDraftChanged = useCallback(
    (problemId: string, language: ExecutionLanguage, draft: CodeDraftSnapshot | null) => {
      setDraftsByProblemId((prev) => {
        const existing = prev[problemId] ?? [];
        const filtered = existing.filter((d) => d.language !== language);
        return {
          ...prev,
          [problemId]: draft ? [...filtered, draft] : filtered,
        };
      });
    },
    [],
  );

  const handleSubmissionUpdated = useCallback((item: SubmissionListItem) => {
    setSubmissions((prev) => {
      const idx = prev.findIndex((existing) => existing.id === item.id);
      if (idx === -1) return [item, ...prev].slice(0, 60);
      const next = [...prev];
      next[idx] = item;
      return next;
    });
  }, []);

  function startHorizontalResize(
    side: "left" | "right",
    event: React.PointerEvent<HTMLDivElement>,
  ) {
    const container = gridRef.current;
    if (!container) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = container.getBoundingClientRect();

    const onMove = (moveEvent: PointerEvent) => {
      if (rect.width <= 0) return;
      if (side === "left") {
        const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
        updateLayout({ leftWidthPct: pct });
      } else {
        const pct = ((rect.right - moveEvent.clientX) / rect.width) * 100;
        updateLayout({ rightWidthPct: pct });
      }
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

  const remainingCountdownMs = useMemo(
    () =>
      match.status === "countdown"
        ? computeSyncedRemainingMs(match.countdownEndsAt, nowMs, clockOffsetMs)
        : 0,
    [clockOffsetMs, match.countdownEndsAt, match.status, nowMs],
  );

  const remainingActiveMs = useMemo(
    () =>
      match.status === "active" ? computeSyncedRemainingMs(match.endsAt, nowMs, clockOffsetMs) : 0,
    [clockOffsetMs, match.endsAt, match.status, nowMs],
  );

  const viewerStanding = useMemo(
    () => match.standings.entries.find((e) => e.userId === match.viewer.userId) ?? null,
    [match.standings.entries, match.viewer.userId],
  );

  const activePlayerCount = useMemo(
    () => match.participants.filter((p) => p.status === "active").length,
    [match.participants],
  );

  // Access revoked / session expired fallback
  if (accessRevoked) {
    const isAuthIssue =
      accessRevoked.kind === "unauthorized" || accessRevoked.kind === "profile_required";
    return (
      <div className="arena-results-shell">
        <section className="arena-results-card" role="alert">
          <h1>
            {accessRevoked.kind === "unauthorized"
              ? "Session expired"
              : accessRevoked.kind === "profile_required"
                ? "Complete your profile"
                : accessRevoked.kind === "forbidden"
                  ? "Match access ended"
                  : "Match not found"}
          </h1>
          <p className="arena-results-subtitle">
            {accessRevoked.kind === "unauthorized"
              ? "Your session has expired. Sign in again to return to this match."
              : accessRevoked.kind === "profile_required"
                ? "Finish setting up your player profile to continue."
                : "You no longer have access to this competitive match."}
          </p>
          <div className="arena-results-actions">
            {isAuthIssue ? (
              <ButtonLink
                href={
                  accessRevoked.kind === "profile_required"
                    ? "/setup"
                    : `/login?next=/matches/${match.id}`
                }
              >
                {accessRevoked.kind === "profile_required" ? "Go to profile setup" : "Sign in"}
              </ButtonLink>
            ) : (
              <ButtonLink href="/rooms">Back to Rooms</ButtonLink>
            )}
            <ButtonLink href="/dashboard" variant="secondary">
              <LayoutDashboard size={16} aria-hidden="true" />
              Dashboard
            </ButtonLink>
          </div>
        </section>
      </div>
    );
  }

  // Countdown phase (problem details remain locked on server and hidden in UI)
  if (match.status === "countdown") {
    return (
      <MatchCountdownOverlay
        match={match}
        remainingCountdownMs={remainingCountdownMs}
        connectionState={connectionState}
        presenceAvailable={presenceAvailable}
        presenceByUser={presenceByUser}
        cancelling={cancelling}
        cancelError={cancelError}
        onCancelMatch={() => void handleCancelMatch()}
      />
    );
  }

  // Finalizing, Completed, Cancelled, Failed phases
  if (
    match.status === "finalizing" ||
    match.status === "completed" ||
    match.status === "cancelled" ||
    match.status === "failed"
  ) {
    return <MatchResultsView match={match} />;
  }

  // Active match arena
  const selectedProblem = match.problems[selectedSlotIndex] ?? match.problems[0];
  const unlockedProblem = selectedProblem && !selectedProblem.locked ? selectedProblem : null;
  const selectedSlotProgress =
    viewerStanding?.problemProgress.find((p) => p.slotIndex === selectedSlotIndex) ?? null;

  const effectiveLeftCollapsed = editorFocusMode || layout.leftCollapsed;
  const effectiveRightCollapsed = editorFocusMode || layout.rightCollapsed;
  const effectiveOutputCollapsed = editorFocusMode || layout.outputCollapsed;

  const timerTone =
    remainingActiveMs <= 30_000 ? "danger" : remainingActiveMs <= 120_000 ? "warning" : "normal";

  const selectedProblemSubmissions = unlockedProblem
    ? submissions.filter((s) => s.problemId === unlockedProblem.problemId)
    : [];

  return (
    <div
      className="arena-shell"
      data-mobile-tab={mobileTab}
      data-left-collapsed={effectiveLeftCollapsed ? "true" : "false"}
      data-right-collapsed={effectiveRightCollapsed ? "true" : "false"}
      data-output-collapsed={effectiveOutputCollapsed ? "true" : "false"}
      data-focus-mode={editorFocusMode ? "true" : "false"}
    >
      {/* Compact arena header */}
      <header className="arena-header">
        <div className="arena-header-left">
          <span className="arena-mode-badge">
            <Zap size={13} aria-hidden="true" />
            Code Rush
          </span>
          <span className="arena-room-tag">Room {match.roomCode}</span>
          <span className="arena-divider" aria-hidden="true" />
          <div
            className="arena-timer-pill"
            data-tone={timerTone}
            aria-label={`Time remaining ${formatMatchClockMs(remainingActiveMs)}`}
          >
            <Clock size={14} aria-hidden="true" />
            <span>{formatMatchClockMs(remainingActiveMs)}</span>
          </div>
          <RoomConnectionBadge state={connectionState} />
          <span
            className="arena-players-pill"
            title={`${activePlayerCount} of ${match.participants.length} players active`}
          >
            <Users size={13} aria-hidden="true" />
            <span>
              {activePlayerCount}/{match.participants.length}
            </span>
          </span>
        </div>

        <div className="arena-header-right">
          <button
            type="button"
            className="arena-icon-btn arena-desktop-only"
            onClick={() => {
              if (editorFocusMode) {
                setEditorFocusMode(false);
                updateLayout({ leftCollapsed: false });
              } else {
                updateLayout({ leftCollapsed: !layout.leftCollapsed });
              }
            }}
            aria-label={effectiveLeftCollapsed ? "Show problem panel" : "Hide problem panel"}
            title={effectiveLeftCollapsed ? "Show problem panel" : "Hide problem panel"}
          >
            {effectiveLeftCollapsed ? (
              <PanelLeftOpen size={15} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={15} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className="arena-icon-btn arena-desktop-only"
            onClick={() => {
              if (editorFocusMode) {
                setEditorFocusMode(false);
                updateLayout({ rightCollapsed: false });
              } else {
                updateLayout({ rightCollapsed: !layout.rightCollapsed });
              }
            }}
            aria-label={effectiveRightCollapsed ? "Show standings panel" : "Hide standings panel"}
            title={effectiveRightCollapsed ? "Show standings panel" : "Hide standings panel"}
          >
            {effectiveRightCollapsed ? (
              <PanelRightOpen size={15} aria-hidden="true" />
            ) : (
              <PanelRightClose size={15} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className="arena-icon-btn arena-desktop-only"
            data-active={editorFocusMode ? "true" : "false"}
            onClick={() => setEditorFocusMode((v) => !v)}
            aria-label={editorFocusMode ? "Exit editor focus mode" : "Enter editor focus mode"}
            title="Editor focus mode (Esc to exit)"
          >
            <Focus size={15} aria-hidden="true" />
          </button>

          <div className="arena-popover-wrap" ref={settingsWrapRef}>
            <button
              type="button"
              className="arena-icon-btn"
              aria-expanded={settingsOpen}
              aria-label="Editor preferences"
              title="Editor preferences"
              onClick={() => setSettingsOpen((v) => !v)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
            </button>
            {settingsOpen && (
              <div className="arena-settings-popover" role="region" aria-label="Editor preferences">
                <div className="arena-pref-row">
                  <span>Font size</span>
                  <div className="arena-pref-stepper">
                    <button
                      type="button"
                      className="arena-mini-btn"
                      aria-label="Decrease font size"
                      disabled={preferences.fontSize <= MIN_EDITOR_FONT_SIZE}
                      onClick={() => updatePreferences({ fontSize: preferences.fontSize - 1 })}
                    >
                      <Minus size={12} aria-hidden="true" />
                    </button>
                    <span>{preferences.fontSize}px</span>
                    <button
                      type="button"
                      className="arena-mini-btn"
                      aria-label="Increase font size"
                      disabled={preferences.fontSize >= MAX_EDITOR_FONT_SIZE}
                      onClick={() => updatePreferences({ fontSize: preferences.fontSize + 1 })}
                    >
                      <Plus size={12} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className="arena-pref-row">
                  <span>Tab size</span>
                  <div className="arena-pref-stepper">
                    {([2, 4] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        className="arena-mini-btn"
                        data-active={preferences.tabSize === sz ? "true" : "false"}
                        onClick={() => updatePreferences({ tabSize: sz })}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="arena-pref-check">
                  <input
                    type="checkbox"
                    checked={preferences.wordWrap === "on"}
                    onChange={(e) =>
                      updatePreferences({ wordWrap: e.target.checked ? "on" : "off" })
                    }
                  />
                  <span>Word wrap</span>
                </label>
                <label className="arena-pref-check">
                  <input
                    type="checkbox"
                    checked={preferences.minimap}
                    onChange={(e) => updatePreferences({ minimap: e.target.checked })}
                  />
                  <span>Show minimap</span>
                </label>
              </div>
            )}
          </div>

          <button
            type="button"
            className="arena-icon-btn"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            title="Toggle dark/light theme"
          >
            <Sun size={15} className="arena-sun-icon" aria-hidden="true" />
            <Moon size={15} className="arena-moon-icon" aria-hidden="true" />
          </button>

          <button
            type="button"
            className="arena-icon-btn arena-desktop-only"
            onClick={() => void handleToggleNativeFullscreen()}
            aria-label={isNativeFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            title={isNativeFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          >
            {isNativeFullscreen ? (
              <Minimize2 size={15} aria-hidden="true" />
            ) : (
              <Maximize2 size={15} aria-hidden="true" />
            )}
          </button>

          {match.viewer.status === "active" && (
            <Button
              variant="secondary"
              className="arena-forfeit-btn"
              onClick={() => setForfeitDialogOpen(true)}
              loading={forfeiting}
              disabled={forfeiting}
              aria-label="Forfeit match"
            >
              <Flag size={13} aria-hidden="true" />
              <span>Forfeit</span>
            </Button>
          )}
        </div>
      </header>

      {/* Non-blocking banners for sync issues or viewer forfeiture */}
      {(syncIssue || forfeitError || match.viewer.status === "forfeited") && (
        <div className="arena-top-alerts">
          {match.viewer.status === "forfeited" && (
            <div className="arena-inline-banner" data-tone="warning" role="status">
              <Flag size={14} aria-hidden="true" />
              <span>
                You forfeited this match. Coding and submissions are disabled; final results will
                appear once the match finishes.
              </span>
            </div>
          )}
          {syncIssue && (
            <div className="arena-inline-banner" data-tone="info" role="status">
              <AlertCircle size={14} aria-hidden="true" />
              <span>{syncIssue}</span>
            </div>
          )}
          {forfeitError && (
            <div className="arena-inline-banner" data-tone="danger" role="alert">
              <AlertCircle size={14} aria-hidden="true" />
              <span>{forfeitError}</span>
            </div>
          )}
        </div>
      )}

      {/* Mobile / tablet tab navigation (< 1024px) */}
      <div className="arena-mobile-tabs" role="tablist" aria-label="Match arena sections">
        {(
          [
            { id: "problem", label: `Problem ${selectedProblem?.label ?? "A"}` },
            { id: "editor", label: "Code" },
            { id: "results", label: "Results" },
            { id: "standings", label: "Standings" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={mobileTab === tab.id}
            className="arena-mobile-tab-btn"
            data-active={mobileTab === tab.id ? "true" : "false"}
            onClick={() => setMobileTab(tab.id)}
          >
            {tab.id === "standings" && (
              <Trophy size={13} className="arena-mobile-tab-icon" aria-hidden="true" />
            )}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Main 3-pane desktop arena */}
      <div
        ref={gridRef}
        className="arena-grid"
        style={
          {
            "--arena-left-pct": `${layout.leftWidthPct}%`,
            "--arena-right-pct": `${layout.rightWidthPct}%`,
          } as React.CSSProperties
        }
      >
        {/* Left pane: Problem switcher + description */}
        <section className="arena-left-pane" aria-label="Match problems">
          <div className="arena-problem-switcher" role="tablist" aria-label="Select match problem">
            {match.problems.map((slot) => {
              const prog = viewerStanding?.problemProgress.find(
                (p) => p.slotIndex === slot.slotIndex,
              );
              return (
                <button
                  key={slot.slotIndex}
                  type="button"
                  role="tab"
                  aria-selected={selectedSlotIndex === slot.slotIndex}
                  className="arena-problem-tab"
                  data-solved={prog?.solved ? "true" : "false"}
                  onClick={() => setSelectedSlotIndex(slot.slotIndex)}
                >
                  <span className="arena-problem-tab-letter">{slot.label}</span>
                  <span className="arena-problem-tab-pts">{slot.pointsPossible}</span>
                  {prog?.solved && <Check size={12} aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          {unlockedProblem ? (
            <div className="arena-problem-body">
              <div className="arena-problem-head">
                <div className="arena-problem-badges">
                  <span className="arena-slot-letter">{unlockedProblem.label}</span>
                  <DifficultyBadge difficulty={unlockedProblem.difficulty} />
                  <span className="arena-slot-pts">{unlockedProblem.pointsPossible} pts</span>
                  <span className="arena-rev-tag">v{unlockedProblem.problemVersion}</span>
                </div>
                <h1 className="arena-problem-title">{unlockedProblem.title}</h1>
                <p className="arena-limits-note">
                  Base limits: {unlockedProblem.baseTimeLimitMs} ms ·{" "}
                  {Math.round(unlockedProblem.baseMemoryLimitKb / 1024)} MB ·{" "}
                  {unlockedProblem.publicTestCases.length} public /{" "}
                  {unlockedProblem.hiddenTestCount} hidden tests
                </p>
              </div>

              <div className="arena-statement-wrap">
                <MarkdownBlocks markdown={unlockedProblem.statementMd} />
              </div>

              {unlockedProblem.constraintsMd && (
                <div className="arena-constraints-box">
                  <h2>Constraints</h2>
                  <MarkdownBlocks markdown={unlockedProblem.constraintsMd} />
                </div>
              )}

              {unlockedProblem.publicTestCases.length > 0 && (
                <div className="arena-examples-box">
                  <h2>Examples</h2>
                  {unlockedProblem.publicTestCases.map((tc, idx) => (
                    <div key={tc.orderIndex} className="arena-example-card">
                      <span className="arena-example-title">Example {idx + 1}</span>
                      <div className="arena-example-io">
                        <div>
                          <span className="arena-sample-label">Input</span>
                          <pre className="arena-sample-pre">{tc.input || "(empty)"}</pre>
                        </div>
                        <div>
                          <span className="arena-sample-label">Output</span>
                          <pre className="arena-sample-pre">{tc.expectedOutput}</pre>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="arena-problem-body">
              <p className="arena-empty-note">Unlocking problem details…</p>
            </div>
          )}
        </section>

        {/* Left splitter */}
        {!effectiveLeftCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize problem panel"
            aria-valuenow={layout.leftWidthPct}
            aria-valuemin={18}
            aria-valuemax={40}
            tabIndex={0}
            className="arena-splitter-v arena-splitter-left"
            onPointerDown={(e) => startHorizontalResize("left", e)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                updateLayout({ leftWidthPct: layout.leftWidthPct - 2 });
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                updateLayout({ leftWidthPct: layout.leftWidthPct + 2 });
              }
            }}
          />
        )}

        {/* Center pane: Monaco editor + output panel (keyed by match+problem for independent drafts) */}
        {unlockedProblem ? (
          <MatchProblemEditor
            key={`${match.id}:${unlockedProblem.problemId}`}
            userId={match.viewer.userId}
            matchId={match.id}
            matchStatus={match.status}
            canSubmit={match.viewer.canSubmit}
            executionInfo={executionInfo}
            problem={unlockedProblem}
            initialLanguage={initialLanguage}
            initialDrafts={draftsByProblemId[unlockedProblem.problemId] ?? []}
            submissions={selectedProblemSubmissions}
            slotProgress={selectedSlotProgress}
            preferences={preferences}
            editorHeightPct={layout.editorHeightPct}
            outputCollapsed={effectiveOutputCollapsed}
            onToggleOutput={() => {
              if (editorFocusMode) {
                setEditorFocusMode(false);
                updateLayout({ outputCollapsed: false });
              } else {
                updateLayout({ outputCollapsed: !layout.outputCollapsed });
              }
            }}
            onResizeEditorHeight={(pct) => updateLayout({ editorHeightPct: pct })}
            onDraftChanged={handleDraftChanged}
            onSubmissionUpdated={handleSubmissionUpdated}
            onTriggerMatchSync={triggerSyncNow}
            onFocusResultsMobile={() => setMobileTab("results")}
            onFocusEditorMobile={() => setMobileTab("editor")}
          />
        ) : (
          <div className="arena-center-col">
            <div className="practice-editor-loading" role="status">
              Loading match problem…
            </div>
          </div>
        )}

        {/* Right splitter */}
        {!effectiveRightCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize standings panel"
            aria-valuenow={layout.rightWidthPct}
            aria-valuemin={16}
            aria-valuemax={34}
            tabIndex={0}
            className="arena-splitter-v arena-splitter-right"
            onPointerDown={(e) => startHorizontalResize("right", e)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                updateLayout({ rightWidthPct: layout.rightWidthPct + 2 });
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                updateLayout({ rightWidthPct: layout.rightWidthPct - 2 });
              }
            }}
          />
        )}

        {/* Right pane: Live standings */}
        <MatchStandingsPanel
          roomCode={match.roomCode}
          viewerUserId={match.viewer.userId}
          standings={match.standings}
          rules={match.rules}
          presenceAvailable={presenceAvailable}
          presenceByUser={presenceByUser}
          onSelectSlot={(slotIndex) => {
            setSelectedSlotIndex(slotIndex);
            setMobileTab("problem");
          }}
          activeSlotIndex={selectedSlotIndex}
        />
      </div>

      {/* Explicit forfeit confirmation dialog */}
      {forfeitDialogOpen && (
        <Dialog
          title="Forfeit this match?"
          descriptionId="forfeit-match-desc"
          onDismiss={() => setForfeitDialogOpen(false)}
          confirmation={{
            continueLabel: "Keep competing",
            leaveLabel: "Forfeit match",
            onLeave: () => void handleConfirmForfeit(),
          }}
        >
          <p id="forfeit-match-desc">
            Forfeiting leaves room <strong>{match.roomCode}</strong> and marks you as{" "}
            <strong>Forfeited</strong>. Forfeited participants rank below active players and cannot
            submit further solutions in this match.
          </p>
        </Dialog>
      )}
    </div>
  );
}
