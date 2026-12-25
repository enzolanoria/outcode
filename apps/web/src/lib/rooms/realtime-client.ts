import {
  clockSyncResponseSchema,
  computeClockOffsetMs,
  matchChangedEventSchema,
  roomBridgeStatusEventSchema,
  roomChangedEventSchema,
  roomClosedEventSchema,
  roomKickedEventSchema,
  roomPresenceEventSchema,
  roomSubscribedAckSchema,
  type ClientToServerEvents,
  type PresenceStatus,
  type ServerToClientEvents,
} from "@outcode/realtime-contracts";
import { io as createSocketIoClient, type Socket } from "socket.io-client";
import type { RoomSnapshot } from "@/config/rooms";
import { createRoomPoller, type RoomTerminalOutcome } from "./poller";
import { ROOM_POLL_INTERVAL_MS, ROOM_POLL_TIMEOUT_MS } from "./sync";

export const ROOM_REALTIME_HEARTBEAT_MS = 30_000;
export const REALTIME_RECONNECT_BASE_MS = 1_000;
export const REALTIME_RECONNECT_MAX_MS = 15_000;

export type RealtimeConnectionState =
  "connecting" | "live" | "reconnecting" | "fallback" | "offline";

export type RoomRealtimeUiState = {
  connectionState: RealtimeConnectionState;
  presenceAvailable: boolean;
  presenceByUser: Record<string, PresenceStatus>;
  clockOffsetMs: number;
};

export type RealtimeClientSocket = Pick<
  Socket<ServerToClientEvents, ClientToServerEvents>,
  "connected" | "on" | "off" | "emit" | "disconnect" | "removeAllListeners"
>;

export type RoomRealtimeControllerOptions = {
  code: string;
  fetchImpl?: typeof fetch;
  createSocketImpl?: (url: string, token: string) => RealtimeClientSocket;
  setTimeoutImpl?: typeof setTimeout;
  clearTimeoutImpl?: typeof clearTimeout;
  nowImpl?: () => number;
  isHidden?: () => boolean;
  isOnline?: () => boolean;
  isMutating: () => boolean;
  getSeq: () => number;
  getLatestVersion: () => number;
  pollIntervalMs?: number;
  heartbeatIntervalMs?: number;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
  tokenTimeoutMs?: number;
  subscribeTimeoutMs?: number;
  onSnapshot: (snapshot: RoomSnapshot) => void;
  onTerminal: (outcome: RoomTerminalOutcome) => void;
  onSyncIssueChange: (issue: string | null) => void;
  onStateChange: (state: RoomRealtimeUiState) => void;
};

type TokenFetchResult =
  | { kind: "ok"; token: string; url: string }
  | { kind: "terminal"; outcome: RoomTerminalOutcome }
  | { kind: "fallback"; retryAfterMs?: number };

export function resolveMemberPresence(
  state: Pick<RoomRealtimeUiState, "presenceAvailable" | "presenceByUser">,
  userId: string,
): PresenceStatus {
  if (!state.presenceAvailable) return "unknown";
  return state.presenceByUser[userId] ?? "offline";
}

