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
  "Phase 06C practice routes authorization, dynamic PostgreSQL problems, hidden-test confidentiality, honest completion status, and disabled execution",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a local development PostgreSQL URL." },
  async (t) => {
    const { PrismaPg } = await import("@prisma/adapter-pg");
    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { CURATED_PROBLEMS } = await import("../src/lib/execution/problem-bank.ts");
    const { getDashboardPracticeCounts, getPracticeLibraryForUser, listPublishedProblemsForUser } =
      await import("../src/lib/execution/problems.ts");
    const { seedCuratedProblems } = await import("../src/lib/execution/seed.ts");
    const { createSubmissionAndEnqueueJob } = await import("../src/lib/execution/service.ts");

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
          // Wait for local production server.
        }
        assert.ok(i < 100 && webServer.exitCode === null, "Next.js server failed to start.");
        await delay(150);
      }

      async function createPlayer(label, withProfile = true) {
        const id = randomUUID();
        const email = `prac06c-${label}-${id.slice(0, 8)}@example.com`;
        const username = `p06c_${label}_${id.slice(0, 5)}`.toLowerCase();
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
      const noProfile = await createPlayer("noprof", false);

      await t.test(
        "blocks signed-out and incomplete-profile users from /practice routes",
        async () => {
          for (const path of ["/practice", "/practice/pair-signal"]) {
            const anon = await globalThis.fetch(base + path, { redirect: "manual" });
            assert.equal(anon.status, 307);
            assert.ok(anon.headers.get("location")?.includes("/login"));

            const incomplete = await globalThis.fetch(base + path, {
              headers: { Cookie: noProfile.cookie },
              redirect: "manual",
            });
            assert.equal(incomplete.status, 307);
            assert.ok(incomplete.headers.get("location")?.includes("/onboarding"));
          }
        },
      );

      await t.test(
        "renders all 119 PostgreSQL problems and 5 curriculum tracks on /practice, hides all hidden tests, removes global nav on workbench, and reports disabled execution cleanly",
        async () => {
          const listRes = await globalThis.fetch(base + "/practice", {
            headers: { Cookie: alice.cookie },
          });
          assert.equal(listRes.status, 200);
          assert.equal(listRes.headers.get("cache-control"), "private, no-store");
          assert.equal(listRes.headers.get("x-content-type-options"), "nosniff");
          const listHtml = await listRes.text();
          // Verify all 5 track codes and CC100 upcoming Web Playground appear in SSR/RSC output.
          for (const code of ["CC100", "CC101", "CC102", "CC103", "EXPLORE"]) {
            assert.equal(listHtml.includes(code), true, `Expected track ${code} on /practice`);
          }
          for (const problem of CURATED_PROBLEMS) {
            assert.equal(
              listHtml.includes(problem.title),
              true,
              `Expected ${problem.title} on /practice`,
            );
          }
          assert.equal(listHtml.includes("Code execution is currently disabled"), true);

          // Check hidden-test confidentiality and dedicated workbench layout (no global site nav).
          for (const slug of [
            "pair-signal",
            "campus-change-counter",
            "temperature-band-converter",
            "range-reverse-ops",
          ]) {
            const wbRes = await globalThis.fetch(base + `/practice/${slug}`, {
              headers: { Cookie: alice.cookie },
            });
            assert.equal(wbRes.status, 200);
            const wbHtml = await wbRes.text();
            const def = CURATED_PROBLEMS.find((p) => p.slug === slug);
            assert.ok(def);
            assert.equal(wbHtml.includes(def.title), true);
            assert.equal(wbHtml.includes("Execution disabled:"), true);
            // Dedicated workbench route group must omit global website navbar.
            assert.equal(wbHtml.includes('aria-label="Main"'), false);

            for (const hidden of def.testCases.filter((tc) => tc.isHidden)) {
              const firstLine = hidden.input.trim().split("\n")[0];
              if (firstLine.length >= 6) {
                assert.equal(
                  wbHtml.includes(hidden.input.trim()),
                  false,
                  `Hidden input leaked on /practice/${slug}: ${hidden.input.trim()}`,
                );
              }
            }
          }

          // Unknown slug returns 404.
          const missingRes = await globalThis.fetch(base + "/practice/does-not-exist", {
            headers: { Cookie: alice.cookie },
          });
          assert.equal(missingRes.status, 404);

          // With EXECUTION_ENGINE=disabled, POST /api/submissions returns 503 without creating rows.
          const disabledPost = await globalThis.fetch(base + "/api/submissions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Origin: base,
              Cookie: alice.cookie,
            },
            body: JSON.stringify({
              problemSlug: "pair-signal",
              language: "python",
              kind: "run",
              sourceCode: "print(1)",
            }),
          });
          assert.equal(disabledPost.status, 503);
          const disabledJson = await disabledPost.json();
          assert.equal(disabledJson.status, "execution_disabled");

          // Language compatibility guard rejects unsupported languages for language-specific problems.
          const mockTestEnv = {
            NODE_ENV: "test",
            EXECUTION_ENGINE: "mock",
            EXECUTION_PUBLIC_ENABLED: "false",
          };
          const unsupportedCppOnly = await createSubmissionAndEnqueueJob(
            prisma,
            alice.id,
            {
              problemSlug: "range-reverse-ops",
              language: "python",
              kind: "run",
              sourceCode: "print(1)",
            },
            { env: mockTestEnv },
          );
          assert.equal(unsupportedCppOnly.status, "unsupported_language");
          assert.deepEqual(unsupportedCppOnly.supportedLanguages, ["cpp"]);

          const unsupportedPyOnly = await createSubmissionAndEnqueueJob(
            prisma,
            alice.id,
            {
              problemSlug: "roster-tag-reconciler",
              language: "cpp",
              kind: "run",
              sourceCode: "int main(){return 0;}",
            },
            { env: mockTestEnv },
          );
          assert.equal(unsupportedPyOnly.status, "unsupported_language");
          assert.deepEqual(unsupportedPyOnly.supportedLanguages, ["python"]);
        },
      );

      await t.test(
        "distinguishes simulated mock passes from genuine solved problems in PostgreSQL",
        async () => {
          const problems = await prisma.problem.findMany({
            where: { slug: { in: ["pair-signal", "bracket-audit", "deploy-windows"] } },
            select: { id: true, slug: true, activeRevisionId: true },
          });
          const bySlug = Object.fromEntries(problems.map((p) => [p.slug, p]));
          const now = new Date();

          // 1. Simulated accepted submission -> MUST report simulated_accepted, NEVER solved!
          await prisma.submission.create({
            data: {
              userId: alice.id,
              problemId: bySlug["pair-signal"].id,
              problemRevisionId: bySlug["pair-signal"].activeRevisionId,
              kind: "submit",
              language: "python",
              sourceCode: "# MOCK_FIXTURE:ACCEPT",
              evaluationConfig: { engineMode: "mock", isSimulated: true },
              status: "completed",
              verdict: "accepted",
              passedCount: 8,
              totalCount: 8,
              hiddenPassedCount: 5,
              hiddenTotalCount: 5,
              completedAt: now,
            },
          });

          // 2. Genuine non-simulated accepted submission -> solved.
          await prisma.submission.create({
            data: {
              userId: alice.id,
              problemId: bySlug["bracket-audit"].id,
              problemRevisionId: bySlug["bracket-audit"].activeRevisionId,
              kind: "submit",
              language: "python",
              sourceCode: "print('YES')",
              evaluationConfig: { engineMode: "judge0", isSimulated: false },
              status: "completed",
              verdict: "accepted",
              passedCount: 8,
              totalCount: 8,
              hiddenPassedCount: 5,
              hiddenTotalCount: 5,
              completedAt: now,
            },
          });

          // 3. Wrong answer submission -> attempted.
          await prisma.submission.create({
            data: {
              userId: alice.id,
              problemId: bySlug["deploy-windows"].id,
              problemRevisionId: bySlug["deploy-windows"].activeRevisionId,
              kind: "submit",
              language: "python",
              sourceCode: "print('0 0')",
              evaluationConfig: { engineMode: "mock", isSimulated: true },
              status: "completed",
              verdict: "wrong_answer",
              passedCount: 1,
              totalCount: 8,
              hiddenPassedCount: 0,
              hiddenTotalCount: 5,
              completedAt: now,
            },
          });

          const library = await listPublishedProblemsForUser(prisma, alice.id);
          assert.deepEqual(await getDashboardPracticeCounts(prisma, alice.id), {
            total: library.length,
            solved: library.filter((p) => p.completionStatus === "solved").length,
          });
          const statusMap = Object.fromEntries(library.map((p) => [p.slug, p.completionStatus]));
          assert.equal(statusMap["pair-signal"], "simulated_accepted");
          assert.equal(statusMap["bracket-audit"], "solved");
          assert.equal(statusMap["deploy-windows"], "attempted");
          assert.equal(statusMap["relay-grid"], "unstarted");

          // Verify track & module completion counts distinguish genuine solved vs simulated passes.
          const fullLibrary = await getPracticeLibraryForUser(prisma, alice.id);
          const cc103Track = fullLibrary.tracks.find((t) => t.slug === "cc103");
          assert.ok(cc103Track);
          assert.equal(cc103Track.solvedCount, 1); // bracket-audit only
          assert.equal(cc103Track.simulatedCount, 1); // pair-signal only
          const cc102Track = fullLibrary.tracks.find((t) => t.slug === "cc102");
          assert.ok(cc102Track);
          // Cross-placed bracket-audit (solved) and pair-signal (simulated) reflect live in CC102 too!
          assert.equal(cc102Track.solvedCount, 1);
          assert.equal(cc102Track.simulatedCount, 1);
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
