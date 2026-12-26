import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { io as createSocketClient } from "socket.io-client";
import {
  pgSessionNotificationSchema,
  REALTIME_SESSION_PG_CHANNEL,
} from "@outcode/realtime-contracts";
import { mintUserRealtimeTicket } from "@outcode/realtime-contracts/tickets";

const { Headers, Request, setTimeout } = globalThis;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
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
const rolesSqlPath = new URL("../../../infra/supabase/roles.sql", import.meta.url);
const revokeRolesSqlPath = new URL("../../../infra/supabase/revoke-roles.sql", import.meta.url);

function roleConnectionString(baseUrl, roleName, password) {
  const parsed = new URL(baseUrl);
  parsed.username = roleName;
  parsed.password = password;
  return parsed.toString();
}

async function expectPgError(fn, expectedCodes) {
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `Expected PostgreSQL error (${expectedCodes.join("/")}), but query succeeded.`);
  assert.ok(
    expectedCodes.includes(caught.code),
    `Expected PG error code in [${expectedCodes.join(", ")}], got ${caught.code}: ${caught.message}`,
  );
}

test(
  "Phase 2 LAN Handoff, Cross-Origin Session Isolation, Hidden-Test RLS, and Realtime Revocation",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to an isolated test database." },
  async (t) => {
    const parsedUrl = new URL(databaseUrl);
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(parsedUrl.hostname));
    assert.equal(parsedUrl.pathname, "/outcode_test");

    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { createAuthForEnv } = await import("../src/lib/auth.ts");
    const {
      consumeDbRateLimit,
      createLanHandoffCode,
      hashLanHandoffCode,
      normalizeLanHandoffCode,
      redeemLanHandoffCode,
    } = await import("../src/lib/auth-lan-handoff.ts");
    const { getPublishedProblemBySlug, listPublishedProblems } =
      await import("../src/lib/execution/problems.ts");
    const { resolveRealtimeConfig } = await import("../../realtime/src/config.ts");
    const { createRealtimeServer } = await import("../../realtime/src/server.ts");

    const adminDb = new pg.Client({ connectionString: databaseUrl });
    await adminDb.connect();

    const onlinePw = `p2_online_${randomUUID().replaceAll("-", "")}`;
    const lanPw = `p2_lan_${randomUUID().replaceAll("-", "")}`;
    const userId = `p2-user-${randomUUID()}`;
    const email = `${userId}@example.test`;
    const subId = randomUUID();
    const rateKey = `p2:test-limit:${randomUUID()}`;

    const onlineSecret = `online_secret_${randomUUID().replaceAll("-", "")}`;
    const lanSecret = `lan_secret_${randomUUID().replaceAll("-", "")}`;
    const handoffPepper = `handoff_pepper_${randomUUID().replaceAll("-", "")}`;
    const realtimeSecret = `realtime_secret_${randomUUID().replaceAll("-", "")}`;

    let onlinePrisma = null;
    let lanPrisma = null;
    let onlinePg = null;
    let lanPg = null;
    let realtimeServer = null;
    let activeSocket = null;
    let rejectedSocket = null;

    t.after(async () => {
      activeSocket?.close();
      rejectedSocket?.close();
      await realtimeServer?.stop().catch(() => {});
      await onlinePrisma?.$disconnect().catch(() => {});
      await lanPrisma?.$disconnect().catch(() => {});
      await onlinePg?.end().catch(() => {});
      await lanPg?.end().catch(() => {});
      await adminDb.query('DELETE FROM "rate_limit" WHERE "key" = $1', [rateKey]).catch(() => {});
      await adminDb.query('DELETE FROM "submission" WHERE "id" = $1', [subId]).catch(() => {});
      await adminDb.query('DELETE FROM "user" WHERE "id" = $1', [userId]).catch(() => {});
      const revokeSql = readFileSync(revokeRolesSqlPath, "utf8");
      await adminDb.query(revokeSql).catch(() => {});
      await adminDb.end().catch(() => {});
    });

    // 1. Seed user, profile, and a submission with BOTH a public and a hidden case result.
    const ownerPrisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: databaseUrl }),
    });
    t.after(async () => {
      await ownerPrisma.$disconnect().catch(() => {});
    });

    const problem = await ownerPrisma.problem.findFirst({
      where: { isPublished: true, activeRevisionId: { not: null } },
      select: {
        id: true,
        slug: true,
        activeRevisionId: true,
      },
    });
    assert.ok(problem && problem.activeRevisionId);

    const ownerHiddenCount = await ownerPrisma.problemTestCase.count({
      where: { problemRevisionId: problem.activeRevisionId, isHidden: true },
    });
    assert.ok(ownerHiddenCount > 0, "Expected seeded problem to have hidden test cases.");

    await ownerPrisma.user.create({
      data: {
        id: userId,
        name: "Phase2 Player",
        email,
        playerProfile: {
          create: {
            username: `p2_${userId.slice(-10)}`,
            displayName: "Phase2 Player",
            avatar: "fox",
            language: "cpp",
          },
        },
      },
    });

    await ownerPrisma.submission.create({
      data: {
        id: subId,
        userId,
        problemId: problem.id,
        problemRevisionId: problem.activeRevisionId,
        kind: "submit",
        language: "cpp",
        sourceCode: "int main() { return 0; }",
        evaluationConfig: { engineMode: "piston", isSimulated: false },
        status: "completed",
        verdict: "accepted",
        passedCount: 2,
        totalCount: 2,
        hiddenPassedCount: 1,
        hiddenTotalCount: 1,
        completedAt: new Date(),
        caseResults: {
          create: [
            { orderIndex: 0, isHidden: false, status: "accepted", stdout: "public-out" },
            { orderIndex: 1, isHidden: true, status: "accepted", stdout: null, stderr: null },
          ],
        },
      },
    });

    // 2. Verify lan_auth_handoff SQL CHECK constraints.
    await expectPgError(
      () =>
        adminDb.query(
          `INSERT INTO "lan_auth_handoff" ("id","codeHash","userId","createdAt","expiresAt")
           VALUES ($1,'short',$2,NOW(),NOW() + INTERVAL '60 seconds')`,
          [randomUUID(), userId],
        ),
      ["23514"],
    );
    await expectPgError(
      () =>
        adminDb.query(
          `INSERT INTO "lan_auth_handoff" ("id","codeHash","userId","createdAt","expiresAt")
           VALUES ($1,$2,$3,NOW(),NOW() - INTERVAL '10 seconds')`,
          [randomUUID(), "a".repeat(64), userId],
        ),
      ["23514"],
    );

    // 3. Provision hardened Phase 2 least-privilege roles & RLS policies.
    const rolesSql = readFileSync(rolesSqlPath, "utf8");
    await adminDb.query(rolesSql);
    await adminDb.query(`ALTER ROLE outcode_online_practice WITH PASSWORD '${onlinePw}'`);
    await adminDb.query(`ALTER ROLE outcode_lan_host WITH PASSWORD '${lanPw}'`);

    const onlineConnStr = roleConnectionString(databaseUrl, "outcode_online_practice", onlinePw);
    const lanConnStr = roleConnectionString(databaseUrl, "outcode_lan_host", lanPw);

    onlinePrisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: onlineConnStr }) });
    lanPrisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: lanConnStr }) });
    onlinePg = new pg.Client({ connectionString: onlineConnStr });
    lanPg = new pg.Client({ connectionString: lanConnStr });
    await onlinePg.connect();
    await lanPg.connect();

    // 4. Verify outcode_online_practice CANNOT read hidden tests, hidden case results, or multiplayer tables.
    const onlineHiddenCases = await onlinePg.query(
      `SELECT "id", "input", "expectedOutput" FROM "problem_test_case" WHERE "isHidden" = true`,
    );
    assert.equal(
      onlineHiddenCases.rows.length,
      0,
      "RLS must hide ALL hidden problem_test_case rows.",
    );

    const onlineHiddenSubResults = await onlinePg.query(
      `SELECT "id" FROM "submission_case_result" WHERE "submissionId" = $1 AND "isHidden" = true`,
      [subId],
    );
    assert.equal(
      onlineHiddenSubResults.rows.length,
      0,
      "RLS must hide ALL hidden submission_case_result rows.",
    );

    const onlinePublicSubResults = await onlinePg.query(
      `SELECT "id" FROM "submission_case_result" WHERE "submissionId" = $1`,
      [subId],
    );
    assert.equal(onlinePublicSubResults.rows.length, 1);

    // Yet problem listing & detail STILL report exact hiddenTestCount via problem_revision_hidden_counts view!
    const onlineProblemDetail = await getPublishedProblemBySlug(onlinePrisma, problem.slug);
    assert.ok(onlineProblemDetail);
    assert.equal(onlineProblemDetail.hiddenTestCount, ownerHiddenCount);
    const onlineProblems = await listPublishedProblems(onlinePrisma);
    const matchingSummary = onlineProblems.find((p) => p.slug === problem.slug);
    assert.ok(matchingSummary);
    assert.equal(matchingSummary.hiddenTestCount, ownerHiddenCount);

    // Revoked multiplayer & queue tables fail with 42501 for outcode_online_practice.
    for (const forbiddenTable of [
      "room",
      "room_member",
      "match",
      "match_participant",
      "match_problem",
      "execution_job",
      "integrity_event",
    ]) {
      await expectPgError(
        () => onlinePg.query(`SELECT 1 FROM "${forbiddenTable}" LIMIT 1`),
        ["42501"],
      );
    }

    // Split lan_auth_handoff privileges: online cannot UPDATE, lan cannot INSERT.
    await expectPgError(
      () => onlinePg.query(`UPDATE "lan_auth_handoff" SET "consumedAt" = NOW()`),
      ["42501"],
    );
    await expectPgError(
      () =>
        lanPg.query(
          `INSERT INTO "lan_auth_handoff" ("id","codeHash","userId","createdAt","expiresAt")
           VALUES ($1,$2,$3,NOW(),NOW() + INTERVAL '60 seconds')`,
          [randomUUID(), "b".repeat(64), userId],
        ),
      ["42501"],
    );

    // 5. Verify Better Auth blocks password auth on lan_multiplayer & isolates session secrets across origins.
    const onlineAuth = createAuthForEnv(
      {
        NODE_ENV: "production",
        OUTCODE_DEPLOYMENT_MODE: "online_practice",
        BETTER_AUTH_URL: "https://outcode-online.example.test",
        BETTER_AUTH_SECRET: onlineSecret,
        AVATAR_STORAGE_DRIVER: "supabase",
        EXECUTION_ENGINE: "disabled",
      },
      onlinePrisma,
    );

    const lanAuth = createAuthForEnv(
      {
        NODE_ENV: "production",
        OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
        BETTER_AUTH_URL: "https://outcode-lan.duckdns.org:3443",
        BETTER_AUTH_SECRET: lanSecret,
        EXECUTION_ENGINE: "piston",
        EXECUTION_PUBLIC_ENABLED: "false",
      },
      lanPrisma,
    );

    const blockedSignIn = await lanAuth.handler(
      new Request("https://outcode-lan.duckdns.org:3443/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://outcode-lan.duckdns.org:3443",
        },
        body: JSON.stringify({ email, password: "correct horse battery staple" }),
      }),
    );
    assert.equal(blockedSignIn.status, 403);
    const blockedBody = await blockedSignIn.json();
    assert.equal(blockedBody.code, "LAN_HANDOFF_REQUIRED");

    // 6. Create single-use handoff code as `outcode_online_practice` and verify only HMAC hash is stored.
    const issued = await createLanHandoffCode(onlinePrisma, {
      userId,
      pepper: handoffPepper,
      ttlSeconds: 60,
    });
    const normalizedIssued = normalizeLanHandoffCode(issued.code);
    assert.ok(normalizedIssued);
    const expectedHash = hashLanHandoffCode(normalizedIssued, handoffPepper);
    const storedRow = await adminDb.query(
      `SELECT "codeHash", "consumedAt" FROM "lan_auth_handoff" WHERE "userId" = $1`,
      [userId],
    );
    assert.equal(storedRow.rows.length, 1);
    assert.equal(storedRow.rows[0].codeHash, expectedHash);
    assert.notEqual(storedRow.rows[0].codeHash, issued.code);
    assert.equal(storedRow.rows[0].consumedAt, null);

    // 7. Concurrent atomic redemption as `outcode_lan_host`: EXACTLY 1 succeeds, 1 fails (replay blocked!).
    const [r1, r2] = await Promise.all([
      redeemLanHandoffCode(lanPrisma, {
        rawCode: issued.code,
        pepper: handoffPepper,
        authSecret: lanSecret,
        secureCookie: true,
        ipAddress: "192.168.1.44",
      }),
      redeemLanHandoffCode(lanPrisma, {
        rawCode: issued.code,
        pepper: handoffPepper,
        authSecret: lanSecret,
        secureCookie: true,
        ipAddress: "192.168.1.45",
      }),
    ]);
    const wins = [r1, r2].filter((r) => r.ok);
    const fails = [r1, r2].filter((r) => !r.ok);
    assert.equal(wins.length, 1, "Exactly one concurrent redemption must succeed.");
    assert.equal(fails.length, 1, "Concurrent replay must fail closed.");

    const winningRedeem = wins[0];
    assert.equal(winningRedeem.userId, userId);
    assert.equal(winningRedeem.cookieName, "__Secure-outcode.session_token");

    // Sequential replay also fails.
    const replayAttempt = await redeemLanHandoffCode(lanPrisma, {
      rawCode: issued.code,
      pepper: handoffPepper,
      authSecret: lanSecret,
      secureCookie: true,
    });
    assert.equal(replayAttempt.ok, false);

    // Expired code fails redemption.
    const expiredIssued = await createLanHandoffCode(onlinePrisma, {
      userId,
      pepper: handoffPepper,
      ttlSeconds: 1,
      now: new Date(Date.now() - 10_000),
    });
    const expiredAttempt = await redeemLanHandoffCode(lanPrisma, {
      rawCode: expiredIssued.code,
      pepper: handoffPepper,
      authSecret: lanSecret,
      secureCookie: true,
    });
    assert.equal(expiredAttempt.ok, false);

    // 8. Native Better Auth session verification & cross-origin secret isolation!
    const lanCookiePair = winningRedeem.setCookieHeader.split(";")[0];
    const lanSession = await lanAuth.api.getSession({
      headers: new Headers({ cookie: lanCookiePair }),
    });
    assert.ok(lanSession, "LAN Better Auth must validate the handoff-minted signed cookie.");
    assert.equal(lanSession.user.id, userId);
    assert.equal(lanSession.session.id, winningRedeem.sessionId);

    // Same cookie presented to Online Practice (distinct BETTER_AUTH_SECRET) MUST be rejected!
    const crossOriginSession = await onlineAuth.api.getSession({
      headers: new Headers({ cookie: lanCookiePair }),
    });
    assert.equal(
      crossOriginSession,
      null,
      "LAN session cookie must NOT validate against Online Practice BETTER_AUTH_SECRET.",
    );

    // 9. Verify DB-backed rate limiter persists counts in `rate_limit`.
    const baseNow = Date.now();
    for (let i = 0; i < 5; i += 1) {
      const lim = await consumeDbRateLimit(lanPrisma, {
        key: rateKey,
        windowSeconds: 60,
        maxAttempts: 5,
        nowMs: baseNow + i * 100,
      });
      assert.equal(lim.allowed, true);
    }
    const blockedLimit = await consumeDbRateLimit(lanPrisma, {
      key: rateKey,
      windowSeconds: 60,
      maxAttempts: 5,
      nowMs: baseNow + 1000,
    });
    assert.equal(blockedLimit.allowed, false);
    assert.ok(blockedLimit.retryAfterSeconds > 0);

    // 10. Realtime HTTPS LAN connectivity, origin rejection, and sign-out session eviction!
    const rtConfig = resolveRealtimeConfig({
      OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
      DATABASE_URL: lanConnStr,
      REALTIME_TOKEN_SECRET: realtimeSecret,
      BETTER_AUTH_URL: "https://outcode-lan.duckdns.org:3443",
      REALTIME_HOST: "127.0.0.1",
      REALTIME_PORT: "0",
      REALTIME_TRUST_PROXY_HOPS: "1",
    });
    realtimeServer = createRealtimeServer(rtConfig);
    const { port: rtPort } = await realtimeServer.start();
    const rtEndpoint = `http://127.0.0.1:${rtPort}`;

    // Cross-origin / plain-HTTP origin rejected by realtime server.
    const badTicket = mintUserRealtimeTicket({
      userId,
      sessionId: winningRedeem.sessionId,
      secret: realtimeSecret,
    });
    rejectedSocket = createSocketClient(rtEndpoint, {
      transports: ["websocket"],
      reconnection: false,
      auth: { token: badTicket.token },
      extraHeaders: { Origin: "http://192.168.1.50:3000" },
    });
    const badOriginErr = await new Promise((resolve) => {
      rejectedSocket.once("connect_error", (err) => resolve(err));
      rejectedSocket.once("connect", () => resolve(null));
    });
    assert.ok(badOriginErr, "Plain HTTP origin must be rejected by LAN realtime server.");
    rejectedSocket.close();

    // Valid HTTPS LAN origin + redeemed LAN session connects cleanly.
    const goodTicket = mintUserRealtimeTicket({
      userId,
      sessionId: winningRedeem.sessionId,
      secret: realtimeSecret,
    });
    activeSocket = createSocketClient(rtEndpoint, {
      transports: ["websocket"],
      reconnection: false,
      auth: { token: goodTicket.token },
      extraHeaders: {
        Origin: "https://outcode-lan.duckdns.org:3443",
        "X-Forwarded-For": "192.168.1.44",
      },
    });
    await new Promise((resolve, reject) => {
      activeSocket.once("connect", resolve);
      activeSocket.once("connect_error", reject);
    });

    const disconnectedPromise = new Promise((resolve) => {
      activeSocket.once("disconnect", (reason) => resolve(reason));
    });

    // Sign out via LAN Better Auth + emit pg_notify('outcode_session_events') -> live socket evicted!
    const signOutResp = await lanAuth.handler(
      new Request("https://outcode-lan.duckdns.org:3443/api/auth/sign-out", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://outcode-lan.duckdns.org:3443",
          cookie: lanCookiePair,
        },
        body: "{}",
      }),
    );
    assert.equal(signOutResp.ok, true);

    const postSignOutSession = await lanAuth.api.getSession({
      headers: new Headers({ cookie: lanCookiePair }),
    });
    assert.equal(postSignOutSession, null, "Signed-out LAN session must be revoked in DB.");

    const revokePayload = pgSessionNotificationSchema.parse({
      type: "session_revoked",
      sessionId: winningRedeem.sessionId,
      userId,
      emittedAtMs: Date.now(),
    });
    await lanPg.query(`SELECT pg_notify($1, $2)`, [
      REALTIME_SESSION_PG_CHANNEL,
      JSON.stringify(revokePayload),
    ]);

    const disconnectReason = await Promise.race([
      disconnectedPromise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Timed out waiting for socket eviction.")), 5_000),
      ),
    ]);
    assert.ok(disconnectReason, "Socket must be evicted immediately on session revocation.");
  },
);
