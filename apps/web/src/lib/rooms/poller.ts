import {
  nextPollDelayMs,
  parseRoomPollResponse,
  ROOM_POLL_INTERVAL_MS,
  ROOM_POLL_TIMEOUT_MS,
  type RoomPollOutcome,
} from "./sync";

export type RoomTerminalOutcome = Exclude<
  RoomPollOutcome,
  { kind: "ok" } | { kind: "transient_error" }
>;

type PollerTimerId = ReturnType<typeof setTimeout>;

export type RoomPollerOptions = {
  url: string;
  fetchImpl?: typeof fetch;
  setTimeoutImpl?: typeof setTimeout;
  clearTimeoutImpl?: typeof clearTimeout;
  isHidden?: () => boolean;
  isOnline?: () => boolean;
  isMutating: () => boolean;
  getSeq: () => number;
  intervalMs?: number;
  timeoutMs?: number;
  onSnapshot: (snapshot: Extract<RoomPollOutcome, { kind: "ok" }>["snapshot"]) => void;
  onTerminal: (outcome: RoomTerminalOutcome) => void;
  onSyncIssueChange: (issue: string | null) => void;
};

export function createRoomPoller(options: RoomPollerOptions) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const setTimeoutImpl = options.setTimeoutImpl ?? globalThis.setTimeout.bind(globalThis);
  const clearTimeoutImpl = options.clearTimeoutImpl ?? globalThis.clearTimeout.bind(globalThis);
  const isHidden = options.isHidden ?? (() => false);
  const isOnline = options.isOnline ?? (() => true);
  const baseIntervalMs = options.intervalMs ?? ROOM_POLL_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? ROOM_POLL_TIMEOUT_MS;

  let stopped = false;
  let inFlight = false;
  let consecutiveFailures = 0;
  let timerId: PollerTimerId | null = null;
  let activeController: AbortController | null = null;

  function clearScheduledTimer() {
    if (timerId !== null) {
      clearTimeoutImpl(timerId);
      timerId = null;
    }
  }

  function abortInFlight() {
    if (activeController) {
      const controller = activeController;
      activeController = null;
      controller.abort();
    }
  }

  function schedule(delayMs: number) {
    clearScheduledTimer();
    if (stopped || inFlight || isHidden() || options.isMutating()) return;
    timerId = setTimeoutImpl(() => {
      timerId = null;
      void pollNow();
    }, delayMs);
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    clearScheduledTimer();
    abortInFlight();
  }

  async function pollNow() {
    if (stopped || inFlight || isHidden() || options.isMutating()) return;

    if (!isOnline()) {
      consecutiveFailures = Math.max(consecutiveFailures, 2);
      options.onSyncIssueChange("You appear offline. Room sync will resume when reconnected.");
      schedule(nextPollDelayMs(consecutiveFailures));
      return;
    }

    clearScheduledTimer();
    inFlight = true;
    const seq = options.getSeq();
    const controller = new AbortController();
    activeController = controller;
    let timedOut = false;

    const timeoutId = setTimeoutImpl(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetchImpl(options.url, {
        cache: "no-store",
        signal: controller.signal,
      });

      if (
        stopped ||
        controller.signal.aborted ||
        options.isMutating() ||
        seq !== options.getSeq()
      ) {
        return;
      }

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }

      if (
        stopped ||
        controller.signal.aborted ||
        options.isMutating() ||
        seq !== options.getSeq()
      ) {
        return;
      }

      const outcome = parseRoomPollResponse(response.status, body);

      if (outcome.kind === "ok") {
        consecutiveFailures = 0;
        options.onSyncIssueChange(null);
        options.onSnapshot(outcome.snapshot);
        return;
      }

      if (outcome.kind === "transient_error") {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 2) {
          options.onSyncIssueChange("Connection issue — retrying room sync…");
        }
        return;
      }

      // Terminal outcome: permanently stop polling before notifying caller.
      stop();
      options.onSyncIssueChange(null);
      options.onTerminal(outcome);
    } catch {
      if (stopped) return;
      // Intentional abort (visibility hide, mutation start, unmount) is not a network failure.
      if (controller.signal.aborted && !timedOut) return;

      consecutiveFailures += 1;
      if (consecutiveFailures >= 2 || !isOnline()) {
        options.onSyncIssueChange(
          !isOnline()
            ? "You appear offline. Room sync will resume when reconnected."
            : "Connection issue — retrying room sync…",
        );
      }
    } finally {
      clearTimeoutImpl(timeoutId);
      if (activeController === controller) activeController = null;
      inFlight = false;
      if (!stopped && !isHidden() && !options.isMutating()) {
        schedule(consecutiveFailures === 0 ? baseIntervalMs : nextPollDelayMs(consecutiveFailures));
      }
    }
  }

  return {
    start() {
      if (stopped || isHidden() || options.isMutating()) return;
      schedule(baseIntervalMs);
    },
    pauseForMutation() {
      clearScheduledTimer();
      abortInFlight();
    },
    resumeAfterMutation() {
      if (stopped || isHidden() || options.isMutating()) return;
      schedule(consecutiveFailures === 0 ? baseIntervalMs : nextPollDelayMs(consecutiveFailures));
    },
    handleVisibilityChange() {
      if (stopped) return;
      if (isHidden()) {
        clearScheduledTimer();
        abortInFlight();
      } else if (!inFlight && !options.isMutating()) {
        void pollNow();
      }
    },
    handleOnline() {
      if (stopped || isHidden() || inFlight || options.isMutating()) return;
      void pollNow();
    },
    handleOffline() {
      if (stopped) return;
      clearScheduledTimer();
      abortInFlight();
      consecutiveFailures = Math.max(consecutiveFailures, 2);
      options.onSyncIssueChange("You appear offline. Room sync will resume when reconnected.");
    },
    stop,
    isStopped: () => stopped,
  };
}
