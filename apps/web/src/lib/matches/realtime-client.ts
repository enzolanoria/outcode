import {
  clockSyncResponseSchema,
  computeClockOffsetMs,
  matchChangedEventSchema,
  roomBridgeStatusEventSchema,
  roomPresenceEventSchema,
  roomSubscribedAckSchema,
  type ClientToServerEvents,
  type PresenceStatus,
  type ServerToClientEvents,
} from "@outcode/realtime-contracts";
import { io as createSocketIoClient, type Socket } from "socket.io-client";
import { isTerminalMatchStatus, type MatchSnapshot } from "../../config/matches";
import type { RealtimeConnectionState } from "../rooms/realtime-client";
import { ROOM_POLL_INTERVAL_MS, ROOM_POLL_TIMEOUT_MS } from "../rooms/sync";
import { shouldAcceptIncomingMatchSnapshot } from "./arena-state";

export const MATCH_REALTIME_HEARTBEAT_MS = 20_000;
export const MATCH_RECONNECT_BASE_MS = 1_000;
export const MATCH_RECONNECT_MAX_MS = 15_000;

export type MatchRealtimeUiState = {
  connectionState: RealtimeConnectionState;
  presenceAvailable: boolean;
  presenceByUser: Record<string, PresenceStatus>;
  clockOffsetMs: number;
};

export type MatchTerminalAccessOutcome =
  | { kind: "unauthorized" }
  | { kind: "profile_required" }
  | { kind: "forbidden" }
  | { kind: "not_found" };

export type MatchClientSocket = Pick<
  Socket<ServerToClientEvents, ClientToServerEvents>,
  "connected" | "on" | "off" | "emit" | "disconnect" | "removeAllListeners"
>;

