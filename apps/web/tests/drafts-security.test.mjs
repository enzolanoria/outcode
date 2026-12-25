import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { createServer } from "node:net";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { hashPassword } from "better-auth/crypto";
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

const databaseUrl = process.env.OUTCODE_TEST_DATABASE_URL;
const appRoot = fileURLToPath(new URL("../", import.meta.url));

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test(
  "Phase 06D durable drafts API security, optimistic concurrency, match-scope authorization, and immutable submission snapshots",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a local test PostgreSQL URL." },
  async (t) => {
    const { PrismaPg } = await import("@prisma/adapter-pg");
    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { seedCuratedProblems } = await import("../src/lib/execution/seed.ts");
    const { createRoom, joinRoom, leaveRoom, startRoom, toggleReady } =
      await import("../src/lib/rooms/service.ts");

    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(databaseUrl).hostname));
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
    await seedCuratedProblems(prisma);

    const db = new pg.Client({ connectionString: databaseUrl });
    await db.connect();

    const port = await freePort();
    const base = "http://127.0.0.1:" + port;
    const players = [];
    let webServer;

    try {
      webServer = spawn(
        process.execPath,
        ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
        {
          cwd: appRoot,
          env: {
            ...process.env,
            DATABASE_URL: databaseUrl,
            BETTER_AUTH_URL: base,
            BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
            EXECUTION_ENGINE: "disabled",
            EXECUTION_PUBLIC_ENABLED: "false",
            NEXT_TELEMETRY_DISABLED: "1",
          },
          windowsHide: true,
          stdio: "ignore",
        },
      );

      for (let i = 0; ; i++) {
        try {
          if ((await globalThis.fetch(base + "/login")).ok) break;
        } catch {
          // Wait for local server startup.
        }
        assert.ok(i < 100 && webServer.exitCode === null, "Next.js server failed to start.");
        await delay(150);
      }

      async function createPlayer(label, withProfile = true) {
        const id = randomUUID();
        const email = `draft06d-${label}-${id.slice(0, 8)}@example.com`;
        const username = `d06d_${label}_${id.slice(0, 5)}`.toLowerCase();
        const password = `Outcode-Test-Pass-${id.slice(0, 8)}!`;
        const passwordHash = await hashPassword(password);
        const now = new Date();
        players.push(id);

        await db.query(
          'INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$2,$3,false,$4,$4)',
          [id, label, email, now],
        );
        await db.query(
          'INSERT INTO "account" ("id","accountId","providerId","userId","password","createdAt","updatedAt") VALUES ($1,$2,\'credential\',$2,$3,$4,$4)',
          [randomUUID(), id, passwordHash, now],
        );
        if (withProfile) {
          await db.query(
            'INSERT INTO "player_profile" ("userId","username","displayName","avatar","language","createdAt","updatedAt") VALUES ($1,$2,$3,\'initials\',\'python\',$4,$4)',
            [id, username, label, now],
          );
        }

        const loginRes = await globalThis.fetch(base + "/api/auth/sign-in/email", {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: base },
          body: JSON.stringify({ email, password }),
        });
        assert.equal(loginRes.status, 200);
        const cookie = (loginRes.headers.getSetCookie?.() ?? [])
          .map((c) => c.split(";")[0])
          .join("; ");
        return { id, cookie };
      }

      const alice = await createPlayer("alice", true);
      const bob = await createPlayer("bob", true);
      const noProfile = await createPlayer("noprof", false);

      async function putDraft(player, body, origin = base) {
        const res = await globalThis.fetch(base + "/api/drafts", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...(origin ? { Origin: origin } : {}),
            ...(player ? { Cookie: player.cookie } : {}),
          },
          body: JSON.stringify(body),
        });
        return { status: res.status, headers: res.headers, json: await res.json() };
      }

      async function getDrafts(player, qs) {
        const res = await globalThis.fetch(base + "/api/drafts?" + qs, {
          headers: player ? { Cookie: player.cookie } : {},
        });
        return { status: res.status, headers: res.headers, json: await res.json() };
      }

      async function deleteDraft(player, body, origin = base) {
        const res = await globalThis.fetch(base + "/api/drafts", {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            ...(origin ? { Origin: origin } : {}),
            ...(player ? { Cookie: player.cookie } : {}),
          },
          body: JSON.stringify(body),
        });
        return { status: res.status, headers: res.headers, json: await res.json() };
      }

      await t.test(
        "enforces origin, auth, profile, size cap, and language compatibility on /api/drafts",
        async () => {
          // Unauthenticated rejected.
          assert.equal((await getDrafts(null, "problemSlug=pair-signal")).status, 401);
          assert.equal(
            (
              await putDraft(null, {
                problemSlug: "pair-signal",
                language: "python",
                sourceCode: "print(1)",
              })
            ).status,
            401,
          );

          // Missing / cross-origin rejected on PUT and DELETE.
          assert.equal(
            (
              await putDraft(
                alice,
                { problemSlug: "pair-signal", language: "python", sourceCode: "print(1)" },
                null,
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await putDraft(
                alice,
                { problemSlug: "pair-signal", language: "python", sourceCode: "print(1)" },
                "https://evil.example",
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await deleteDraft(
                alice,
                { problemSlug: "pair-signal", language: "python" },
                "https://evil.example",
              )
            ).status,
            403,
          );

          // Incomplete profile rejected.
          assert.equal((await getDrafts(noProfile, "problemSlug=pair-signal")).status, 403);
          assert.equal(
            (
              await putDraft(noProfile, {
                problemSlug: "pair-signal",
                language: "python",
                sourceCode: "print(1)",
              })
            ).status,
            403,
          );

          // Oversized source (> 64 KiB) rejected cleanly.
          const tooBig = await putDraft(alice, {
            problemSlug: "pair-signal",
            language: "python",
            sourceCode: "x".repeat(65_537),
          });
          assert.equal(tooBig.status, 400);

          // Unsupported language rejected (Python on C++-only range-reverse-ops).
          const badLang = await putDraft(alice, {
            problemSlug: "range-reverse-ops",
            language: "python",
            sourceCode: "print(1)",
          });
          assert.equal(badLang.status, 400);

          // Unknown problem returns 404.
          assert.equal((await getDrafts(alice, "problemSlug=no-such-problem")).status, 404);
        },
      );

      await t.test(
        "enforces optimistic revision concurrency, independent language/problem drafts, cross-user isolation, and refresh recovery",
        async () => {
          // 1. Create initial Python draft -> rev 1.
          const save1 = await putDraft(alice, {
            problemSlug: "pair-signal",
            language: "python",
            sourceCode: "# alice python v1\nprint('0 1')",
            expectedRevision: null,
          });
          assert.equal(save1.status, 200);
          assert.equal(save1.headers.get("cache-control"), "private, no-store");
          assert.equal(save1.headers.get("x-content-type-options"), "nosniff");
          assert.equal(save1.json.draft.revision, 1);

          // 2. Identical content is idempotent without bumping revision.
          const saveIdem = await putDraft(alice, {
            problemSlug: "pair-signal",
            language: "python",
            sourceCode: "# alice python v1\nprint('0 1')",
            expectedRevision: 1,
          });
          assert.equal(saveIdem.status, 200);
          assert.equal(saveIdem.json.draft.revision, 1);

          // 3. Matching expectedRevision advances cleanly to rev 2.
          const save2 = await putDraft(alice, {
            problemSlug: "pair-signal",
            language: "python",
            sourceCode: "# alice python v2\nprint('1 2')",
            expectedRevision: 1,
          });
          assert.equal(save2.status, 200);
          assert.equal(save2.json.draft.revision, 2);

          // 4. Stale expectedRevision (1) is rejected with 409 and returns authoritative rev 2.
          const stale = await putDraft(alice, {
            problemSlug: "pair-signal",
            language: "python",
            sourceCode: "# stale tab overwrite attempt",
            expectedRevision: 1,
          });
          assert.equal(stale.status, 409);
          assert.equal(stale.json.status, "conflict");
          assert.equal(stale.json.serverDraft.revision, 2);
          assert.equal(stale.json.serverDraft.sourceCode, "# alice python v2\nprint('1 2')");

          // 5. Concurrent conflicting saves at rev 2 -> exactly one 200 (rev 3) and one 409 conflict!
          const [raceA, raceB] = await Promise.all([
            putDraft(alice, {
              problemSlug: "pair-signal",
              language: "python",
              sourceCode: "# concurrent branch A",
              expectedRevision: 2,
            }),
            putDraft(alice, {
              problemSlug: "pair-signal",
              language: "python",
              sourceCode: "# concurrent branch B",
              expectedRevision: 2,
            }),
          ]);
          assert.deepEqual(
            [raceA.status, raceB.status].sort((a, b) => a - b),
            [200, 409],
          );

          // 6. Explicit forceOverwrite resolves conflict to rev 4.
          const forced = await putDraft(alice, {
            problemSlug: "pair-signal",
            language: "python",
            sourceCode: "# alice resolved final v4",
            expectedRevision: 1,
            forceOverwrite: true,
          });
          assert.equal(forced.status, 200);
          assert.equal(forced.json.draft.revision, 4);

          // 7. Independent C++ draft on same problem does not disturb Python draft.
          const cppSave = await putDraft(alice, {
            problemSlug: "pair-signal",
            language: "cpp",
            sourceCode: "// alice cpp v1\nint main(){return 0;}",
            expectedRevision: null,
          });
          assert.equal(cppSave.status, 200);
          assert.equal(cppSave.json.draft.revision, 1);

          // 8. Cross-user privacy: Bob sees 0 drafts on pair-signal and cannot delete Alice's draft!
          const bobGet = await getDrafts(bob, "problemSlug=pair-signal");
          assert.equal(bobGet.status, 200);
          assert.equal(bobGet.json.drafts.length, 0);

          const bobDel = await deleteDraft(bob, {
            problemSlug: "pair-signal",
            language: "python",
            force: true,
          });
          assert.equal(bobDel.status, 200); // Idempotent no-op for Bob's own scope; Alice's row untouched!

          const aliceGet = await getDrafts(alice, "problemSlug=pair-signal");
          assert.equal(aliceGet.status, 200);
          assert.equal(aliceGet.json.drafts.length, 2);

          // 9. SSR refresh recovery: /practice/pair-signal hydrates Alice's persisted draft from PostgreSQL.
          const ssrRes = await globalThis.fetch(base + "/practice/pair-signal", {
            headers: { Cookie: alice.cookie },
          });
          assert.equal(ssrRes.status, 200);
          const ssrHtml = await ssrRes.text();
          assert.equal(ssrHtml.includes("# alice resolved final v4"), true);

          // 10. Omitted/stale DELETE rejected with 409; matching expectedRevision deletes cleanly.
          const omittedRevDel = await deleteDraft(alice, {
            problemSlug: "pair-signal",
            language: "python",
          });
          assert.equal(omittedRevDel.status, 409);
          assert.equal(omittedRevDel.json.serverDraft.revision, 4);

          const staleDel = await deleteDraft(alice, {
            problemSlug: "pair-signal",
            language: "python",
            expectedRevision: 2,
          });
          assert.equal(staleDel.status, 409);
          assert.equal(staleDel.json.serverDraft.revision, 4);

          const validDel = await deleteDraft(alice, {
            problemSlug: "pair-signal",
            language: "python",
            expectedRevision: 4,
          });
          assert.equal(validDel.status, 200);

          const afterDel = await getDrafts(alice, "problemSlug=pair-signal");
          assert.equal(afterDel.json.drafts.length, 1);
          assert.equal(afterDel.json.drafts[0].language, "cpp");
        },
      );

      await t.test(
        "enforces match-scoped draft authorization and revokes access immediately after kick/closure",
        async () => {
          // Non-existent matchId -> 403 forbidden_scope.
          assert.equal(
            (await getDrafts(alice, `problemSlug=pair-signal&matchId=${randomUUID()}`)).status,
            403,
          );

          // Create a waiting room with Alice (host) and Bob (member).
          const created = await createRoom(prisma, alice.id, {
            name: "Draft Scope Room",
            mode: "rush",
            maxPlayers: 4,
          });
          assert.equal(created.status, "created");
          const roomCode = created.snapshot.code;
          const roomRow = await prisma.room.findUniqueOrThrow({
            where: { code: roomCode },
            select: { id: true },
          });
          const roomId = roomRow.id;

          const joined = await joinRoom(prisma, bob.id, { code: roomCode });
          assert.equal(joined.status, "joined");

          // While room is still "waiting" (not staged/in_progress), match drafts are rejected with 403.
          assert.equal(
            (
              await putDraft(alice, {
                problemSlug: "pair-signal",
                language: "python",
                matchId: roomId,
                sourceCode: "print('too early')",
              })
            ).status,
            403,
          );

          // Mark Bob ready and stage the room (`in_progress`).
          const readyRes = await toggleReady(prisma, bob.id, { code: roomCode, isReady: true });
          assert.equal(readyRes.status, "updated");
          const startRes = await startRoom(prisma, alice.id, { code: roomCode });
          assert.equal(startRes.status, "started");

          // Active members Alice and Bob can save isolated match-scoped drafts without touching practice drafts.
          const bobMatchSave = await putDraft(bob, {
            problemSlug: "pair-signal",
            language: "python",
            matchId: roomId,
            sourceCode: "# bob match-scoped draft",
            expectedRevision: null,
          });
          assert.equal(bobMatchSave.status, 200);
          assert.equal(bobMatchSave.json.draft.scopeKey, `match:${roomId}`);

          // Bob's practice drafts remain completely separate (0 rows).
          const bobPractice = await getDrafts(bob, "problemSlug=pair-signal");
          assert.equal(bobPractice.json.drafts.length, 0);

          // Alice cannot see Bob's match draft.
          const aliceMatch = await getDrafts(alice, `problemSlug=pair-signal&matchId=${roomId}`);
          assert.equal(aliceMatch.status, 200);
          assert.equal(aliceMatch.json.drafts.length, 0);

          // Bob leaves the staged room -> Bob's match-scoped draft access is immediately revoked (403)!
          const left = await leaveRoom(prisma, bob.id, { code: roomCode });
          assert.equal(left.status, "left");
          assert.equal(
            (await getDrafts(bob, `problemSlug=pair-signal&matchId=${roomId}`)).status,
            403,
          );
          assert.equal(
            (
              await putDraft(bob, {
                problemSlug: "pair-signal",
                language: "python",
                matchId: roomId,
                sourceCode: "# post-leave write attempt",
              })
            ).status,
            403,
          );

          // Expire the room -> Alice's match-scoped draft access is also immediately revoked (403)!
          await prisma.room.update({
            where: { id: roomId },
            data: { expiresAt: new Date(Date.now() - 60_000) },
          });
          assert.equal(
            (await getDrafts(alice, `problemSlug=pair-signal&matchId=${roomId}`)).status,
            403,
          );
        },
      );

      await t.test(
        "preserves immutable submission source snapshots separately from mutable code drafts",
        async () => {
          const problem = await prisma.problem.findUniqueOrThrow({
            where: { slug: "pair-signal" },
            select: { id: true, activeRevisionId: true },
          });
          const immutableCode = "# IMMUTABLE_SUBMISSION_SNAPSHOT_V1\nprint('0 1')";
          const sub = await prisma.submission.create({
            data: {
              userId: alice.id,
              problemId: problem.id,
              problemRevisionId: problem.activeRevisionId,
              kind: "submit",
              language: "python",
              sourceCode: immutableCode,
              evaluationConfig: { engineMode: "mock", isSimulated: true },
              status: "completed",
              verdict: "accepted",
              passedCount: 8,
              totalCount: 8,
              hiddenPassedCount: 5,
              hiddenTotalCount: 5,
              runtimeMs: 14,
              memoryKb: 1200,
              completedAt: new Date(),
            },
          });

          // Alice edits and resets her practice draft afterward.
          await putDraft(alice, {
            problemSlug: "pair-signal",
            language: "python",
            sourceCode: "# MUTABLE_DRAFT_EDITED_LATER",
            forceOverwrite: true,
          });
          await deleteDraft(alice, {
            problemSlug: "pair-signal",
            language: "python",
            force: true,
          });

          // Submission snapshot remains 100% immutable and suppresses hidden-derived metrics even when accepted.
          const aliceSubRes = await globalThis.fetch(base + `/api/submissions/${sub.id}`, {
            headers: { Cookie: alice.cookie },
          });
          assert.equal(aliceSubRes.status, 200);
          const aliceSubJson = await aliceSubRes.json();
          assert.equal(aliceSubJson.submission.sourceCode, immutableCode);
          assert.equal(aliceSubJson.submission.runtimeMs, null);
          assert.equal(aliceSubJson.submission.memoryKb, null);

          // Submission list endpoint also suppresses hidden-derived metrics on accepted hidden-bearing submissions.
          const aliceListRes = await globalThis.fetch(
            base + "/api/submissions?problemSlug=pair-signal",
            { headers: { Cookie: alice.cookie } },
          );
          assert.equal(aliceListRes.status, 200);
          const aliceListJson = await aliceListRes.json();
          const listedSub = aliceListJson.submissions.find((item) => item.id === sub.id);
          assert.ok(listedSub);
          assert.equal(listedSub.runtimeMs, null);
          assert.equal(listedSub.memoryKb, null);

          // Bob cannot read Alice's submission snapshot (404).
          const bobSubRes = await globalThis.fetch(base + `/api/submissions/${sub.id}`, {
            headers: { Cookie: bob.cookie },
          });
          assert.equal(bobSubRes.status, 404);
        },
      );
    } finally {
      if (webServer) webServer.kill();
      if (players.length > 0) {
        await db
          .query('DELETE FROM "user" WHERE "id" = ANY($1::text[])', [players])
          .catch(() => {});
      }
      await db.end().catch(() => {});
      await prisma.$disconnect().catch(() => {});
    }
  },
);
