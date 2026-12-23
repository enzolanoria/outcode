import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as typeof globalThis & { prisma?: PrismaClient };

export function getPrisma() {
  const cached = globalForPrisma.prisma;
  // A client from before Prisma generation can survive a Next.js hot reload.
  // Keep the singleton only when it belongs to the current generated constructor.
  if (cached && cached.constructor === PrismaClient) return cached;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  globalForPrisma.prisma = client;
  return client;
}