export type MatchRealtimeControllerOptions = {
  matchId: string;
  roomCode: string;
  fetchImpl?: typeof fetch;
  createSocketImpl?: (url: string, token: string) => MatchClientSocket;
  setTimeoutImpl?: typeof setTimeout;
  clearTimeoutImpl?: typeof clearTimeout;
  nowImpl?: () => number;
  isHidden?: () => boolean;
  isOnline?: () => boolean;
  getLatestSnapshot: () => MatchSnapshot;
  pollIntervalMs?: number;
  heartbeatIntervalMs?: number;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
  fetchTimeoutMs?: number;
  subscribeTimeoutMs?: number;
  onSnapshot: (snapshot: MatchSnapshot) => void;
  onAccessRevoked: (outcome: MatchTerminalAccessOutcome) => void;
  onSyncIssueChange: (issue: string | null) => void;
  onStateChange: (state: MatchRealtimeUiState) => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isValidMatchSnapshotShape(
  value: unknown,
  expectedMatchId: string,
): value is MatchSnapshot {
  if (!isRecord(value)) return false;
  return (
    value.id === expectedMatchId &&
    typeof value.roomCode === "string" &&
    typeof value.status === "string" &&
    typeof value.version === "number" &&
    Number.isInteger(value.version) &&
    value.version >= 1 &&
    Array.isArray(value.participants) &&
    Array.isArray(value.problems) &&
    isRecord(value.standings) &&
    Array.isArray(value.standings.entries) &&
    isRecord(value.viewer)
  );
}

function defaultCreateSocket(url: string, token: string): MatchClientSocket {
  return createSocketIoClient(url, {
    transports: ["websocket", "polling"],
    reconnection: false,
    auth: { token },
    timeout: ROOM_POLL_TIMEOUT_MS,
  });
}

/**
 * Coordinates authorized HTTP match snapshots (`GET /api/matches/[id]`) with the existing
 * room-scoped Socket.IO connection (`match:changed`, `room:presence`, `clock:sync`):
 * - Subscribes before fetching a fresh authorized snapshot.
 * - Falls back automatically to 2.5s HTTP polling if realtime or PostgreSQL bridge degrades.
 * - Prevents overlapping snapshot requests and coalesces burst invalidations.
 * - Enforces monotonic version + terminal immutability so completed matches can never reopen.
 */
export function createMatchRealtimeController(options: MatchRealtimeControllerOptions) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const createSocketImpl = options.createSocketImpl ?? defaultCreateSocket;
  const setTimeoutImpl = options.setTimeoutImpl ?? globalThis.setTimeout.bind(globalThis);
  const clearTimeoutImpl = options.clearTimeoutImpl ?? globalThis.clearTimeout.bind(globalThis);
  const nowImpl = options.nowImpl ?? Date.now;
  const isHidden = options.isHidden ?? (() => false);
  const isOnline = options.isOnline ?? (() => true);
  const fallbackPollMs = options.pollIntervalMs ?? ROOM_POLL_INTERVAL_MS;
  const heartbeatPollMs = options.heartbeatIntervalMs ?? MATCH_REALTIME_HEARTBEAT_MS;
  const reconnectBaseMs = options.reconnectBaseMs ?? MATCH_RECONNECT_BASE_MS;
  const reconnectMaxMs = options.reconnectMaxMs ?? MATCH_RECONNECT_MAX_MS;
  const fetchTimeoutMs = options.fetchTimeoutMs ?? ROOM_POLL_TIMEOUT_MS;
  const subscribeTimeoutMs = options.subscribeTimeoutMs ?? ROOM_POLL_TIMEOUT_MS;

  let stopped = false;
  let connecting = false;
  let subscribed = false;
  let bridgeHealthy = false;
  let hasConnectedOnce = false;
  let realtimeForbidden = false;
  let reconnectAttempt = 0;
  let lastPresenceSeq = -1;
  let currentPollIntervalMs = fallbackPollMs;
  let fetchInFlight = false;
  let fetchQueued = false;
  let consecutiveFailures = 0;

  let activeSocket: MatchClientSocket | null = null;
  let tokenController: AbortController | null = null;
  let snapshotController: AbortController | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let subscribeTimer: ReturnType<typeof setTimeout> | null = null;

  let uiState: MatchRealtimeUiState = {
    connectionState: isOnline() ? "connecting" : "offline",
    presenceAvailable: false,
    presenceByUser: {},
    clockOffsetMs: 0,
  };

  function emitUiState(patch: Partial<MatchRealtimeUiState>) {
    const next: MatchRealtimeUiState = { ...uiState, ...patch };
    if (
      next.connectionState === uiState.connectionState &&
      next.presenceAvailable === uiState.presenceAvailable &&
      next.clockOffsetMs === uiState.clockOffsetMs &&
      next.presenceByUser === uiState.presenceByUser
    ) {
      return;
    }
    uiState = next;
    options.onStateChange(uiState);
  }

  function clearPollTimer() {
    if (pollTimer !== null) {
      clearTimeoutImpl(pollTimer);
      pollTimer = null;
    }
  }

  function clearReconnectTimer() {
    if (reconnectTimer !== null) {
      clearTimeoutImpl(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function clearSubscribeTimer() {
    if (subscribeTimer !== null) {
      clearTimeoutImpl(subscribeTimer);
      subscribeTimer = null;
    }
  }

  function abortTokenRequest() {
    if (tokenController) {
      const c = tokenController;
      tokenController = null;
      c.abort();
    }
  }

  function abortSnapshotRequest() {
    if (snapshotController) {
      const c = snapshotController;
      snapshotController = null;
      c.abort();
    }
  }

  function teardownSocket() {
    clearSubscribeTimer();
    subscribed = false;
    bridgeHealthy = false;
    lastPresenceSeq = -1;
    if (activeSocket) {
      const sock = activeSocket;
      activeSocket = null;
      sock.removeAllListeners();
      sock.disconnect();
    }
  }

  function schedulePoll(delayMs?: number) {
    if (stopped || isHidden() || !isOnline()) return;
    if (isTerminalMatchStatus(options.getLatestSnapshot().status)) {
      stop();
      return;
    }
    clearPollTimer();
    const backoff =
      consecutiveFailures > 0
        ? Math.min(fallbackPollMs * 2 ** Math.min(consecutiveFailures, 3), 10_000)
        : currentPollIntervalMs;
    pollTimer = setTimeoutImpl(() => {
      pollTimer = null;
      void fetchSnapshot();
    }, delayMs ?? backoff);
  }

  async function fetchSnapshot(): Promise<void> {
    if (stopped) return;
    if (isTerminalMatchStatus(options.getLatestSnapshot().status)) {
      stop();
      return;
    }
    if (!isOnline()) {
      options.onSyncIssueChange("You appear offline. Reconnecting automatically when online.");
      return;
    }
    if (fetchInFlight) {
      fetchQueued = true;
      return;
    }

    fetchInFlight = true;
    clearPollTimer();
    const controller = new AbortController();
    snapshotController = controller;
    const timeoutId = setTimeoutImpl(() => controller.abort(), fetchTimeoutMs);

    try {
      const response = await fetchImpl(`/api/matches/${encodeURIComponent(options.matchId)}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (stopped || controller.signal.aborted) return;

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      if (stopped) return;

      if (response.status === 401) {
        stop();
        options.onAccessRevoked({ kind: "unauthorized" });
        return;
      }
      if (response.status === 404) {
        stop();
        options.onAccessRevoked({ kind: "not_found" });
        return;
      }
      if (response.status === 403) {
        stop();
        const isProfile = isRecord(body) && body.status === "profile_required";
        options.onAccessRevoked({ kind: isProfile ? "profile_required" : "forbidden" });
        return;
      }

      if (
        response.status === 200 &&
        isRecord(body) &&
        body.status === "ok" &&
        isValidMatchSnapshotShape(body.match, options.matchId)
      ) {
        consecutiveFailures = 0;
        options.onSyncIssueChange(null);
        const current = options.getLatestSnapshot();
        if (shouldAcceptIncomingMatchSnapshot(current, body.match)) {
          options.onSnapshot(body.match);
        }
        if (isTerminalMatchStatus(body.match.status)) {
          stop();
          return;
        }
      } else {
        consecutiveFailures += 1;
        options.onSyncIssueChange("Temporary sync delay. Retrying automatically…");
      }
    } catch {
      if (!stopped) {
        consecutiveFailures += 1;
        options.onSyncIssueChange(
          isOnline()
            ? "Connection hiccup while syncing match state. Retrying…"
            : "You appear offline. Reconnecting automatically when online.",
        );
      }
    } finally {
      clearTimeoutImpl(timeoutId);
      if (snapshotController === controller) snapshotController = null;
      fetchInFlight = false;

      if (!stopped) {
        if (fetchQueued) {
          fetchQueued = false;
          void fetchSnapshot();
        } else {
          schedulePoll();
        }
      }
    }
  }

  function enterDegradedMode(mode: "fallback" | "reconnecting" | "offline") {
    currentPollIntervalMs = fallbackPollMs;
    emitUiState({
      connectionState: mode,
      presenceAvailable: false,
      presenceByUser: {},
    });
    if (mode !== "offline") {
      schedulePoll();
    }
  }

  function scheduleReconnect(overrideDelayMs?: number) {
    if (stopped || realtimeForbidden || !isOnline() || isHidden()) return;
    if (isTerminalMatchStatus(options.getLatestSnapshot().status)) return;
    clearReconnectTimer();
    const delayMs =
      overrideDelayMs ??
      Math.min(reconnectBaseMs * 2 ** Math.min(reconnectAttempt, 4), reconnectMaxMs);
    reconnectAttempt += 1;
    reconnectTimer = setTimeoutImpl(() => {
      reconnectTimer = null;
      void connectRealtime();
    }, delayMs);
  }

  function runClockSync(sock: MatchClientSocket) {
    const t0 = nowImpl();
    sock.emit("clock:sync", { clientSentAtMs: t0 }, (response) => {
      if (stopped || activeSocket !== sock || !response?.ok) return;
      const parsed = clockSyncResponseSchema.safeParse(response.data);
      if (!parsed.success) return;
      const t3 = nowImpl();
      const { offsetMs } = computeClockOffsetMs(
        parsed.data.clientSentAtMs,
        parsed.data.serverReceivedAtMs,
        parsed.data.serverSentAtMs,
        t3,
      );
      emitUiState({ clockOffsetMs: offsetMs });
    });
  }

  async function connectRealtime() {
    if (stopped || realtimeForbidden || connecting || activeSocket || !isOnline() || isHidden()) {
      return;
    }
    if (isTerminalMatchStatus(options.getLatestSnapshot().status)) {
      stop();
      return;
    }

    connecting = true;
    emitUiState({ connectionState: hasConnectedOnce ? "reconnecting" : "connecting" });

    abortTokenRequest();
    const controller = new AbortController();
    tokenController = controller;
    const timeoutId = setTimeoutImpl(() => controller.abort(), fetchTimeoutMs);

    let ticket: { token: string; url: string } | null = null;
    let retryAfterMs: number | undefined;

    try {
      const response = await fetchImpl("/api/realtime/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ code: options.roomCode }),
        signal: controller.signal,
      });
      if (!stopped && !controller.signal.aborted) {
        let body: unknown = null;
        try {
          body = await response.json();
        } catch {
          body = null;
        }
        if (response.status === 401) {
          connecting = false;
          stop();
          options.onAccessRevoked({ kind: "unauthorized" });
          return;
        }
        if (response.status === 403) {
          // Viewer is no longer an active room member (e.g., explicitly forfeited and left room).
          // Stay on HTTP match polling without hammering /api/realtime/token in a reconnect loop.
          realtimeForbidden = true;
        } else if (
          response.status === 200 &&
          isRecord(body) &&
          body.status === "ok" &&
          typeof body.token === "string" &&
          typeof body.url === "string"
        ) {
          ticket = { token: body.token, url: body.url };
        } else if (response.status === 429) {
          const retryHeader = Number(response.headers?.get?.("retry-after"));
          if (Number.isFinite(retryHeader) && retryHeader > 0) {
            retryAfterMs = Math.min(retryHeader * 1_000, 60_000);
          }
        }
      }
    } catch {
      ticket = null;
    } finally {
      clearTimeoutImpl(timeoutId);
      if (tokenController === controller) tokenController = null;
      connecting = false;
    }

    if (stopped) return;

    if (!ticket) {
      enterDegradedMode(isOnline() ? (hasConnectedOnce ? "reconnecting" : "fallback") : "offline");
      if (!realtimeForbidden) {
        scheduleReconnect(retryAfterMs);
      }
      return;
    }

    const sock = createSocketImpl(ticket.url, ticket.token);
    activeSocket = sock;

    sock.on("connect", () => {
      if (stopped || activeSocket !== sock) {
        sock.removeAllListeners();
        sock.disconnect();
        return;
      }

      let subscribeSettled = false;
      clearSubscribeTimer();
      subscribeTimer = setTimeoutImpl(() => {
        subscribeTimer = null;
        if (subscribeSettled || stopped || activeSocket !== sock) return;
        subscribeSettled = true;
        teardownSocket();
        enterDegradedMode(
          isOnline() ? (hasConnectedOnce ? "reconnecting" : "fallback") : "offline",
        );
        void fetchSnapshot();
        scheduleReconnect();
      }, subscribeTimeoutMs);

      sock.emit("room:subscribe", (response) => {
        if (subscribeSettled) return;
        subscribeSettled = true;
        clearSubscribeTimer();
        if (stopped || activeSocket !== sock) return;

        if (!response?.ok) {
          teardownSocket();
          enterDegradedMode(hasConnectedOnce ? "reconnecting" : "fallback");
          scheduleReconnect();
          return;
        }

        const parsed = roomSubscribedAckSchema.safeParse(response.data);
        if (!parsed.success || parsed.data.roomCode !== options.roomCode) {
          teardownSocket();
          enterDegradedMode(hasConnectedOnce ? "reconnecting" : "fallback");
          scheduleReconnect();
          return;
        }

        subscribed = true;
        hasConnectedOnce = true;
        reconnectAttempt = 0;
        bridgeHealthy = parsed.data.bridgeHealthy;
        lastPresenceSeq = parsed.data.presenceSeq;

        if (bridgeHealthy) {
          currentPollIntervalMs = heartbeatPollMs;
          emitUiState({
            connectionState: "live",
            presenceAvailable: true,
            presenceByUser: parsed.data.members,
          });
        } else {
          enterDegradedMode("reconnecting");
        }

        // Subscribe-before-snapshot: fetch authoritative match state immediately after subscribe ack.
        void fetchSnapshot();
        runClockSync(sock);
      });
    });

    sock.on("match:changed", (rawEvent) => {
      if (stopped || activeSocket !== sock || !subscribed) return;
      const parsed = matchChangedEventSchema.safeParse(rawEvent);
      if (!parsed.success || parsed.data.matchId !== options.matchId) return;
      const latest = options.getLatestSnapshot();
      if (isTerminalMatchStatus(latest.status)) {
        stop();
        return;
      }
      if (parsed.data.version <= latest.version) return;
      void fetchSnapshot();
    });

    sock.on("room:resync", (rawEvent) => {
      if (stopped || activeSocket !== sock || !subscribed) return;
      if (!isRecord(rawEvent) || rawEvent.roomCode !== options.roomCode) return;
      void fetchSnapshot();
    });

    sock.on("room:presence", (rawEvent) => {
      if (stopped || activeSocket !== sock || !subscribed || !bridgeHealthy) return;
      const parsed = roomPresenceEventSchema.safeParse(rawEvent);
      if (!parsed.success || parsed.data.roomCode !== options.roomCode) return;
      if (parsed.data.presenceSeq < lastPresenceSeq) return;
      lastPresenceSeq = parsed.data.presenceSeq;
      emitUiState({
        presenceAvailable: true,
        presenceByUser: parsed.data.members,
      });
    });

    sock.on("room:bridge_status", (rawEvent) => {
      if (stopped || activeSocket !== sock || !subscribed) return;
      const parsed = roomBridgeStatusEventSchema.safeParse(rawEvent);
      if (!parsed.success) return;
      bridgeHealthy = parsed.data.healthy;
      if (!bridgeHealthy) {
        enterDegradedMode("reconnecting");
        void fetchSnapshot();
      } else {
        currentPollIntervalMs = heartbeatPollMs;
        emitUiState({ connectionState: "live" });
        void fetchSnapshot();
      }
    });

    sock.on("connect_error", () => {
      if (stopped || activeSocket !== sock) return;
      teardownSocket();
      enterDegradedMode(isOnline() ? (hasConnectedOnce ? "reconnecting" : "fallback") : "offline");
      scheduleReconnect();
    });

    sock.on("disconnect", () => {
      if (stopped || activeSocket !== sock) return;
      teardownSocket();
      enterDegradedMode(isOnline() ? "reconnecting" : "offline");
      void fetchSnapshot();
      scheduleReconnect();
    });
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    clearPollTimer();
    clearReconnectTimer();
    abortTokenRequest();
    abortSnapshotRequest();
    teardownSocket();
  }

  return {
    start() {
      if (stopped) return;
      if (isTerminalMatchStatus(options.getLatestSnapshot().status)) {
        stop();
        return;
      }
      if (!isOnline()) {
        enterDegradedMode("offline");
        return;
      }
      schedulePoll();
      if (!isHidden()) {
        void connectRealtime();
      }
    },
    triggerSyncNow() {
      if (stopped) return;
      void fetchSnapshot();
    },
    handleVisibilityChange() {
      if (stopped) return;
      if (isHidden()) {
        clearPollTimer();
        return;
      }
      void fetchSnapshot();
      if (isOnline() && !activeSocket && !connecting) {
        clearReconnectTimer();
        reconnectAttempt = 0;
        void connectRealtime();
      }
    },
    handleOnline() {
      if (stopped) return;
      options.onSyncIssueChange(null);
      void fetchSnapshot();
      if (!activeSocket && !connecting && !isHidden()) {
        clearReconnectTimer();
        reconnectAttempt = 0;
        void connectRealtime();
      }
    },
    handleOffline() {
      if (stopped) return;
      clearPollTimer();
      clearReconnectTimer();
      abortTokenRequest();
      abortSnapshotRequest();
      teardownSocket();
      enterDegradedMode("offline");
      options.onSyncIssueChange("You appear offline. Reconnecting automatically when online.");
    },
    getState: () => uiState,
    stop,
    isStopped: () => stopped,
  };
}
