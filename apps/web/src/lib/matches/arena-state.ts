import {
  isTerminalMatchStatus,
  type MatchSnapshot,
  type MatchStandingEntry,
  type MatchStandingsSnapshot,
  type MatchStatus,
} from "../../config/matches";

export const ARENA_LAYOUT_KEY = "outcode-arena-layout:v1";

export type ArenaLayoutPreferences = {
  leftWidthPct: number;
  rightWidthPct: number;
  editorHeightPct: number;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  outputCollapsed: boolean;
};

export const DEFAULT_ARENA_LAYOUT: ArenaLayoutPreferences = {
  leftWidthPct: 28,
  rightWidthPct: 22,
  editorHeightPct: 62,
  leftCollapsed: false,
  rightCollapsed: false,
  outputCollapsed: false,
};

export function clampArenaLeftPct(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ARENA_LAYOUT.leftWidthPct;
  return Math.max(18, Math.min(40, Math.round(value)));
}

export function clampArenaRightPct(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ARENA_LAYOUT.rightWidthPct;
  return Math.max(16, Math.min(34, Math.round(value)));
}

export function clampArenaEditorHeightPct(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ARENA_LAYOUT.editorHeightPct;
  return Math.max(30, Math.min(82, Math.round(value)));
}

export function loadArenaLayout(storage: Storage | null | undefined): ArenaLayoutPreferences {
  if (!storage) return DEFAULT_ARENA_LAYOUT;
  try {
    const raw = storage.getItem(ARENA_LAYOUT_KEY);
    if (!raw) return DEFAULT_ARENA_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<ArenaLayoutPreferences>;
    return {
      leftWidthPct: clampArenaLeftPct(parsed.leftWidthPct ?? DEFAULT_ARENA_LAYOUT.leftWidthPct),
      rightWidthPct: clampArenaRightPct(parsed.rightWidthPct ?? DEFAULT_ARENA_LAYOUT.rightWidthPct),
      editorHeightPct: clampArenaEditorHeightPct(
        parsed.editorHeightPct ?? DEFAULT_ARENA_LAYOUT.editorHeightPct,
      ),
      leftCollapsed: parsed.leftCollapsed === true,
      rightCollapsed: parsed.rightCollapsed === true,
      outputCollapsed: parsed.outputCollapsed === true,
    };
  } catch {
    return DEFAULT_ARENA_LAYOUT;
  }
}

export function saveArenaLayout(
  storage: Storage | null | undefined,
  layout: ArenaLayoutPreferences,
): void {
  if (!storage) return;
  try {
    storage.setItem(ARENA_LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota or blocked storage errors.
  }
}

/**
 * Computes synchronized remaining milliseconds until a server-persisted deadline ISO
 * using RTT-compensated `clockOffsetMs` (strictly for presentation; server remains authoritative).
 */
export function computeSyncedRemainingMs(
  targetIso: string,
  nowMs: number,
  clockOffsetMs: number,
): number {
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs)) return 0;
  return Math.max(0, targetMs - (nowMs + clockOffsetMs));
}

export function formatMatchClockMs(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1_000));
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatPenaltyDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3_600);
  const minutes = Math.floor((safe % 3_600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatMatchDuration(startedAtIso: string, endedAtIso: string | null): string {
  const startMs = Date.parse(startedAtIso);
  const endMs = endedAtIso ? Date.parse(endedAtIso) : Number.NaN;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return "—";
  }
  return formatPenaltyDuration(Math.floor((endMs - startMs) / 1_000));
}

/**
 * Monotonic version + terminal immutability guard:
 * - Rejects responses for a different matchId.
 * - Never allows a stale request or notification to reopen a terminal match (`completed`, `cancelled`, `failed`).
 * - Rejects lower-version snapshots.
 */
export function shouldAcceptIncomingMatchSnapshot(
  current: Pick<MatchSnapshot, "id" | "version" | "status">,
  incoming: Pick<MatchSnapshot, "id" | "version" | "status">,
): boolean {
  if (incoming.id !== current.id) return false;
  if (isTerminalMatchStatus(current.status)) {
    // Once terminal, never reopen or overwrite with non-terminal or older snapshots.
    if (!isTerminalMatchStatus(incoming.status)) return false;
    return incoming.version > current.version;
  }
  return incoming.version >= current.version;
}

export type MatchWinnerSummary = {
  winners: MatchStandingEntry[];
  isTie: boolean;
  hasPositiveScore: boolean;
};

export function resolveMatchWinners(standings: MatchStandingsSnapshot): MatchWinnerSummary {
  const activeRankOne = standings.entries.filter((e) => e.status === "active" && e.rank === 1);
  if (activeRankOne.length === 0) {
    return { winners: [], isTie: false, hasPositiveScore: false };
  }
  return {
    winners: activeRankOne,
    isTie: activeRankOne.length > 1,
    hasPositiveScore: activeRankOne[0].totalScore > 0,
  };
}

export const BOUNDARY_SYNC_RETRY_MS = 1_000;

/**
 * Decides whether the client presentation ticker should trigger a bounded server
 * reconciliation at a lifecycle boundary (`countdown -> active`, `active -> finalizing/completed`,
 * or `finalizing -> completed`). Retries at most once per `BOUNDARY_SYNC_RETRY_MS` if an
 * earlier sync landed milliseconds ahead of the server's authoritative `clock_timestamp()`.
 */
export function shouldTriggerMatchBoundarySync(params: {
  status: MatchStatus;
  countdownEndsAt: string;
  endsAt: string;
  finalizationGraceEndsAt: string;
  nowMs: number;
  clockOffsetMs: number;
  lastBoundarySyncAtMs: number;
  retryIntervalMs?: number;
}): boolean {
  const retryMs = params.retryIntervalMs ?? BOUNDARY_SYNC_RETRY_MS;
  if (params.nowMs - params.lastBoundarySyncAtMs < retryMs) {
    return false;
  }
  if (params.status === "countdown") {
    return (
      computeSyncedRemainingMs(params.countdownEndsAt, params.nowMs, params.clockOffsetMs) <= 0
    );
  }
  if (params.status === "active") {
    return computeSyncedRemainingMs(params.endsAt, params.nowMs, params.clockOffsetMs) <= 0;
  }
  if (params.status === "finalizing") {
    return (
      computeSyncedRemainingMs(
        params.finalizationGraceEndsAt,
        params.nowMs,
        params.clockOffsetMs,
      ) <= 0
    );
  }
  return false;
}

export function formatEndReasonLabel(endReason: string | null, status: MatchStatus): string {
  if (status === "finalizing") {
    return "Finalizing pre-deadline submissions";
  }
  switch (endReason) {
    case "all_solved":
      return "All remaining players solved every problem";
    case "time_expired":
      return "Match clock expired";
    case "opponent_forfeited":
      return "Completed after opponent forfeiture";
    case "finalization_grace_expired":
      return "Finalization grace window elapsed";
    case "host_cancelled":
      return "Cancelled by host during countdown";
    case "insufficient_participants":
      return "Cancelled — not enough active players";
    case "all_participants_forfeited":
      return "Cancelled — all players forfeited";
    case "room_closed":
      return "Room was closed";
    case "room_expired":
      return "Room expired";
    default:
      if (status === "completed") return "Match completed";
      if (status === "cancelled") return "Match cancelled";
      if (status === "failed") return "Match ended due to an execution fault";
      return "In progress";
  }
}
