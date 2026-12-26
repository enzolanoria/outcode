import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import process from "node:process";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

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
const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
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
  "Phase 1 Shared Supabase Foundation: BrowserPracticeCheck, submission integrity CHECKs, and least-privilege DB roles",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to an isolated test database." },
  async (t) => {
    const parsedUrl = new URL(databaseUrl);
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(parsedUrl.hostname));
    assert.equal(parsedUrl.pathname, "/outcode_test");
    assert.ok(repoRoot.length > 0);

    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { listBrowserPracticeChecksForUser, upsertBrowserPracticeCheck } =
      await import("../src/lib/execution/browser-practice.ts");

    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
    const adminDb = new pg.Client({ connectionString: databaseUrl });
    await adminDb.connect();

    const onlinePw = `online_${randomUUID().replaceAll("-", "")}`;
    const lanPw = `lan_${randomUUID().replaceAll("-", "")}`;
    const userId = `p1-user-${randomUUID()}`;
    const roomId = randomUUID();
    const matchId = randomUUID();
    const matchProblemId = randomUUID();
    const participantId = randomUUID();
    const compSubId = randomUUID();
    const practiceDraftId = randomUUID();
    const matchDraftId = randomUUID();
    let onlineClient = null;
    let lanClient = null;

    t.after(async () => {
      await onlineClient?.end().catch(() => {});
      await lanClient?.end().catch(() => {});
      await adminDb
        .query('DELETE FROM "execution_job" WHERE "submissionId" = $1', [compSubId])
        .catch(() => {});
      await adminDb.query('DELETE FROM "submission" WHERE "userId" = $1', [userId]).catch(() => {});
      await adminDb.query('DELETE FROM "code_draft" WHERE "userId" = $1', [userId]).catch(() => {});
      await adminDb.query('DELETE FROM "match" WHERE "id" = $1', [matchId]).catch(() => {});
      await adminDb.query('DELETE FROM "room" WHERE "id" = $1', [roomId]).catch(() => {});
      await adminDb.query('DELETE FROM "user" WHERE "id" = $1', [userId]).catch(() => {});
      const revokeSql = readFileSync(revokeRolesSqlPath, "utf8");
      await adminDb.query(revokeSql).catch(() => {});
      await adminDb.end().catch(() => {});
      await prisma.$disconnect().catch(() => {});
    });

    // Pick an existing published problem with public test cases from seeded outcode_test.
    const problemRow = await prisma.problem.findFirst({
      where: { isPublished: true, activeRevisionId: { not: null } },
      select: {
        id: true,
        slug: true,
        activeRevisionId: true,
        supportedLanguages: true,
        activeRevision: {
          select: {
            testCases: { where: { isHidden: false }, select: { id: true } },
          },
        },
      },
    });
    assert.ok(problemRow && problemRow.activeRevisionId && problemRow.activeRevision);
    const publicTotal = problemRow.activeRevision.testCases.length;
    assert.ok(publicTotal > 0);

    // Seed test user, profile, room, and active competitive match via admin owner.
    const now = new Date();
    await prisma.user.create({
      data: {
        id: userId,
        name: "Phase1 Tester",
        email: `${userId}@example.test`,
        playerProfile: {
          create: {
            username: `p1_${userId.slice(-10)}`,
            displayName: "Phase1 Tester",
            avatar: "robot",
            language: "cpp",
          },
        },
      },
    });

    await prisma.room.create({
      data: {
        id: roomId,
        code: `P2${randomUUID()
          .replace(/[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/gi, "")
          .toUpperCase()
          .slice(0, 4)}`.padEnd(6, "A"),
        name: "Phase 1 Test Room",
        hostUserId: userId,
        mode: "rush",
        status: "in_progress",
        startedAt: now,
        maxPlayers: 4,
        expiresAt: new Date(now.getTime() + 3600_000),
      },
    });

    await prisma.match.create({
      data: {
        id: matchId,
        roomId,
        mode: "rush",
        status: "active",
        rulesSnapshot: {
          scoring: { easy: 100, medium: 200, hard: 300, wrongAttemptPenaltySeconds: 60 },
        },
        startedAt: new Date(now.getTime() - 10_000),
        countdownEndsAt: new Date(now.getTime() - 5_000),
        endsAt: new Date(now.getTime() + 900_000),
        finalizationGraceEndsAt: new Date(now.getTime() + 960_000),
      },
    });

    await prisma.matchParticipant.create({
      data: { id: participantId, matchId, userId, isHost: true, joinedOrder: 0, status: "active" },
    });

    await prisma.matchProblem.create({
      data: {
        id: matchProblemId,
        matchId,
        slotIndex: 0,
        label: "A",
        difficulty: "easy",
        problemId: problemRow.id,
        problemRevisionId: problemRow.activeRevisionId,
      },
    });

    // 1. Verify BrowserPracticeCheck schema, authoritative publicTotal, and CHECK constraints.
    const check1 = await upsertBrowserPracticeCheck(prisma, userId, {
      problemSlug: problemRow.slug,
      language: "cpp",
      publicPassed: publicTotal - 1,
    });
    assert.equal(check1.status, "saved");
    assert.equal(check1.check.publicTotal, publicTotal);
    assert.equal(check1.check.allPublicPassed, false);

    const check2 = await upsertBrowserPracticeCheck(prisma, userId, {
      problemSlug: problemRow.slug,
      language: "cpp",
      publicPassed: publicTotal,
    });
    assert.equal(check2.status, "saved");
    assert.equal(check2.check.allPublicPassed, true);

    const overCount = await upsertBrowserPracticeCheck(prisma, userId, {
      problemSlug: problemRow.slug,
      language: "cpp",
      publicPassed: publicTotal + 1,
    });
    assert.equal(overCount.status, "invalid_counts");

    const listed = await listBrowserPracticeChecksForUser(prisma, userId);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].allPublicPassed, true);

    // Direct SQL CHECK constraints on browser_practice_check:
    await expectPgError(
      () =>
        adminDb.query(
          `INSERT INTO "browser_practice_check"
            ("id","userId","problemId","language","publicPassed","publicTotal","allPublicPassed","updatedAt")
           VALUES ($1,$2,$3,'python',1,2,true,NOW())`,
          [randomUUID(), userId, problemRow.id],
        ),
      ["23514"],
    );
    await expectPgError(
      () =>
        adminDb.query(
          `INSERT INTO "browser_practice_check"
            ("id","userId","problemId","language","publicPassed","publicTotal","allPublicPassed","updatedAt")
           VALUES ($1,$2,$3,'java',1,1,true,NOW())`,
          [randomUUID(), userId, problemRow.id],
        ),
      ["23514"],
    );

    // Verify browser_practice_check has ZERO foreign keys to competitive tables.
    const fkRows = await adminDb.query(`
      SELECT DISTINCT ccu.table_name AS foreign_table
      FROM information_schema.table_constraints tc
      JOIN information_schema.constraint_column_usage ccu
        ON ccu.constraint_name = tc.constraint_name
       AND ccu.table_schema = tc.table_schema
      WHERE tc.table_schema = 'public'
        AND tc.table_name = 'browser_practice_check'
        AND tc.constraint_type = 'FOREIGN KEY'
    `);
    const fkTargets = fkRows.rows.map((r) => r.foreign_table).sort();
    assert.deepEqual(fkTargets, ["player_profile", "problem"]);

    // 2. Verify SQL CHECK constraints on `submission` block browser/simulated competitive writes.
    await expectPgError(
      () =>
        adminDb.query(
          `INSERT INTO "submission"
            ("id","userId","problemId","problemRevisionId","matchId","kind","language","sourceCode","evaluationConfig","status")
           VALUES ($1,$2,$3,$4,NULL,'submit','cpp','int main(){}', $5::jsonb, 'queued')`,
          [
            randomUUID(),
            userId,
            problemRow.id,
            problemRow.activeRevisionId,
            JSON.stringify({ engineMode: "browser", isSimulated: false }),
          ],
        ),
      ["23514"],
    );

    await expectPgError(
      () =>
        adminDb.query(
          `INSERT INTO "submission"
            ("id","userId","problemId","problemRevisionId","matchId","kind","language","sourceCode","evaluationConfig","status")
           VALUES ($1,$2,$3,$4,$5,'submit','cpp','int main(){}', $6::jsonb, 'queued')`,
          [
            randomUUID(),
            userId,
            problemRow.id,
            problemRow.activeRevisionId,
            matchId,
            JSON.stringify({ engineMode: "mock", isSimulated: true }),
          ],
        ),
      ["23514"],
    );

    await expectPgError(
      () =>
        adminDb.query(
          `INSERT INTO "submission"
            ("id","userId","problemId","problemRevisionId","matchId","kind","language","sourceCode","evaluationConfig","status")
           VALUES ($1,$2,$3,$4,$5,'submit','cpp','int main(){}', $6::jsonb, 'queued')`,
          [
            randomUUID(),
            userId,
            problemRow.id,
            problemRow.activeRevisionId,
            matchId,
            JSON.stringify({ engineMode: "piston", isSimulated: true }),
          ],
        ),
      ["23514"],
    );

    // 3. Provision least-privilege roles and connect as BOTH real PostgreSQL roles.
    const rolesSql = readFileSync(rolesSqlPath, "utf8");
    await adminDb.query(rolesSql);
    await adminDb.query(`ALTER ROLE outcode_online_practice WITH PASSWORD '${onlinePw}'`);
    await adminDb.query(`ALTER ROLE outcode_lan_host WITH PASSWORD '${lanPw}'`);

    onlineClient = new pg.Client({
      connectionString: roleConnectionString(databaseUrl, "outcode_online_practice", onlinePw),
    });
    lanClient = new pg.Client({
      connectionString: roleConnectionString(databaseUrl, "outcode_lan_host", lanPw),
    });
    await onlineClient.connect();
    await lanClient.connect();

    // 3A. Authoritative LAN role CAN insert legitimate competitive submission, job, and match draft.
    await lanClient.query(
      `INSERT INTO "submission"
        ("id","userId","problemId","problemRevisionId","matchId","kind","language","sourceCode","evaluationConfig","status")
       VALUES ($1,$2,$3,$4,$5,'submit','cpp','int main(){}', $6::jsonb, 'queued')`,
      [
        compSubId,
        userId,
        problemRow.id,
        problemRow.activeRevisionId,
        matchId,
        JSON.stringify({ engineMode: "piston", isSimulated: false }),
      ],
    );
    await lanClient.query(
      `INSERT INTO "execution_job" ("id","submissionId","status","updatedAt") VALUES ($1,$2,'queued',NOW())`,
      [randomUUID(), compSubId],
    );
    await lanClient.query(
      `INSERT INTO "code_draft" ("id","userId","problemId","scopeKey","matchId","language","sourceCode","updatedAt")
       VALUES ($1,$2,$3,$4,$5,'cpp','// match draft',NOW())`,
      [matchDraftId, userId, problemRow.id, `match:${matchId}`, matchId],
    );
    // LAN role CAN read browser_practice_check, CANNOT mutate it, CANNOT mutate catalog, CANNOT run DDL.
    const lanReadsBrowser = await lanClient.query(
      `SELECT count(*)::int AS cnt FROM "browser_practice_check" WHERE "userId" = $1`,
      [userId],
    );
    assert.equal(lanReadsBrowser.rows[0].cnt, 1);
    await expectPgError(
      () => lanClient.query(`DELETE FROM "browser_practice_check" WHERE "userId" = $1`, [userId]),
      ["42501"],
    );
    await expectPgError(
      () =>
        lanClient.query(`UPDATE "problem" SET "title" = 'hacked' WHERE "id" = $1`, [problemRow.id]),
      ["42501"],
    );
    await expectPgError(
      () => lanClient.query(`DROP TRIGGER match_final_standings_immutable_trigger ON "match"`),
      ["42501"],
    );

    // 3B. Online Practice role CAN write practice drafts & browser checks and READ competitive history.
    await onlineClient.query(
      `INSERT INTO "code_draft" ("id","userId","problemId","scopeKey","matchId","language","sourceCode","updatedAt")
       VALUES ($1,$2,$3,'practice',NULL,'cpp','// home practice',NOW())`,
      [practiceDraftId, userId, problemRow.id],
    );
    await onlineClient.query(
      `UPDATE "browser_practice_check" SET "checkedAt" = NOW(), "updatedAt" = NOW() WHERE "userId" = $1`,
      [userId],
    );
    const onlineSeesSub = await onlineClient.query(
      `SELECT "id" FROM "submission" WHERE "id" = $1`,
      [compSubId],
    );
    assert.equal(onlineSeesSub.rows.length, 1);

    // 3C. Online Practice role is STRICTLY DENIED on all competitive mutations, queue reads, match drafts, and DDL!
    await expectPgError(
      () =>
        onlineClient.query(
          `INSERT INTO "submission"
            ("id","userId","problemId","problemRevisionId","matchId","kind","language","sourceCode","evaluationConfig","status")
           VALUES ($1,$2,$3,$4,$5,'submit','cpp','int main(){}', $6::jsonb, 'queued')`,
          [
            randomUUID(),
            userId,
            problemRow.id,
            problemRow.activeRevisionId,
            matchId,
            JSON.stringify({ engineMode: "piston", isSimulated: false }),
          ],
        ),
      ["42501"],
    );
    await expectPgError(
      () =>
        onlineClient.query(
          `UPDATE "submission" SET "verdict" = 'accepted', "status" = 'completed' WHERE "id" = $1`,
          [compSubId],
        ),
      ["42501"],
    );
    await expectPgError(
      () =>
        onlineClient.query(
          `UPDATE "match" SET "status" = 'completed', "finalStandings" = '{}'::jsonb WHERE "id" = $1`,
          [matchId],
        ),
      ["42501"],
    );
    await expectPgError(
      () =>
        onlineClient.query(
          `UPDATE "match_participant" SET "status" = 'forfeited' WHERE "id" = $1`,
          [participantId],
        ),
      ["42501"],
    );
    await expectPgError(
      () => onlineClient.query(`DELETE FROM "room" WHERE "id" = $1`, [roomId]),
      ["42501"],
    );
    await expectPgError(
      () => onlineClient.query(`SELECT * FROM "execution_job" LIMIT 1`),
      ["42501"],
    );
    await expectPgError(
      () => onlineClient.query(`SELECT * FROM "integrity_event" LIMIT 1`),
      ["42501"],
    );
    await expectPgError(
      () => onlineClient.query(`UPDATE "problem_test_case" SET "isHidden" = false`),
      ["42501"],
    );
    // RLS on code_draft hides competitive match drafts and blocks inserting/updating them.
    const onlineMatchDrafts = await onlineClient.query(
      `SELECT "id" FROM "code_draft" WHERE "id" = $1`,
      [matchDraftId],
    );
    assert.equal(onlineMatchDrafts.rows.length, 0);
    await expectPgError(
      () =>
        onlineClient.query(
          `INSERT INTO "code_draft" ("id","userId","problemId","scopeKey","matchId","language","sourceCode","updatedAt")
           VALUES ($1,$2,$3,$4,$5,'python','// tampered',NOW())`,
          [randomUUID(), userId, problemRow.id, `match:${matchId}`, matchId],
        ),
      ["42501"],
    );
    // DDL blocked.
    await expectPgError(() => onlineClient.query(`CREATE TABLE "evil_table" (id INT)`), ["42501"]);
  },
);
