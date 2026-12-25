import pg from "pg";
import { EXECUTION_JOBS_PG_CHANNEL } from "@outcode/realtime-contracts";
import type { WorkerConfig } from "./config.ts";
import { evaluateSubmissionWithEngine } from "./evaluator.ts";
import { createPistonWorkerEngine } from "./engines/piston.ts";
import {
  createDeterministicMockWorkerEngine,
  createDisabledWorkerEngine,
  type WorkerExecutionEngine,
} from "./execution-engine.ts";
import {
  claimNextExecutionJob,
  completeExecutionJob,
  failExecutionJobAttempt,
  reclaimExhaustedExpiredJobs,
  reconcileExpiredMatches,
  renewExecutionJobLease,
  runRetentionCleanup,
  type ClaimedExecutionJob,
} from "./queue.ts";

export type ExecutionWorkerOptions = {
  config: WorkerConfig;
  engine?: WorkerExecutionEngine;
};

export function resolveWorkerEngine(config: WorkerConfig): WorkerExecutionEngine {
  if (config.engineMode === "piston" && config.pistonAllowed && config.piston) {
    return createPistonWorkerEngine({
      baseUrl: config.piston.url,
      authToken: config.piston.authToken,
      runtimeVersions: config.piston.runtimeVersions,
    });
  }
  if (config.engineMode === "mock" && config.mockAllowed) {
    return createDeterministicMockWorkerEngine({
      env: {
        NODE_ENV: process.env.NODE_ENV,
        EXECUTION_PUBLIC_ENABLED: String(config.publicExecutionEnabled),
        OUTCODE_ALLOW_MOCK_EXECUTION_IN_LOCAL_TEST:
          process.env.OUTCODE_ALLOW_MOCK_EXECUTION_IN_LOCAL_TEST,
        BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
      },
    });
  }
  return createDisabledWorkerEngine();
}

/**
 * Lightweight standalone execution worker.
 * Consumes PostgreSQL ExecutionJob rows via LISTEN/NOTIFY + fallback sweeps with
 * bounded concurrency, unique lease fencing, heartbeat renewal, retries, dead-lettering,
 * retention cleanup, and graceful shutdown.
 */
