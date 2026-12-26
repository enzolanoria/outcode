import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { createServer } from "node:net";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

const { fetch } = globalThis;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
    }
    if (
      specifier.startsWith(".") &&
      specifier.endsWith(".js") &&
      context.parentURL?.includes("/packages/realtime-contracts/src/")
    ) {
      return nextResolve(specifier.slice(0, -3) + ".ts", context);
    }
    if (specifier.startsWith("@/")) {
      const target = new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url);
      return nextResolve(target.href, context);
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const databaseUrl = process.env.OUTCODE_TEST_DATABASE_URL?.trim();
const webRoot = fileURLToPath(new URL("../", import.meta.url));
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitForServer(url, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return true;
    } catch {
      // Server still starting.
    }
    await delay(150);
  }
  return false;
}

test(
  "Phase 07.5A visitor analytics: PostgreSQL persistence, idempotency, concurrency, timezone bucketing, retention, serverless rate limiting, and owner HTTP security",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to an isolated test database." },
  async (t) => {
    const parsedUrl = new URL(databaseUrl);
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(parsedUrl.hostname));
    assert.equal(parsedUrl.pathname, "/outcode_test");

    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const {
      consumeServerlessRateLimit,
      getLandingVisitCount,
      getOwnerAnalyticsReport,
      pruneExpiredVisitorRecords,
      recordLandingVisit,
      resetAnalyticsLocalRateLimitCache,
    } = await import("../src/lib/analytics/visitors.ts");

    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
    const db = new pg.Client({ connectionString: databaseUrl });
    await db.connect();

    const createdUserIds = [];

    async function clearAnalyticsTables() {
      await db.query('DELETE FROM "visitor_session"');
      await db.query('DELETE FROM "visitor_daily_stat"');
      await db.query('DELETE FROM "visitor_counter"');
      await db.query('DELETE FROM "visitor_rate_limit"');
      resetAnalyticsLocalRateLimitCache();
    }

    async function createAuthUser(label, password) {
      const id = randomUUID();
      const email = `p075a-${label}-${id.slice(0, 8)}@example.com`;
      const now = new Date();
      const passwordHash = await hashPassword(password);

      await prisma.user.create({
        data: {
          id,
          name: `Test ${label}`,
          email,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        },
      });
      await prisma.account.create({
        data: {
          id: randomUUID(),
          accountId: id,
          providerId: "credential",
          userId: id,
          password: passwordHash,
          createdAt: now,
          updatedAt: now,
        },
      });
      await prisma.playerProfile.create({
        data: {
          userId: id,
          username: `p075a_${label}_${id.slice(0, 6)}`,
          displayName: `Test ${label}`,
          avatar: "robot",
          language: "cpp",
        },
      });
      createdUserIds.push(id);
      return { id, email, password };
    }

    t.after(async () => {
      await clearAnalyticsTables();
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      await db.end();
      await prisma.$disconnect();
    });

    await clearAnalyticsTables();

    // 1. Starts strictly at zero.
    assert.equal(await getLandingVisitCount(prisma, "test"), 0);
    const emptyReportRes = await getOwnerAnalyticsReport(prisma, {
      environment: "test",
      timeZone: "UTC",
      range: "7d",
      now: new Date("2026-12-26T12:00:00.000Z"),
    });
    assert.equal(emptyReportRes.status, "ok");
    if (emptyReportRes.status === "ok") {
      assert.equal(emptyReportRes.report.totalVisits, 0);
      assert.equal(emptyReportRes.report.visitsToday, 0);
      assert.equal(emptyReportRes.report.highestTrafficDay, null);
      assert.equal(emptyReportRes.report.averageDailyVisits, 0);
      assert.equal(emptyReportRes.report.dailySeries.length, 7);
    }

    // 2. Database constraints enforce data integrity.
    await assert.rejects(() =>
      db.query(`INSERT INTO "visitor_counter" ("environment", "totalVisits") VALUES ('test', -1)`),
    );
    await assert.rejects(() =>
      db.query(
        `INSERT INTO "visitor_session" ("environment", "tokenHash", "dayDate", "createdAt", "expiresAt")
         VALUES ('test', 'short', '2026-12-26', NOW(), NOW() + INTERVAL '1 hour')`,
      ),
    );

    // 3. Single visit, refresh deduplication, and 15-way concurrent idempotency.
    const sameTabSession = randomUUID();
    const concurrentSame = await Promise.all(
      Array.from({ length: 15 }, () =>
        recordLandingVisit(prisma, {
          sessionId: sameTabSession,
          environment: "test",
          timeZone: "UTC",
          now: new Date("2026-12-25T20:00:00.000Z"),
          clientKey: "198.51.100.1",
          skipRateLimit: true,
        }),
      ),
    );
    const countedCount = concurrentSame.filter((r) => r.status === "ok" && r.counted).length;
    assert.equal(countedCount, 1);
    assert.equal(await getLandingVisitCount(prisma, "test"), 1);

    // Repeat refresh with same sessionId never increments.
    const repeat = await recordLandingVisit(prisma, {
      sessionId: sameTabSession,
      environment: "test",
      timeZone: "UTC",
      now: new Date("2026-12-25T20:05:00.000Z"),
      clientKey: "198.51.100.1",
      skipRateLimit: true,
    });
    assert.equal(repeat.status, "ok");
    if (repeat.status === "ok") {
      assert.equal(repeat.counted, false);
      assert.equal(repeat.totalVisits, 1);
    }

    // 4. 10 concurrent distinct sessions increment accurately to 11.
    const distinctResults = await Promise.all(
      Array.from({ length: 10 }, () =>
        recordLandingVisit(prisma, {
          sessionId: randomUUID(),
          environment: "test",
          timeZone: "UTC",
          now: new Date("2026-12-26T10:00:00.000Z"),
          clientKey: "198.51.100.2",
          skipRateLimit: true,
        }),
      ),
    );
    assert.equal(distinctResults.filter((r) => r.status === "ok" && r.counted).length, 10);
    assert.equal(await getLandingVisitCount(prisma, "test"), 11);

    // 5. Environment isolation (preview and production remain strictly 0).
    assert.equal(await getLandingVisitCount(prisma, "preview"), 0);
    assert.equal(await getLandingVisitCount(prisma, "production"), 0);

    // 6. Timezone bucketing: 2026-12-25T20:00:00Z falls on 2026-12-26 in Asia/Manila.
    await recordLandingVisit(prisma, {
      sessionId: randomUUID(),
      environment: "preview",
      timeZone: "Asia/Manila",
      now: new Date("2026-12-25T20:00:00.000Z"),
      clientKey: "198.51.100.3",
      skipRateLimit: true,
    });
    const manilaRow = await prisma.visitorDailyStat.findUnique({
      where: { environment_dayDate: { environment: "preview", dayDate: "2026-12-26" } },
    });
    assert.equal(manilaRow?.visits, 1);

    // 7. Bounded retention pruning deletes expired dedupe records without losing cumulative or daily counts.
    const pruned = await pruneExpiredVisitorRecords(
      prisma,
      new Date("2026-12-28T00:00:00.000Z"),
      100,
    );
    assert.ok(pruned.prunedSessions >= 11);
    assert.equal(await getLandingVisitCount(prisma, "test"), 11);

    // 8. Serverless PostgreSQL rate limit persists across local cache resets (simulating multiple lambdas).
    const rlNow = new Date("2026-12-26T12:00:00.000Z");
    const rl1 = await consumeServerlessRateLimit(prisma, {
      scope: "visit_post",
      environment: "test",
      clientKey: "203.0.113.77",
      now: rlNow,
      maxOverride: 2,
      windowMsOverride: 60_000,
    });
    assert.equal(rl1.allowed, true);
    resetAnalyticsLocalRateLimitCache(); // Simulate cold serverless instance!
    const rl2 = await consumeServerlessRateLimit(prisma, {
      scope: "visit_post",
      environment: "test",
      clientKey: "203.0.113.77",
      now: rlNow,
      maxOverride: 2,
      windowMsOverride: 60_000,
    });
    assert.equal(rl2.allowed, true);
    resetAnalyticsLocalRateLimitCache();
    const rl3 = await consumeServerlessRateLimit(prisma, {
      scope: "visit_post",
      environment: "test",
      clientKey: "203.0.113.77",
      now: rlNow,
      maxOverride: 2,
      windowMsOverride: 60_000,
    });
    assert.equal(rl3.allowed, false);

    // 9. Owner analytics report accuracy & date-range filtering.
    const reportRes = await getOwnerAnalyticsReport(prisma, {
      environment: "test",
      timeZone: "UTC",
      range: "custom",
      from: "2026-12-25",
      to: "2026-12-26",
      now: new Date("2026-12-26T15:00:00.000Z"),
    });
    assert.equal(reportRes.status, "ok");
    if (reportRes.status === "ok") {
      assert.equal(reportRes.report.totalVisits, 11);
      assert.equal(reportRes.report.visitsToday, 10);
      assert.equal(reportRes.report.visitsLast7Days, 11);
      assert.equal(reportRes.report.visitsLast30Days, 11);
      assert.equal(reportRes.report.rangeTotalVisits, 11);
      assert.equal(reportRes.report.averageDailyVisits, 5.5);
      assert.deepEqual(reportRes.report.highestTrafficDay, { date: "2026-12-26", visits: 10 });
    }

    // 10. End-to-end HTTP verification against built Next.js server (owner auth + public counter API).
    const owner = await createAuthUser("owner", "CorrectHorse-Owner-99!");
    const player = await createAuthUser("player", "CorrectHorse-Player-99!");
    const port = await freePort();
    const origin = `http://127.0.0.1:${port}`;

    const serverProc = spawn(
      process.execPath,
      [
        fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url)),
        "start",
        "-H",
        "127.0.0.1",
        "-p",
        String(port),
      ],
      {
        cwd: webRoot,
        env: {
          ...process.env,
          DATABASE_URL: databaseUrl,
          BETTER_AUTH_URL: origin,
          BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET || "a".repeat(48),
          ANALYTICS_ENVIRONMENT: "test",
          ANALYTICS_TIMEZONE: "UTC",
          OUTCODE_OWNER_USER_ID: owner.id,
        },
        stdio: "pipe",
      },
    );

    t.after(() => {
      if (!serverProc.killed) serverProc.kill("SIGTERM");
    });

    const ready = await waitForServer(`${origin}/api/analytics/visits`);
    assert.equal(ready, true, "Next.js test server did not start in time.");

    // Helper to sign in and return session cookie header.
    async function signIn(email, password) {
      const res = await fetch(`${origin}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ email, password }),
      });
      assert.equal(res.status, 200);
      const setCookies = res.headers.getSetCookie();
      return setCookies.map((c) => c.split(";")[0]).join("; ");
    }

    // Public GET does not increment.
    const get1 = await fetch(`${origin}/api/analytics/visits`);
    assert.equal(get1.status, 200);
    const get1Body = await get1.json();
    assert.equal(get1Body.totalVisits, 11);

    // Cross-origin POST rejected.
    const evilPost = await fetch(`${origin}/api/analytics/visits`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
        "User-Agent": BROWSER_UA,
      },
      body: JSON.stringify({ sessionId: randomUUID(), path: "/" }),
    });
    assert.equal(evilPost.status, 403);

    // Bot and prefetch requests ignored without incrementing.
    const botPost = await fetch(`${origin}/api/analytics/visits`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        "User-Agent": "Googlebot/2.1",
      },
      body: JSON.stringify({ sessionId: randomUUID(), path: "/" }),
    });
    assert.equal(botPost.status, 200);
    const botBody = await botPost.json();
    assert.equal(botBody.counted, false);
    assert.equal(botBody.ignored, "automated_agent");
    assert.equal(botBody.totalVisits, 11);

    const prefetchPost = await fetch(`${origin}/api/analytics/visits`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        "User-Agent": BROWSER_UA,
        "Sec-Purpose": "prefetch",
      },
      body: JSON.stringify({ sessionId: randomUUID(), path: "/" }),
    });
    assert.equal(prefetchPost.status, 200);
    assert.equal((await prefetchPost.json()).ignored, "prefetch");

    // Genuine browser POST increments once, duplicate session does not.
    const httpTabId = randomUUID();
    const realPost1 = await fetch(`${origin}/api/analytics/visits`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        "User-Agent": BROWSER_UA,
      },
      body: JSON.stringify({ sessionId: httpTabId, path: "/" }),
    });
    assert.equal(realPost1.status, 200);
    const realBody1 = await realPost1.json();
    assert.equal(realBody1.counted, true);
    assert.equal(realBody1.totalVisits, 12);

    const realPost2 = await fetch(`${origin}/api/analytics/visits`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        "User-Agent": BROWSER_UA,
      },
      body: JSON.stringify({ sessionId: httpTabId, path: "/" }),
    });
    assert.equal(realPost2.status, 200);
    const realBody2 = await realPost2.json();
    assert.equal(realBody2.counted, false);
    assert.equal(realBody2.totalVisits, 12);

    // Owner API authorization checks: 401 signed out, 403 non-owner, 200 owner.
    const unauthApi = await fetch(`${origin}/api/admin/analytics?range=7d`);
    assert.equal(unauthApi.status, 401);

    const playerCookie = await signIn(player.email, player.password);
    const playerApi = await fetch(`${origin}/api/admin/analytics?range=7d`, {
      headers: { Cookie: playerCookie },
    });
    assert.equal(playerApi.status, 403);

    const ownerCookie = await signIn(owner.email, owner.password);
    const ownerApi = await fetch(`${origin}/api/admin/analytics?range=7d`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(ownerApi.status, 200);
    assert.match(ownerApi.headers.get("cache-control") ?? "", /private,\s*no-store/);
    assert.match(ownerApi.headers.get("vary") ?? "", /Cookie/i);
    const ownerApiBody = await ownerApi.json();
    assert.equal(ownerApiBody.status, "ok");
    assert.equal(ownerApiBody.report.totalVisits, 12);

    // Invalid custom date range returns 400.
    const badRangeApi = await fetch(
      `${origin}/api/admin/analytics?range=custom&from=2026-12-26&to=2026-12-20`,
      { headers: { Cookie: ownerCookie } },
    );
    assert.equal(badRangeApi.status, 400);

    // Owner page route access & exclusive Analytics nav link visibility.
    const unauthPage = await fetch(`${origin}/admin/analytics`, { redirect: "manual" });
    assert.equal(unauthPage.status, 307);
    assert.match(unauthPage.headers.get("location") ?? "", /\/login$/);

    const playerPage = await fetch(`${origin}/admin/analytics`, {
      headers: { Cookie: playerCookie },
    });
    assert.equal(playerPage.status, 404);

    const playerDash = await fetch(`${origin}/dashboard`, {
      headers: { Cookie: playerCookie },
    });
    assert.equal(playerDash.status, 200);
    const playerDashHtml = await playerDash.text();
    assert.doesNotMatch(playerDashHtml, /\/admin\/analytics/);

    const ownerPage = await fetch(`${origin}/admin/analytics`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(ownerPage.status, 200);
    const ownerPageHtml = await ownerPage.text();
    assert.match(ownerPageHtml, /Visitor analytics\./);
    assert.match(ownerPageHtml, /\/admin\/analytics/);
  },
);
