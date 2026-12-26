import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export{}", shortCircuit: true };
    }
    if (specifier === "@/generated/prisma/client") {
      return nextResolve(
        new URL("../src/generated/prisma/client.ts", import.meta.url).href,
        context,
      );
    }
    if (
      specifier.startsWith(".") &&
      (context.parentURL?.includes("/generated/prisma/") || specifier === "./supabase-root-ca") &&
      !/\.[cm]?[jt]s$/.test(specifier)
    ) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

test("Prisma replaces a pre-Phase 03C cached client and reuses the current generation", async () => {
  const { getPrisma } = await import("../src/lib/db.ts");
  const previousUrl = process.env.DATABASE_URL;
  // Creating a PrismaClient is lazy, so this regression check needs no database connection.
  process.env.DATABASE_URL ||= "postgresql://test:test@127.0.0.1:5432/test";
  const previousCache = globalThis.prisma;
  class PreviousPrismaClient {
    playerProfile = { findUnique() {} };
  }
  const stale = new PreviousPrismaClient();
  globalThis.prisma = stale;
  let current;
  try {
    assert.throws(() => stale.firstCommitAttempt.findUnique(), TypeError);
    current = getPrisma();
    assert.notEqual(current, stale);
    assert.equal(typeof current.firstCommitAttempt.findUnique, "function");
    assert.equal(getPrisma(), current);
  } finally {
    if (current) await current.$disconnect();
    if (previousCache === undefined) delete globalThis.prisma;
    else globalThis.prisma = previousCache;
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  }
});
