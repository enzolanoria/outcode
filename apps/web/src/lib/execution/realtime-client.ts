import { io } from "socket.io-client";
import {
  submissionUpdatedEventSchema,
  userSubscribedAckSchema,
  type SubmissionUpdatedEvent,
} from "@outcode/realtime-contracts";
import type { SubmissionSnapshot } from "@/config/execution";

export type SubmissionSyncTransportMode = "realtime" | "fallback" | "connecting";

export type UserTicketFetchResult =
  | { kind: "ok"; token: string; url: string; userId: string }
  | { kind: "unavailable" }
  | { kind: "unauthorized" }
  | { kind: "transient_error" };

export type SubmissionFetchResult =
  | { kind: "ok"; submission: SubmissionSnapshot }
  | { kind: "not_found" }
  | { kind: "unauthorized" }
  | { kind: "transient_error" };

export type SubmissionRealtimeSocketLike = {
  connected: boolean;
  on: (event: string, listener: (...args: unknown[]) => void) => unknown;
  emit: (event: string, ...args: unknown[]) => unknown;
  disconnect: () => unknown;
  removeAllListeners: () => unknown;
};

export type SubmissionRealtimeClientOptions = {
  submissionId: string;
  initialSnapshot?: SubmissionSnapshot | null;
  fetchUserTicket: () => Promise<UserTicketFetchResult>;
  fetchSubmission: (submissionId: string) => Promise<SubmissionFetchResult>;
  createSocket?: (url: string, token: string) => SubmissionRealtimeSocketLike;
  onSnapshot: (snapshot: SubmissionSnapshot) => void;
  onTransportChange?: (mode: SubmissionSyncTransportMode) => void;
  onUnauthorized?: () => void;
  fallbackPollMs?: number;
  reconcileHeartbeatMs?: number;
  subscribeTimeoutMs?: number;
};

const DEFAULT_FALLBACK_POLL_MS = 1_500;
const DEFAULT_RECONCILE_HEARTBEAT_MS = 10_000;
const DEFAULT_SUBSCRIBE_TIMEOUT_MS = 8_000;

export function isTerminalSubmissionStatus(status: string): boolean {
  return status === "completed" || status === "failed";
}

/**
 * Coordinates user-scoped realtime submission notifications with automatic HTTP fallback polling.
 * - Subscribes (`user:subscribe`) before fetching an authoritative HTTP snapshot to avoid missed-event races.
 * - Rejects stale/out-of-order notifications and responses using monotonic `statusSeq` and terminal locking.
 * - Coalesces concurrent HTTP snapshot fetches so requests never overlap.
 * - Stops automatically once the submission reaches a terminal state (`completed` | `failed`) or on stop().
 */
