import pg from "pg";
import {
  pgMatchNotificationSchema,
  pgRoomNotificationSchema,
  pgSessionNotificationSchema,
  pgSubmissionNotificationSchema,
  REALTIME_MATCH_PG_CHANNEL,
  REALTIME_PG_CHANNEL,
  REALTIME_SESSION_PG_CHANNEL,
  REALTIME_SUBMISSION_PG_CHANNEL,
  type PgMatchNotification,
  type PgRoomNotification,
  type PgSessionNotification,
  type PgSubmissionNotification,
} from "@outcode/realtime-contracts";

export type PgBridgeOptions = {
  databaseUrl: string;
  onRoomNotification: (notification: PgRoomNotification) => void;
  onSessionNotification: (notification: PgSessionNotification) => void;
  onSubmissionNotification?: (notification: PgSubmissionNotification) => void;
  onMatchNotification?: (notification: PgMatchNotification) => void;
  onHealthChange: (healthy: boolean) => void;
  clientFactory?: (connectionString: string) => pg.Client;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
};

/**
 * Dedicated PostgreSQL LISTEN/NOTIFY bridge outside the query pool.
 * Reports health transitions immediately and reconnects with bounded exponential backoff.
 */
export function createPgNotificationBridge(options: PgBridgeOptions) {
  const clientFactory =
    options.clientFactory ??
    ((connectionString: string) =>
      new pg.Client({
        connectionString,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
      }));
  const reconnectBaseMs = options.reconnectBaseMs ?? 500;
  const reconnectMaxMs = options.reconnectMaxMs ?? 5_000;

  let client: pg.Client | null = null;
  let stopped = false;
  let healthy = false;
  let reconnectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  function setHealthy(next: boolean) {
    if (healthy === next) return;
    healthy = next;
    options.onHealthChange(next);
  }

  function clearReconnectTimer() {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function scheduleReconnect() {
    if (stopped || reconnectTimer !== null) return;
    const delayMs = Math.min(reconnectBaseMs * 2 ** Math.min(reconnectAttempt, 4), reconnectMaxMs);
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, delayMs);
  }

  function handleNotification(message: pg.Notification) {
    if (!message.payload) return;
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(message.payload);
    } catch {
      return;
    }

    if (message.channel === REALTIME_PG_CHANNEL) {
      const parsed = pgRoomNotificationSchema.safeParse(parsedJson);
      if (parsed.success) {
        options.onRoomNotification(parsed.data);
      }
      return;
    }

    if (message.channel === REALTIME_SESSION_PG_CHANNEL) {
      const parsed = pgSessionNotificationSchema.safeParse(parsedJson);
      if (parsed.success) {
        options.onSessionNotification(parsed.data);
      }
      return;
    }

    if (message.channel === REALTIME_SUBMISSION_PG_CHANNEL) {
      const parsed = pgSubmissionNotificationSchema.safeParse(parsedJson);
      if (parsed.success) {
        options.onSubmissionNotification?.(parsed.data);
      }
      return;
    }

    if (message.channel === REALTIME_MATCH_PG_CHANNEL) {
      const parsed = pgMatchNotificationSchema.safeParse(parsedJson);
      if (parsed.success) {
        options.onMatchNotification?.(parsed.data);
      }
    }
  }

  function detachClient(target: pg.Client) {
    if (client === target) {
      client = null;
    }
    target.removeAllListeners();
    void target.end().catch(() => {});
  }

  async function connect(): Promise<boolean> {
    if (stopped) return false;
    clearReconnectTimer();

    const nextClient = clientFactory(options.databaseUrl);
    client = nextClient;

    const onDisconnect = () => {
      if (client !== nextClient) return;
      detachClient(nextClient);
      setHealthy(false);
      scheduleReconnect();
    };

    nextClient.on("notification", handleNotification);
    nextClient.on("error", onDisconnect);
    nextClient.on("end", onDisconnect);

    try {
      await nextClient.connect();
      if (stopped || client !== nextClient) {
        detachClient(nextClient);
        return false;
      }
      await nextClient.query(`LISTEN ${REALTIME_PG_CHANNEL}`);
      await nextClient.query(`LISTEN ${REALTIME_SESSION_PG_CHANNEL}`);
      await nextClient.query(`LISTEN ${REALTIME_SUBMISSION_PG_CHANNEL}`);
      await nextClient.query(`LISTEN ${REALTIME_MATCH_PG_CHANNEL}`);
      if (stopped || client !== nextClient) {
        detachClient(nextClient);
        return false;
      }
      reconnectAttempt = 0;
      setHealthy(true);
      return true;
    } catch {
      detachClient(nextClient);
      setHealthy(false);
      scheduleReconnect();
      return false;
    }
  }

  return {
    async start(): Promise<boolean> {
      stopped = false;
      return connect();
    },
    isHealthy(): boolean {
      return healthy;
    },
    /**
     * Forces the underlying LISTEN client to drop so automated tests can verify
     * degraded bridge reporting, HTTP polling fallback, and automatic recovery.
     */
    async forceDisconnectForTest() {
      const current = client;
      if (!current) return;
      client = null;
      current.removeAllListeners();
      setHealthy(false);
      await current.end().catch(() => {});
      scheduleReconnect();
    },
    async stop() {
      stopped = true;
      clearReconnectTimer();
      setHealthy(false);
      const current = client;
      client = null;
      if (current) {
        current.removeAllListeners();
        await current.end().catch(() => {});
      }
    },
  };
}
