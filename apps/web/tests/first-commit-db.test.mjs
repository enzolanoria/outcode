import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import process from "node:process";
import { URL } from "node:url";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export{}", shortCircuit: true };
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const databaseUrl = process.env.OUTCODE_TEST_DATABASE_URL;
test(
  "PostgreSQL migration, attempt ownership, concurrency, rollback and persistence",
  {
    skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a development PostgreSQL database.",
  },
  async () => {
    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { beginAssessment, getFirstCommitResult, submitAssessment } =
      await import("../src/lib/first-commit/attempts.ts");
    const { bank } = await import("../src/lib/first-commit/bank.ts");
    const schema = "first_commit_test_" + randomUUID().replaceAll("-", "");
    const connection = new pg.Client({ connectionString: databaseUrl });
    await connection.connect();
    let prisma;
    let created = false;
    try {
      await connection.query('CREATE SCHEMA "' + schema + '"');
      created = true;
      await connection.query('SET search_path TO "' + schema + '"');
      for (const migration of ["20261222000000_init", "20261223000000_avatar_and_skill"]) {
        const sql = await readFile(
          new URL("../prisma/migrations/" + migration + "/migration.sql", import.meta.url),
          "utf8",
        );
        await connection.query(sql);
      }
      await connection.query(`INSERT INTO "user" ("id", "name", "email", "updatedAt")
      VALUES ('alice', 'Alice', 'alice@example.invalid', CURRENT_TIMESTAMP),
             ('bob', 'Bob', 'bob@example.invalid', CURRENT_TIMESTAMP)`);
      await connection.query(`INSERT INTO "player_profile" ("userId", "username", "displayName", "avatar", "language", "updatedAt")
      VALUES ('alice', 'alice', 'Alice', 'robot', 'javascript', CURRENT_TIMESTAMP),
             ('bob', 'bob', 'Bob', 'fox', 'python', CURRENT_TIMESTAMP)`);
      await connection.query(
        await readFile(
          new URL(
            "../prisma/migrations/20261224000000_first_commit/migration.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );

      prisma = new PrismaClient({
        adapter: new PrismaPg({ connectionString: databaseUrl }, { schema }),
      });
      assert.equal(
        (await prisma.playerProfile.findUniqueOrThrow({ where: { userId: "alice" } })).displayName,
        "Alice",
      );
      assert.equal(
        (await prisma.user.findUniqueOrThrow({ where: { id: "alice" } })).email,
        "alice@example.invalid",
      );
      assert.equal(await getFirstCommitResult(prisma, "alice"), null);

      const [first, second] = await Promise.all([
        beginAssessment(prisma, "alice", "javascript"),
        beginAssessment(prisma, "alice", "python"),
      ]);
      assert.equal(first.status, "ready");
      assert.deepEqual(first, second);
      assert.equal(await prisma.firstCommitAttempt.count(), 1);
      const bob = await beginAssessment(prisma, "bob", "python");
      assert.notEqual(first.attemptId, bob.attemptId);
      const answers = first.questions.map((question) => ({
        questionId: question.id,
        choiceId: String(bank.find((item) => item.id === question.id).correct),
      }));
      const input = { attemptId: first.attemptId, answers };
      assert.deepEqual(await submitAssessment(prisma, "bob", input), { status: "invalid" });
      assert.deepEqual(await submitAssessment(prisma, "unknown", input), { status: "invalid" });
      assert.deepEqual(
        await submitAssessment(prisma, "alice", { ...input, answers: answers.slice(1) }),
        { status: "invalid" },
      );
      assert.equal(
        (await prisma.playerProfile.findUniqueOrThrow({ where: { userId: "alice" } }))
          .skillClassification,
        "unranked",
      );
      assert.equal(await getFirstCommitResult(prisma, "alice"), null);

      // Force a failure in the profile update and verify the claim rolls back.
      await connection.query(`CREATE FUNCTION reject_skill_update() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'test rollback'; END; $$;
      CREATE TRIGGER reject_skill_update BEFORE UPDATE ON "player_profile"
      FOR EACH ROW EXECUTE FUNCTION reject_skill_update();`);
      await assert.rejects(submitAssessment(prisma, "alice", input));
      const rolledBack = await prisma.firstCommitAttempt.findUniqueOrThrow({
        where: { userId: "alice" },
      });
      assert.equal(rolledBack.completedAt, null);
      assert.equal(rolledBack.answers, null);
      await connection.query('DROP TRIGGER reject_skill_update ON "player_profile"');

      const competing = {
        attemptId: first.attemptId,
        answers: answers.map(({ questionId, choiceId }) => ({
          questionId,
          choiceId: String((Number(choiceId) + 1) % 4),
        })),
      };
      const results = await Promise.all([
        submitAssessment(prisma, "alice", input),
        submitAssessment(prisma, "alice", competing),
      ]);
      assert.equal(results[0].status, "completed");
      assert.deepEqual(results[0], results[1]);
      const result = results[0].result;
      assert.ok([0, 100].includes(result.score));
      const stored = await prisma.firstCommitAttempt.findUniqueOrThrow({
        where: { userId: "alice" },
      });
      assert.deepEqual(stored.answers, result.score === 100 ? answers : competing.answers);
      assert.equal(stored.scoreUnits, result.score * 6);
      assert.equal(stored.classification, result.classification);
      assert.deepEqual(stored.categoryPerformance, result.categoryPerformance);
      assert.equal(stored.completedAt.toISOString(), result.completedAt);
      assert.equal(
        (await prisma.playerProfile.findUniqueOrThrow({ where: { userId: "alice" } }))
          .skillClassification,
        result.classification,
      );
      assert.equal(
        (await prisma.playerProfile.findUniqueOrThrow({ where: { userId: "bob" } }))
          .skillClassification,
        "unranked",
      );
      assert.deepEqual(await getFirstCommitResult(prisma, "alice"), result);
      assert.deepEqual(await beginAssessment(prisma, "alice", "other"), {
        status: "completed",
        result,
      });
      assert.deepEqual(await submitAssessment(prisma, "alice", competing), results[0]);
      assert.deepEqual(
        await submitAssessment(prisma, "alice", {
          ...input,
          answers: [...answers.slice(0, 9), answers[0]],
        }),
        { status: "invalid" },
      );
      await assert.rejects(
        prisma.firstCommitAttempt.create({
          data: { userId: "alice", questions: stored.questions },
        }),
        { code: "P2002" },
      );
      await prisma.$disconnect();
      prisma = new PrismaClient({
        adapter: new PrismaPg({ connectionString: databaseUrl }, { schema }),
      });
      assert.deepEqual(await getFirstCommitResult(prisma, "alice"), result);
    } finally {
      try {
        if (prisma) await prisma.$disconnect();
      } finally {
        try {
          if (created) await connection.query('DROP SCHEMA "' + schema + '" CASCADE');
        } finally {
          await connection.end();
        }
      }
    }
  },
);
