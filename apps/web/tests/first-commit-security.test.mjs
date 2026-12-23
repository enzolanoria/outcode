import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

const require = createRequire(import.meta.url);
const { encodeReply } = require("next/dist/compiled/react-server-dom-turbopack/client.node");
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
  "Phase 03C security through authenticated HTTP Server Actions",
  { skip: !databaseUrl && "Set OUTCODE_TEST_DATABASE_URL to a local development database." },
  async (t) => {
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(databaseUrl).hostname));
    const manifest = JSON.parse(
      await readFile(
        new URL("../.next/server/server-reference-manifest.json", import.meta.url),
        "utf8",
      ),
    );
    const actionId = (name) => {
      const entry = Object.entries(manifest.node).find(
        ([, action]) => action.exportedName === name,
      );
      assert.ok(entry, "Build does not contain " + name);
      return entry[0];
    };
    const port = await freePort();
    const base = "http://127.0.0.1:" + port;
    const db = new pg.Client({ connectionString: databaseUrl });
    await db.connect();
    const players = [];
    let server;
    try {
      server = spawn(
        process.execPath,
        ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
        {
          cwd: appRoot,
          env: {
            ...process.env,
            DATABASE_URL: databaseUrl,
            BETTER_AUTH_URL: base,
            BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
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
          // Retry while the temporary server is starting.
        }
        assert.ok(i < 100 && server.exitCode === null, "Local production server failed to start.");
        await delay(150);
      }

      async function createPlayer() {
        const suffix = randomUUID().replaceAll("-", "");
        const id = "phase03c_security_" + suffix;
        const username = "sec_" + suffix.slice(0, 12);
        const email = id + "@example.com";
        const password = randomBytes(25).toString("hex");
        await db.query(
          'INSERT INTO "user" ("id","name","email","emailVerified","updatedAt") VALUES ($1,$2,$3,true,CURRENT_TIMESTAMP)',
          [id, username, email],
        );
        players.push({ id, email });
        await db.query(
          'INSERT INTO "account" ("id","accountId","providerId","userId","password","updatedAt") VALUES ($1,$2,$3,$4,$5,CURRENT_TIMESTAMP)',
          [randomUUID(), id, "credential", id, await hashPassword(password)],
        );
        await db.query(
          'INSERT INTO "player_profile" ("userId","username","displayName","avatar","language","updatedAt") VALUES ($1,$2,$3,\'robot\',\'javascript\',CURRENT_TIMESTAMP)',
          [id, username, "Security test"],
        );
        const login = await globalThis.fetch(base + "/api/auth/sign-in/email", {
          method: "POST",
          headers: { Origin: base, "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        assert.equal(login.status, 200, "Disposable player login failed.");
        const cookie = login.headers
          .getSetCookie()
          .map((value) => value.split(";")[0])
          .join("; ");
        assert.ok(cookie);
        return { id, username, cookie };
      }

      async function action(player, route, name, args) {
        const body = await encodeReply(args);
        const headers = {
          Origin: base,
          Cookie: player.cookie,
          "Next-Action": actionId(name),
          Accept: "text/x-component",
        };
        if (typeof body === "string") headers["Content-Type"] = "text/plain;charset=UTF-8";
        const response = await globalThis.fetch(base + route, {
          method: "POST",
          headers,
          body,
          redirect: "manual",
        });
        const content = await response.text();
        assert.ok(
          [200, 303].includes(response.status),
          "Server Action returned " + response.status,
        );
        return { content, redirect: response.headers.get("x-action-redirect") };
      }

      async function stored(player) {
        const result = await db.query('SELECT * FROM "first_commit_attempt" WHERE "userId"=$1', [
          player.id,
        ]);
        assert.equal(result.rowCount, 1);
        return result.rows[0];
      }

      async function profile(player) {
        return (
          await db.query(
            'SELECT "displayName","skillClassification" FROM "player_profile" WHERE "userId"=$1',
            [player.id],
          )
        ).rows[0];
      }

      async function begin(player) {
        const response = await action(player, "/first-commit", "beginFirstCommit", []);
        assert.match(response.content, /"status":"ready"/);
        return stored(player);
      }

      function submission(attempt, isCorrect) {
        return {
          attemptId: attempt.id,
          answers: attempt.questions.map((question) => ({
            questionId: question.id,
            choiceId: isCorrect(question)
              ? question.correctChoiceId
              : question.choices.find((choice) => choice.id !== question.correctChoiceId).id,
          })),
        };
      }

      function submit(player, input) {
        return action(player, "/first-commit", "submitFirstCommit", [input]);
      }

      async function attackProfile(player, field, value, expected) {
        const form = new globalThis.FormData();
        for (const [key, item] of Object.entries({
          username: player.username,
          displayName: "Forged profile",
          avatar: "robot",
          language: "javascript",
          [field]: value,
        }))
          form.append(key, item);
        const result = await action(player, "/profile", "saveProfile", [{}, form]);
        assert.match(result.content, /Only your editable profile details can be updated/);
        assert.deepEqual(await profile(player), expected);
      }

      const player = await createPlayer();
      const racer = await createPlayer();
      await t.test("unranked profile rejects classification injection", async () => {
        const before = await profile(player);
        assert.equal(before.skillClassification, "unranked");
        await attackProfile(player, "skillClassification", "expert", before);
      });
      const attempt = await begin(player);
      const wrong = submission(attempt, () => false);
      const mixed = submission(attempt, (question) =>
        ["fundamentals", "output"].includes(question.competency),
      );
      await t.test(
        "reject client score and skill fields; calculate 45% Intermediate from authorized answers",
        async () => {
          for (const fields of [
            { score: 100 },
            { scoreUnits: 600 },
            { classification: "expert" },
            { skillClassification: "expert" },
          ]) {
            const response = await submit(player, { ...wrong, ...fields });
            assert.match(response.content, /"status":"invalid"/);
            const row = await stored(player);
            assert.equal(row.completedAt, null);
            assert.equal(row.scoreUnits, null);
            assert.equal(row.answers, null);
            assert.equal(row.classification, null);
            assert.equal((await profile(player)).skillClassification, "unranked");
          }
          const response = await submit(player, mixed);
          assert.match(response.content, /"status":"completed"/);
          const saved = await stored(player);
          assert.equal(saved.scoreUnits, 270);
          assert.equal(saved.classification, "intermediate");
          assert.deepEqual(saved.answers, mixed.answers);
          assert.deepEqual(saved.categoryPerformance, {
            fundamentals: 3,
            output: 3,
            bugs: 0,
            logic: 0,
          });
          assert.equal((await profile(player)).skillClassification, "intermediate");
        },
      );

      await t.test(
        "concurrent and duplicate HTTP submissions preserve one immutable result",
        async () => {
          const race = await begin(racer);
          const perfect = submission(race, () => true);
          const zero = submission(race, () => false);
          const responses = await Promise.all([submit(racer, perfect), submit(racer, zero)]);
          const saved = await stored(racer);
          assert.ok([0, 600].includes(saved.scoreUnits));
          assert.ok(saved.completedAt);
          assert.equal(saved.classification, saved.scoreUnits === 600 ? "expert" : "beginner");
          assert.deepEqual(
            saved.answers,
            saved.scoreUnits === 600 ? perfect.answers : zero.answers,
          );
          for (const response of responses) {
            assert.match(response.content, /"status":"completed"/);
            assert.ok(response.content.includes('"score":' + saved.scoreUnits / 6 + ","));
          }
          for (const input of [perfect, zero, perfect]) {
            assert.match((await submit(racer, input)).content, /"status":"completed"/);
            assert.deepEqual(await stored(racer), saved);
          }
          assert.equal((await profile(racer)).skillClassification, saved.classification);
        },
      );

      await t.test(
        "profile Server Action rejects attempts to set server-owned classification",
        async () => {
          const before = await profile(player);
          assert.equal(before.skillClassification, "intermediate");
          for (const field of ["skillClassification", "skill", "experience"]) {
            await attackProfile(player, field, "expert", before);
          }
          const form = new globalThis.FormData();
          for (const [key, value] of Object.entries({
            username: player.username,
            displayName: "Allowed profile edit",
            avatar: "robot",
            language: "javascript",
          }))
            form.append(key, value);
          const response = await action(player, "/profile", "saveProfile", [{}, form]);
          assert.match(response.redirect ?? "", /\/dashboard/);
          assert.deepEqual(await profile(player), {
            displayName: "Allowed profile edit",
            skillClassification: "intermediate",
          });
        },
      );
    } finally {
      if (server) server.kill();
      for (const player of players) {
        await db.query('DELETE FROM "user" WHERE "id"=$1 AND "email"=$2', [
          player.id,
          player.email,
        ]);
      }
      await db.end();
    }
  },
);