export function formatStagedElapsed(
  startedAtIso: string | null,
  nowMs: number,
  clockOffsetMs: number,
): string | null {
  if (!startedAtIso) return null;
  const startedMs = Date.parse(startedAtIso);
  if (!Number.isFinite(startedMs)) return null;
  const elapsedSeconds = Math.max(0, Math.floor((nowMs + clockOffsetMs - startedMs) / 1_000));
  const hours = Math.floor(elapsedSeconds / 3_600);
  const minutes = Math.floor((elapsedSeconds % 3_600) / 60);
  const seconds = elapsedSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function defaultCreateSocket(url: string, token: string): RealtimeClientSocket {
  return createSocketIoClient(url, {
    transports: ["websocket", "polling"],
    reconnection: false,
    auth: { token },
    timeout: ROOM_POLL_TIMEOUT_MS,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Coordinates Socket.IO realtime sync with the Phase 04D HTTP poller:
 * - Always mints a fresh single-use ticket before every connect/reconnect.
 * - Subscribes before fetching a fresh authorized snapshot to avoid missed-event races.
 * - Restores normal 2.5s HTTP polling and marks presence "unknown" whenever either
 *   Socket.IO or the PostgreSQL notification bridge is unhealthy.
 * - Uses a 30s reconciliation heartbeat when healthy and coalesces events into
 *   non-overlapping snapshot fetches.
 */
export function createRoomRealtimeController(options: RoomRealtimeControllerOptions) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const createSocketImpl = options.createSocketImpl ?? defaultCreateSocket;
  const setTimeoutImpl = options.setTimeoutImpl ?? globalThis.setTimeout.bind(globalThis);
  const clearTimeoutImpl = options.clearTimeoutImpl ?? globalThis.clearTimeout.bind(globalThis);
  const nowImpl = options.nowImpl ?? Date.now;
  const isHidden = options.isHidden ?? (() => false);
  const isOnline = options.isOnline ?? (() => true);
  const fallbackPollMs = options.pollIntervalMs ?? ROOM_POLL_INTERVAL_MS;
  const heartbeatPollMs = options.heartbeatIntervalMs ?? ROOM_REALTIME_HEARTBEAT_MS;
  const reconnectBaseMs = options.reconnectBaseMs ?? REALTIME_RECONNECT_BASE_MS;
  const reconnectMaxMs = options.reconnectMaxMs ?? REALTIME_RECONNECT_MAX_MS;
  const tokenTimeoutMs = options.tokenTimeoutMs ?? ROOM_POLL_TIMEOUT_MS;
  const subscribeTimeoutMs = options.subscribeTimeoutMs ?? ROOM_POLL_TIMEOUT_MS;

  let stopped = false;
  let connecting = false;
  let subscribed = false;
  let bridgeHealthy = false;
  let hasConnectedOnce = false;
  let reconnectAttempt = 0;
  let lastPresenceSeq = -1;

  let activeSocket: RealtimeClientSocket | null = null;
  let tokenController: AbortController | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let subscribeTimer: ReturnType<typeof setTimeout> | null = null;

  let uiState: RoomRealtimeUiState = {
    connectionState: isOnline() ? "connecting" : "offline",
    presenceAvailable: false,
    presenceByUser: {},
    clockOffsetMs: 0,
  };

  const poller = createRoomPoller({
    url: `/api/rooms/${encodeURIComponent(options.code)}`,
    fetchImpl,
    setTimeoutImpl,
    clearTimeoutImpl,
    isHidden,
    isOnline,
    isMutating: options.isMutating,
    getSeq: options.getSeq,
    intervalMs: fallbackPollMs,
    onSnapshot: options.onSnapshot,
    onTerminal(outcome) {
      stop();
      options.onTerminal(outcome);
    },
    onSyncIssueChange: options.onSyncIssueChange,
  });

  function emitUiState(patch: Partial<RoomRealtimeUiState>) {
    const next: RoomRealtimeUiState = {
      ...uiState,
      ...patch,
    };
    const unchanged =
      next.connectionState === uiState.connectionState &&
      next.presenceAvailable === uiState.presenceAvailable &&
      next.clockOffsetMs === uiState.clockOffsetMs &&
      next.presenceByUser === uiState.presenceByUser;
    if (unchanged) return;
    uiState = next;
    options.onStateChange(uiState);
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
      const controller = tokenController;
      tokenController = null;
      controller.abort();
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

  function enterDegradedMode(mode: "fallback" | "reconnecting" | "offline") {
    poller.setIntervalMs(fallbackPollMs);
    emitUiState({
      connectionState: mode,
      presenceAvailable: false,
      presenceByUser: {},
    });
  }

  function scheduleReconnect(overrideDelayMs?: number) {
    if (stopped || !isOnline() || isHidden()) return;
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

  async function fetchFreshTicket(): Promise<TokenFetchResult> {
    abortTokenRequest();
    const controller = new AbortController();
    tokenController = controller;
    const timeoutId = setTimeoutImpl(() => controller.abort(), tokenTimeoutMs);

    try {
      const response = await fetchImpl("/api/realtime/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ code: options.code }),
        signal: controller.signal,
      });

      if (stopped || controller.signal.aborted) {
        return { kind: "fallback" };
      }

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }

      if (response.status === 401) {
        return { kind: "terminal", outcome: { kind: "unauthorized" } };
      }
      if (response.status === 404) {
        return { kind: "terminal", outcome: { kind: "not_found" } };
      }
      if (response.status === 409) {
        return { kind: "terminal", outcome: { kind: "closed" } };
      }
      if (response.status === 403 && isRecord(body)) {
        if (body.status === "profile_required") {
          return { kind: "terminal", outcome: { kind: "profile_required" } };
        }
        if (body.status === "kicked" || body.status === "not_member") {
          return { kind: "terminal", outcome: { kind: "access_revoked", reason: body.status } };
        }
      }
      if (response.status === 429) {
        const retryHeader = Number(response.headers?.get?.("retry-after"));
        const retryAfterMs =
          Number.isFinite(retryHeader) && retryHeader > 0
            ? Math.min(retryHeader * 1_000, 60_000)
            : reconnectMaxMs;
        return { kind: "fallback", retryAfterMs };
      }
      if (
        response.status === 200 &&
        isRecord(body) &&
        body.status === "ok" &&
        typeof body.token === "string" &&
        typeof body.url === "string"
      ) {
        return { kind: "ok", token: body.token, url: body.url };
      }

      return { kind: "fallback" };
    } catch {
      return { kind: "fallback" };
    } finally {
      clearTimeoutImpl(timeoutId);
      if (tokenController === controller) tokenController = null;
    }
  }

  function runClockSync(sock: RealtimeClientSocket) {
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
    if (stopped || connecting || activeSocket || !isOnline() || isHidden()) return;
    connecting = true;
    emitUiState({
      connectionState: hasConnectedOnce ? "reconnecting" : "connecting",
    });

    const ticketResult = await fetchFreshTicket();
    connecting = false;

    if (stopped) return;

    if (ticketResult.kind === "terminal") {
      stop();
      options.onTerminal(ticketResult.outcome);
      return;
    }

    if (ticketResult.kind === "fallback") {
      enterDegradedMode(isOnline() ? (hasConnectedOnce ? "reconnecting" : "fallback") : "offline");
      scheduleReconnect(ticketResult.retryAfterMs);
      return;
    }

    const sock = createSocketImpl(ticketResult.url, ticketResult.token);
    activeSocket = sock;

    sock.on("connect", () => {
      if (stopped || activeSocket !== sock) {
        sock.removeAllListeners();
        sock.disconnect();
        return;
      }

      // Mandatory subscribe-before-snapshot ordering with bounded ack timeout:
      // if room:subscribe stalls, fall back safely to HTTP polling and schedule reconnect.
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
        poller.triggerNow();
        scheduleReconnect();
      }, subscribeTimeoutMs);

      sock.emit("room:subscribe", (response) => {
        if (subscribeSettled) return;
        subscribeSettled = true;
        clearSubscribeTimer();
        if (stopped || activeSocket !== sock) return;
        if (!response?.ok) {
          if (response?.reason === "not_member") {
            stop();
            options.onTerminal({ kind: "access_revoked", reason: "not_member" });
            return;
          }
          teardownSocket();
          enterDegradedMode(hasConnectedOnce ? "reconnecting" : "fallback");
          scheduleReconnect();
          return;
        }

        const parsed = roomSubscribedAckSchema.safeParse(response.data);
        if (!parsed.success || parsed.data.roomCode !== options.code) {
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
          poller.setIntervalMs(heartbeatPollMs);
          emitUiState({
            connectionState: "live",
            presenceAvailable: true,
            presenceByUser: parsed.data.members,
          });
        } else {
          // PG notification bridge is unhealthy even though Socket.IO connected -> keep 2.5s HTTP polling.
          enterDegradedMode("reconnecting");
        }

        // Reconcile immediately after subscribe succeeds to eliminate missed-event windows.
        poller.triggerNow();
        runClockSync(sock);
      });
    });

    sock.on("room:changed", (rawEvent) => {
      if (stopped || activeSocket !== sock || !subscribed) return;
      const parsed = roomChangedEventSchema.safeParse(rawEvent);
      if (!parsed.success || parsed.data.roomCode !== options.code) return;
      // Monotonic version guard: ignore duplicate or out-of-order notifications.
      if (parsed.data.version <= options.getLatestVersion()) return;
      poller.triggerNow();
    });

    sock.on("match:changed", (rawEvent) => {
      if (stopped || activeSocket !== sock || !subscribed) return;
      const parsed = matchChangedEventSchema.safeParse(rawEvent);
      if (!parsed.success || parsed.data.roomCode !== options.code) return;
      poller.triggerNow();
    });

    sock.on("room:resync", (rawEvent) => {
      if (stopped || activeSocket !== sock || !subscribed) return;
      if (!isRecord(rawEvent) || rawEvent.roomCode !== options.code) return;
      poller.triggerNow();
    });

    sock.on("room:presence", (rawEvent) => {
      if (stopped || activeSocket !== sock || !subscribed || !bridgeHealthy) return;
      const parsed = roomPresenceEventSchema.safeParse(rawEvent);
      if (!parsed.success || parsed.data.roomCode !== options.code) return;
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
        poller.triggerNow();
      } else {
        poller.setIntervalMs(heartbeatPollMs);
        // Keep presence "unknown" until the server's recovery room:presence snapshot arrives
        // so connected peers never flash "offline" during bridge recovery.
        emitUiState({
          connectionState: "live",
        });
        poller.triggerNow();
      }
    });

    sock.on("room:kicked", (rawEvent) => {
      if (stopped || activeSocket !== sock) return;
      const parsed = roomKickedEventSchema.safeParse(rawEvent);
      if (!parsed.success || parsed.data.roomCode !== options.code) return;
      stop();
      options.onTerminal({ kind: "access_revoked", reason: "kicked" });
    });

    sock.on("room:closed", (rawEvent) => {
      if (stopped || activeSocket !== sock) return;
      const parsed = roomClosedEventSchema.safeParse(rawEvent);
      if (!parsed.success || parsed.data.roomCode !== options.code) return;
      stop();
      options.onTerminal({ kind: "closed" });
    });

    sock.on("connect_error", (err) => {
      if (stopped || activeSocket !== sock) return;
      const message = typeof err?.message === "string" ? err.message : "";
      teardownSocket();

      if (message === "session_invalid") {
        stop();
        options.onTerminal({ kind: "unauthorized" });
        return;
      }
      if (message === "kicked" || message === "not_member") {
        stop();
        options.onTerminal({ kind: "access_revoked", reason: message });
        return;
      }
      if (message === "room_closed" || message === "room_expired") {
        stop();
        options.onTerminal({ kind: "closed" });
        return;
      }
      if (message === "not_found") {
        stop();
        options.onTerminal({ kind: "not_found" });
        return;
      }

      enterDegradedMode(isOnline() ? (hasConnectedOnce ? "reconnecting" : "fallback") : "offline");
      scheduleReconnect();
    });

    sock.on("disconnect", () => {
      if (stopped || activeSocket !== sock) return;
      teardownSocket();
      enterDegradedMode(isOnline() ? "reconnecting" : "offline");
      // Trigger immediate HTTP reconciliation check (also catches session/kick/closure cleanly).
      poller.triggerNow();
      scheduleReconnect();
    });
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    clearReconnectTimer();
    abortTokenRequest();
    teardownSocket();
    poller.stop();
  }

  return {
    start() {
      if (stopped) return;
      poller.start();
      if (!isOnline()) {
        enterDegradedMode("offline");
        return;
      }
      if (!isHidden()) {
        void connectRealtime();
      }
    },
    pauseForMutation() {
      poller.pauseForMutation();
    },
    resumeAfterMutation() {
      poller.resumeAfterMutation();
    },
    handleVisibilityChange() {
      if (stopped) return;
      poller.handleVisibilityChange();
      if (!isHidden() && isOnline() && !activeSocket && !connecting) {
        clearReconnectTimer();
        reconnectAttempt = 0;
        void connectRealtime();
      }
    },
    handleOnline() {
      if (stopped) return;
      poller.handleOnline();
      if (!activeSocket && !connecting && !isHidden()) {
        clearReconnectTimer();
        reconnectAttempt = 0;
        void connectRealtime();
      }
    },
    handleOffline() {
      if (stopped) return;
      clearReconnectTimer();
      abortTokenRequest();
      teardownSocket();
      enterDegradedMode("offline");
      poller.handleOffline();
    },
    getState: () => uiState,
    stop,
    isStopped: () => stopped,
  };
}
