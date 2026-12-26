import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { SUPABASE_ROOT_CA } from "./supabase-root-ca";

const globalForPrisma = globalThis as typeof globalThis & { prisma?: PrismaClient };

const MIN_PG_POOL_MAX = 1;
const MAX_PG_POOL_MAX = 20;
const DEFAULT_SERVERLESS_PG_POOL_MAX = 2;
const DEFAULT_LOCAL_PG_POOL_MAX = 10;

export function resolvePgPoolMax(env: Record<string, string | undefined> = process.env): number {
  const fallback = env.VERCEL === "1" ? DEFAULT_SERVERLESS_PG_POOL_MAX : DEFAULT_LOCAL_PG_POOL_MAX;
  const raw = env.PG_POOL_MAX?.trim();
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(MAX_PG_POOL_MAX, Math.max(MIN_PG_POOL_MAX, parsed));
}

export function resolvePgConnection(connectionString: string) {
  if (!URL.canParse(connectionString)) throw new Error("Invalid database URL.");
  const url = new URL(connectionString);
  if (!url.hostname.endsWith(".pooler.supabase.com")) return { connectionString };

  // pg's connection-string parser replaces the entire ssl object for URL-level
  // TLS options. Only allow the documented pooler options and enforce TLS here.
  for (const key of url.searchParams.keys()) {
    if (key !== "sslmode" && key !== "pgbouncer") {
      throw new Error("Unsupported Supabase pooler connection option.");
    }
  }
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.href,
    ssl: { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true },
  };
}

export function getPrisma() {
  const cached = globalForPrisma.prisma;
  // A client from before Prisma generation can survive a Next.js hot reload.
  // Keep the singleton only when it belongs to the current generated constructor.
  if (cached && cached.constructor === PrismaClient) return cached;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  const max = resolvePgPoolMax();
  const client = new PrismaClient({
    adapter: new PrismaPg({ ...resolvePgConnection(connectionString), max }),
  });
  globalForPrisma.prisma = client;
  return client;
}