export function createSubmissionRealtimeClient(options: SubmissionRealtimeClientOptions) {
  const fallbackPollMs = options.fallbackPollMs ?? DEFAULT_FALLBACK_POLL_MS;
  const reconcileHeartbeatMs = options.reconcileHeartbeatMs ?? DEFAULT_RECONCILE_HEARTBEAT_MS;
  const subscribeTimeoutMs = options.subscribeTimeoutMs ?? DEFAULT_SUBSCRIBE_TIMEOUT_MS;

  let stopped = false;
  let transport: SubmissionSyncTransportMode = "connecting";
  let socket: SubmissionRealtimeSocketLike | null = null;
  let bridgeHealthy = true;
  let socketSubscribed = false;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let reconcileTimer: ReturnType<typeof setTimeout> | null = null;
  let subscribeTimer: ReturnType<typeof setTimeout> | null = null;

  let latestSnapshot: SubmissionSnapshot | null = options.initialSnapshot ?? null;
  let latestSnapshotSeq = latestSnapshot?.statusSeq ?? 0;
  let notifiedStatusSeq = latestSnapshotSeq;
  let terminalReached = latestSnapshot ? isTerminalSubmissionStatus(latestSnapshot.status) : false;

  let fetchInFlight = false;
  let fetchQueued = false;

  function setTransport(next: SubmissionSyncTransportMode) {
    if (transport === next) return;
    transport = next;
    options.onTransportChange?.(next);
  }

  function clearTimers() {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    if (reconcileTimer !== null) {
      clearTimeout(reconcileTimer);
      reconcileTimer = null;
    }
    if (subscribeTimer !== null) {
      clearTimeout(subscribeTimer);
      subscribeTimer = null;
    }
  }

  function teardownSocket() {
    socketSubscribed = false;
    if (subscribeTimer !== null) {
      clearTimeout(subscribeTimer);
      subscribeTimer = null;
    }
    if (reconcileTimer !== null) {
      clearTimeout(reconcileTimer);
      reconcileTimer = null;
    }
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
      socket = null;
    }
  }

  function acceptSnapshot(incoming: SubmissionSnapshot): boolean {
    // Reject stale snapshots with lower statusSeq or non-terminal states after terminal completion.
    if (terminalReached && !isTerminalSubmissionStatus(incoming.status)) {
      return false;
    }
    if (incoming.statusSeq < latestSnapshotSeq) {
      return false;
    }
    if (
      incoming.statusSeq === latestSnapshotSeq &&
      latestSnapshot &&
      latestSnapshot.status === incoming.status &&
      latestSnapshot.verdict === incoming.verdict &&
      latestSnapshot.publicCaseResults.length === incoming.publicCaseResults.length
    ) {
      return false;
    }

    latestSnapshot = incoming;
    latestSnapshotSeq = Math.max(latestSnapshotSeq, incoming.statusSeq);
    notifiedStatusSeq = Math.max(notifiedStatusSeq, latestSnapshotSeq);
    if (isTerminalSubmissionStatus(incoming.status)) {
      terminalReached = true;
    }
    options.onSnapshot(incoming);
    if (terminalReached) {
      stop();
    }
    return true;
  }

  function scheduleReconcileHeartbeat() {
    if (stopped || terminalReached || reconcileTimer !== null) return;
    if (!socketSubscribed || !bridgeHealthy) return;
    reconcileTimer = setTimeout(() => {
      reconcileTimer = null;
      void requestAuthoritativeFetch().finally(() => {
        scheduleReconcileHeartbeat();
      });
    }, reconcileHeartbeatMs);
  }

  function scheduleFallbackPoll(forceRetry: boolean = false) {
    if (stopped || terminalReached || pollTimer !== null) return;
    // Poll whenever realtime is unavailable/degraded OR when a newer notification has not yet been fetched.
    const needsCatchUp = latestSnapshotSeq < notifiedStatusSeq;
    if (!forceRetry && !needsCatchUp && socketSubscribed && bridgeHealthy) return;
    pollTimer = setTimeout(() => {
      pollTimer = null;
      void requestAuthoritativeFetch().finally(() => {
        scheduleFallbackPoll();
      });
    }, fallbackPollMs);
  }

  async function requestAuthoritativeFetch(): Promise<void> {
    if (stopped || terminalReached) return;
    if (fetchInFlight) {
      fetchQueued = true;
      return;
    }

    fetchInFlight = true;
    let shouldRetry = false;
    try {
      const result = await options.fetchSubmission(options.submissionId);
      if (stopped) return;
      if (result.kind === "unauthorized") {
        stop();
        options.onUnauthorized?.();
        return;
      }
      if (result.kind === "ok") {
        acceptSnapshot(result.submission);
        if (!terminalReached && latestSnapshotSeq < notifiedStatusSeq) {
          shouldRetry = true;
        }
      } else if (result.kind === "transient_error") {
        shouldRetry = true;
      }
    } finally {
      fetchInFlight = false;
      if (fetchQueued && !stopped && !terminalReached) {
        fetchQueued = false;
        void requestAuthoritativeFetch();
      } else if (shouldRetry && !stopped && !terminalReached) {
        scheduleFallbackPoll(true);
      }
    }
  }

  function handleSubmissionEvent(rawEvent: unknown) {
    if (stopped || terminalReached) return;
    const parsed = submissionUpdatedEventSchema.safeParse(rawEvent);
    if (!parsed.success) return;
    const event: SubmissionUpdatedEvent = parsed.data;
    if (event.submissionId !== options.submissionId) return;

    // Ignore stale/duplicate status notifications behind what we already fetched or heard.
    if (event.statusSeq < latestSnapshotSeq) return;
    if (terminalReached && !isTerminalSubmissionStatus(event.status)) return;

    if (event.statusSeq > notifiedStatusSeq) {
      notifiedStatusSeq = event.statusSeq;
    }

    // Fetch authoritative snapshot via HTTP (includes public case results and aggregate hiddenSummary).
    void requestAuthoritativeFetch();
  }

  const createSocketFn =
    options.createSocket ??
    ((url: string, token: string): SubmissionRealtimeSocketLike =>
      io(url, {
        auth: { token },
        transports: ["websocket", "polling"],
        reconnection: false,
      }) as unknown as SubmissionRealtimeSocketLike);

  async function connectRealtime() {
    if (stopped || terminalReached) return;
    teardownSocket();

    const ticket = await options.fetchUserTicket();
    if (stopped || terminalReached) return;

    if (ticket.kind === "unauthorized") {
      stop();
      options.onUnauthorized?.();
      return;
    }

    if (ticket.kind !== "ok") {
      setTransport("fallback");
      await requestAuthoritativeFetch();
      scheduleFallbackPoll();
      return;
    }

    const nextSocket = createSocketFn(ticket.url, ticket.token);
    socket = nextSocket;

    nextSocket.on("connect", () => {
      if (stopped || socket !== nextSocket) return;
      subscribeTimer = setTimeout(() => {
        if (stopped || socket !== nextSocket || socketSubscribed) return;
        teardownSocket();
        setTransport("fallback");
        void requestAuthoritativeFetch();
        scheduleFallbackPoll();
      }, subscribeTimeoutMs);

      nextSocket.emit("user:subscribe", (ack: unknown) => {
        if (stopped || socket !== nextSocket) return;
        if (subscribeTimer !== null) {
          clearTimeout(subscribeTimer);
          subscribeTimer = null;
        }
        const ackObj = ack as { ok?: boolean; data?: unknown } | undefined;
        const parsedAck = ackObj?.ok ? userSubscribedAckSchema.safeParse(ackObj.data) : null;
        if (!parsedAck?.success) {
          teardownSocket();
          setTransport("fallback");
          void requestAuthoritativeFetch();
          scheduleFallbackPoll();
          return;
        }

        socketSubscribed = true;
        bridgeHealthy = parsedAck.data.bridgeHealthy;
        setTransport(bridgeHealthy ? "realtime" : "fallback");

        // Subscribe-before-snapshot: fetch authoritative state after subscribing to avoid missed updates.
        void requestAuthoritativeFetch();
        if (!bridgeHealthy) {
          scheduleFallbackPoll();
        } else {
          scheduleReconcileHeartbeat();
        }
      });
    });

    nextSocket.on("submission:updated", handleSubmissionEvent);

    nextSocket.on("room:bridge_status", (event: unknown) => {
      if (stopped || socket !== nextSocket) return;
      const healthy = Boolean((event as { healthy?: boolean } | null)?.healthy);
      bridgeHealthy = healthy;
      setTransport(socketSubscribed && bridgeHealthy ? "realtime" : "fallback");
      if (!healthy) {
        if (reconcileTimer !== null) {
          clearTimeout(reconcileTimer);
          reconcileTimer = null;
        }
        scheduleFallbackPoll();
      } else {
        if (pollTimer !== null) {
          clearTimeout(pollTimer);
          pollTimer = null;
        }
        void requestAuthoritativeFetch();
        scheduleReconcileHeartbeat();
      }
    });

    nextSocket.on("user:resync", () => {
      if (stopped || socket !== nextSocket) return;
      void requestAuthoritativeFetch();
    });

    nextSocket.on("connect_error", () => {
      if (stopped || socket !== nextSocket) return;
      teardownSocket();
      setTransport("fallback");
      void requestAuthoritativeFetch();
      scheduleFallbackPoll();
    });

    nextSocket.on("disconnect", () => {
      if (stopped || socket !== nextSocket) return;
      teardownSocket();
      setTransport("fallback");
      void requestAuthoritativeFetch();
      scheduleFallbackPoll();
    });
  }

  function start() {
    if (stopped || terminalReached) return;
    void connectRealtime();
  }

  function stop() {
    stopped = true;
    clearTimers();
    teardownSocket();
  }

  return {
    start,
    stop,
    requestAuthoritativeFetch,
    getState() {
      return {
        transport,
        highestStatusSeq: latestSnapshotSeq,
        notifiedStatusSeq,
        terminalReached,
        latestSnapshot,
      };
    },
  };
}
