import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import {
  PRESENCE_RECONNECT_GRACE_MS,
  REALTIME_IDLE_REVALIDATE_MS,
} from "@outcode/realtime-contracts";
import {
  isValidRealtimeSecret,
  resolveAllowedRealtimeOrigins,
} from "@outcode/realtime-contracts/tickets";

export type RealtimeServerConfig = {
  host: string;
  port: number;
  databaseUrl: string;
  realtimeTokenSecret: string;
  allowedOrigins: string[];
  maxSocketsPerUser: number;
  maxSocketsPerIp: number;
  handshakeRateWindowMs: number;
  handshakeRateMaxPerIp: number;
  idleRevalidateMs: number;
  reconnectGraceMs: number;
  replayGuardMaxEntries: number;
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_WEB_ENV = path.resolve(__dirname, "../../web/.env");
const LOCAL_ENV = path.resolve(__dirname, "../.env");

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadRealtimeEnv() {
  if (existsSync(LOCAL_ENV)) {
    dotenv.config({ path: LOCAL_ENV, quiet: true });
  }
  if (existsSync(DEFAULT_WEB_ENV)) {
    dotenv.config({ path: DEFAULT_WEB_ENV, quiet: true });
  }
}

export function resolveRealtimeConfig(
  env: Record<string, string | undefined> = process.env,
): RealtimeServerConfig {
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be configured before starting @outcode/realtime.");
  }

  const realtimeTokenSecret = env.REALTIME_TOKEN_SECRET?.trim();
  if (!isValidRealtimeSecret(realtimeTokenSecret)) {
    throw new Error(
      "REALTIME_TOKEN_SECRET must be configured (at least 32 characters) before starting @outcode/realtime.",
    );
  }

  const host = env.REALTIME_HOST?.trim() || "127.0.0.1";
  const rawPort = env.REALTIME_PORT?.trim();
  const port = rawPort === "0" ? 0 : parsePositiveInt(rawPort, 4001);

  const baseUrl = env.BETTER_AUTH_URL?.trim() || "http://127.0.0.1:3000";
  const allowedOrigins = resolveAllowedRealtimeOrigins({
    baseUrl,
    configuredOrigins: env.REALTIME_ALLOWED_ORIGINS,
  });

  if (allowedOrigins.length === 0) {
    throw new Error(
      "No valid allowed realtime origins resolved. Check BETTER_AUTH_URL and REALTIME_ALLOWED_ORIGINS.",
    );
  }

  return {
    host,
    port,
    databaseUrl,
    realtimeTokenSecret,
    allowedOrigins,
    maxSocketsPerUser: parsePositiveInt(env.REALTIME_MAX_SOCKETS_PER_USER, 6),
    maxSocketsPerIp: parsePositiveInt(env.REALTIME_MAX_SOCKETS_PER_IP, 20),
    handshakeRateWindowMs: parsePositiveInt(env.REALTIME_HANDSHAKE_WINDOW_MS, 60_000),
    handshakeRateMaxPerIp: parsePositiveInt(env.REALTIME_HANDSHAKE_MAX_PER_IP, 60),
    idleRevalidateMs: parsePositiveInt(
      env.REALTIME_IDLE_REVALIDATE_MS,
      REALTIME_IDLE_REVALIDATE_MS,
    ),
    reconnectGraceMs: parsePositiveInt(
      env.REALTIME_RECONNECT_GRACE_MS,
      PRESENCE_RECONNECT_GRACE_MS,
    ),
    replayGuardMaxEntries: parsePositiveInt(env.REALTIME_REPLAY_GUARD_MAX, 10_000),
  };
}