export function createExecutionWorker(options: ExecutionWorkerOptions) {
  const { config } = options;
  const engine = options.engine ?? resolveWorkerEngine(config);
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: Math.max(4, config.maxConcurrency + 2),
  });

  let listenClient: pg.Client | null = null;
  let started = false;
  let stopping = false;
  let pumping = false;
  let pumpAgain = false;

  let sweepTimer: ReturnType<typeof setInterval> | null = null;
  let cleanupTimer: ReturnType<typeof setInterval> | null = null;
  let listenReconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const activeJobPromises = new Set<Promise<void>>();

  async function processClaimedJob(job: ClaimedExecutionJob): Promise<void> {
    let leaseLost = false;
    const heartbeat = setInterval(() => {
      void renewExecutionJobLease(pool, {
        jobId: job.jobId,
        workerId: config.workerId,
        leaseToken: job.leaseToken,
        leaseDurationMs: config.leaseDurationMs,
      })
        .then((renewed) => {
          if (!renewed) {
            leaseLost = true;
            clearInterval(heartbeat);
          }
        })
        .catch(() => {
          // Transient heartbeat error; next tick or fenced completion determines lease validity.
        });
    }, config.heartbeatIntervalMs);
    heartbeat.unref();

    try {
      const outcome = await evaluateSubmissionWithEngine({
        engine,
        kind: job.kind,
        language: job.language,
        sourceCode: job.sourceCode,
        customInput: job.customInput,
        testCases: job.testCases,
        limits: job.effectiveLimits,
      });

      if (leaseLost) return;

      if (outcome.ok) {
        await completeExecutionJob(pool, { job, outcome });
      } else {
        await failExecutionJobAttempt(pool, {
          job,
          retryable: outcome.retryable,
          errorCode: outcome.errorCode,
          retryBackoffMs: config.retryBackoffMs,
        });
      }
    } catch {
      if (!leaseLost) {
        await failExecutionJobAttempt(pool, {
          job,
          retryable: true,
          errorCode: "worker_exception",
          retryBackoffMs: config.retryBackoffMs,
        }).catch(() => {});
      }
    } finally {
      clearInterval(heartbeat);
    }
  }

  async function pump(): Promise<void> {
    if (stopping || engine.kind === "disabled") return;
    if (pumping) {
      pumpAgain = true;
      return;
    }
    pumping = true;
    try {
      await reclaimExhaustedExpiredJobs(pool).catch(() => {});
      await reconcileExpiredMatches(pool).catch(() => {});

      while (!stopping && activeJobPromises.size < config.maxConcurrency) {
        const job = await claimNextExecutionJob(pool, {
          workerId: config.workerId,
          leaseDurationMs: config.leaseDurationMs,
        });
        if (!job) break;

        const runPromise = processClaimedJob(job).finally(() => {
          activeJobPromises.delete(runPromise);
          if (!stopping) {
            void pump();
          }
        });
        activeJobPromises.add(runPromise);
      }
    } catch {
      // Transient DB poll failure; next sweep retries safely.
    } finally {
      pumping = false;
      if (pumpAgain && !stopping) {
        pumpAgain = false;
        void pump();
      }
    }
  }

  function detachListener(target: pg.Client) {
    if (listenClient === target) {
      listenClient = null;
    }
    target.removeAllListeners();
    void target.end().catch(() => {});
  }

  function scheduleListenerReconnect() {
    if (stopping || listenReconnectTimer !== null) return;
    listenReconnectTimer = setTimeout(() => {
      listenReconnectTimer = null;
      void connectListener();
    }, 1_000);
    listenReconnectTimer.unref();
  }

  async function connectListener(): Promise<void> {
    if (stopping || engine.kind === "disabled") return;
    const nextClient = new pg.Client({
      connectionString: config.databaseUrl,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });
    listenClient = nextClient;

    const onDisconnect = () => {
      if (listenClient !== nextClient) return;
      detachListener(nextClient);
      scheduleListenerReconnect();
    };

    nextClient.on("notification", (msg) => {
      if (msg.channel === EXECUTION_JOBS_PG_CHANNEL) {
        void pump();
      }
    });
    nextClient.on("error", onDisconnect);
    nextClient.on("end", onDisconnect);

    try {
      await nextClient.connect();
      if (stopping || listenClient !== nextClient) {
        detachListener(nextClient);
        return;
      }
      await nextClient.query(`LISTEN ${EXECUTION_JOBS_PG_CHANNEL}`);
      // Drain any jobs enqueued while reconnecting.
      void pump();
    } catch {
      detachListener(nextClient);
      scheduleListenerReconnect();
    }
  }

  return {
    pool,
    engine,
    config,
    getActiveJobCount(): number {
      return activeJobPromises.size;
    },
    async triggerSweep(): Promise<void> {
      await pump();
    },
    async runCleanupNow() {
      return runRetentionCleanup(pool, config.retention);
    },
    async start(): Promise<void> {
      if (started) return;
      started = true;
      stopping = false;

      if (engine.kind === "disabled") {
        // Keep retention cleanup idle-safe and claim zero execution jobs while disabled.
        return;
      }

      if (engine.healthCheck) {
        const health = await engine.healthCheck();
        if (!health.ok) {
          started = false;
          throw new Error(
            `Refusing to start @outcode/worker (${engine.kind}): ${health.reason ?? "sandbox health check failed."}`,
          );
        }
      }

      await connectListener();

      sweepTimer = setInterval(() => {
        void pump();
      }, config.sweepIntervalMs);
      sweepTimer.unref();

      cleanupTimer = setInterval(() => {
        void runRetentionCleanup(pool, config.retention).catch(() => {});
      }, config.cleanupIntervalMs);
      cleanupTimer.unref();

      await pump();
    },
    async stop(): Promise<void> {
      if (!started && stopping) return;
      stopping = true;
      started = false;

      if (sweepTimer !== null) {
        clearInterval(sweepTimer);
        sweepTimer = null;
      }
      if (cleanupTimer !== null) {
        clearInterval(cleanupTimer);
        cleanupTimer = null;
      }
      if (listenReconnectTimer !== null) {
        clearTimeout(listenReconnectTimer);
        listenReconnectTimer = null;
      }
      if (listenClient) {
        detachListener(listenClient);
      }

      // Gracefully drain in-flight jobs up to shutdownTimeoutMs.
      if (activeJobPromises.size > 0) {
        let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
        await Promise.race([
          Promise.allSettled([...activeJobPromises]),
          new Promise<void>((resolve) => {
            timeoutHandle = setTimeout(resolve, config.shutdownTimeoutMs);
            timeoutHandle.unref();
          }),
        ]);
        if (timeoutHandle !== null) clearTimeout(timeoutHandle);
      }

      await pool.end().catch(() => {});
    },
  };
}
