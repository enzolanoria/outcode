import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { createServer } from "node:net";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import pg from "pg";
import { createPistonWorkerEngine } from "../src/engines/piston.ts";
import { createExecutionWorker } from "../src/worker.ts";

const { console, fetch } = globalThis;
const webPkgUrl = new URL("../../web/package.json", import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
    }
    if (
      specifier === "@prisma/adapter-pg" ||
      specifier === "better-auth/crypto" ||
      specifier === "socket.io-client"
    ) {
      return nextResolve(specifier, { ...context, parentURL: webPkgUrl });
    }
    if (
      specifier.startsWith(".") &&
      specifier.endsWith(".js") &&
      context.parentURL?.includes("/packages/realtime-contracts/src/")
    ) {
      return nextResolve(specifier.slice(0, -3) + ".ts", context);
    }
    if (specifier.startsWith("@/")) {
      const target = new URL("../../web/src/" + specifier.slice(2) + ".ts", import.meta.url);
      return nextResolve(target.href, context);
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const runLive = process.env.OUTCODE_RUN_LIVE_SANDBOX_PROBES === "true";
const pistonUrl = process.env.PISTON_URL?.trim();
const pistonToken = process.env.PISTON_AUTH_TOKEN?.trim();
const databaseUrl = process.env.OUTCODE_TEST_DATABASE_URL?.trim();
const vmGatewayIp = process.env.OUTCODE_SANDBOX_VM_GATEWAY?.trim() || "10.97.0.1";
const webAppRoot = fileURLToPath(new URL("../../web/", import.meta.url));

const skipReason = !runLive
  ? "Opt-in live sandbox acceptance suite (set OUTCODE_RUN_LIVE_SANDBOX_PROBES=true)."
  : !pistonUrl || !pistonToken
    ? "Set PISTON_URL and PISTON_AUTH_TOKEN pointing to the authenticated local sandbox tunnel."
    : undefined;

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitForCondition(check, timeoutMs = 15_000, stepMs = 100) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return true;
    await delay(stepMs);
  }
  return false;
}

async function rawExecute(payload) {
  const res = await fetch(`${pistonUrl}/api/v2/execute`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${pistonToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

test(
  "Phase 06E.4 live non-destructive sandbox security probes over authenticated SSH loopback tunnel",
  { skip: skipReason },
  async (t) => {
    const engine = createPistonWorkerEngine({
      baseUrl: pistonUrl,
      authToken: pistonToken,
    });

    await t.test("1. Authenticated transport, allowlist, and body-cap enforcement", async () => {
      assert.equal((await fetch(`${pistonUrl}/api/v2/runtimes`)).status, 401);
      assert.equal(
        (
          await fetch(`${pistonUrl}/api/v2/runtimes`, {
            headers: { Authorization: `Bearer ${"0".repeat(64)}` },
          })
        ).status,
        401,
      );
      assert.equal(
        (
          await fetch(`${pistonUrl}/api/v2/packages`, {
            headers: { Authorization: `Bearer ${pistonToken}` },
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await fetch(`${pistonUrl}/api/v2/connect`, {
            headers: { Authorization: `Bearer ${pistonToken}` },
          })
        ).status,
        404,
      );
      const huge = await fetch(`${pistonUrl}/api/v2/execute`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${pistonToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          language: "python",
          version: "3.12.3",
          files: [{ name: "main.py", content: "#" + "x".repeat(140_000) }],
        }),
      });
      assert.equal(huge.status, 413);
      assert.deepEqual(await engine.healthCheck(), { ok: true });
    });

    await t.test(
      "2. CPU/wall-time limit enforcement (TLE) across C++, Python, and JavaScript",
      async () => {
        const cases = [
          ["cpp", "int main(){ volatile unsigned long long x=0; while(true){ x++; } }\n"],
          ["python", "x = 0\nwhile True:\n    x += 1\n"],
          ["javascript", "let x = 0; while (true) { x = (x + 1) | 0; }\n"],
        ];
        for (const [language, sourceCode] of cases) {
          const res = await engine.executeCase({
            language,
            sourceCode,
            stdin: "",
            expectedOutput: "",
            isHidden: false,
            caseIndex: 0,
            limits: {
              language,
              cpuTimeLimitMs: 1_000,
              wallTimeLimitMs: 2_000,
              memoryLimitKb: 262_144,
              compileTimeoutMs: language === "cpp" ? 10_000 : null,
            },
          });
          console.log(`[06E.4 TLE ${language}]`, JSON.stringify(res));
          assert.equal(res.ok, true);
          assert.equal(res.status, "time_limit_exceeded");
          assert.equal(res.oomKilled, false);
        }
      },
    );

    await t.test(
      "3. Bounded memory-limit enforcement & empirical kernel cg-oom-killed observation",
      async () => {
        const probes = [
          [
            "cpp",
            "c++",
            "13.3.0",
            "main.cpp",
            65_536, // 64 MiB cgroup limit; touch 120 MiB
            `#include <cstring>\n#include <vector>\nint main(){ std::vector<char> v(120 * 1024 * 1024, 1); return v[0]; }\n`,
          ],
          [
            "python",
            "python",
            "3.12.3",
            "main.py",
            65_536, // 64 MiB cgroup limit; touch 120 MiB
            `buf = bytearray(120 * 1024 * 1024)\nfor i in range(0, len(buf), 4096): buf[i] = 1\nprint(len(buf))\n`,
          ],
          [
            "javascript",
            "javascript",
            "24.24.0",
            "main.js",
            131_072, // 128 MiB cgroup limit; allocate & touch 220 MiB Buffer (outside V8 heap)
            `const b = Buffer.alloc(220 * 1024 * 1024, 1);\nconsole.log(b.length);\n`,
          ],
          [
            "javascript",
            "javascript",
            "24.24.0",
            "main.js",
            131_072, // 128 MiB cgroup limit; pure V8 JS heap growth
            `const arr = [];\nwhile (true) { arr.push("x".repeat(1024 * 1024)); }\n`,
          ],
        ];

        for (const [lang, pistonLang, version, fileName, memLimitKb, sourceCode] of probes) {
          const raw = await rawExecute({
            language: pistonLang,
            version,
            files: [{ name: fileName, content: sourceCode }],
            run_timeout: 5_000,
            run_cpu_time: 5_000,
            run_memory_limit: memLimitKb * 1_000,
          });
          assert.equal(raw.status, 200);
          const run = raw.json.run;
          const classified = await engine.executeCase({
            language: lang,
            sourceCode,
            stdin: "",
            expectedOutput: "",
            isHidden: false,
            caseIndex: 0,
            limits: {
              language: lang,
              cpuTimeLimitMs: 5_000,
              wallTimeLimitMs: 5_000,
              memoryLimitKb: memLimitKb,
              compileTimeoutMs: lang === "cpp" ? 10_000 : null,
            },
          });
          console.log(
            `[06E.4 MEM ${lang}]`,
            JSON.stringify({
              rawStatus: run.status,
              rawSignal: run.signal,
              rawCode: run.code,
              rawMemBytes: run.memory,
              rawOomKilled: run.oom_killed,
              classifiedStatus: classified.ok ? classified.status : classified.errorCode,
              classifiedOomKilled: classified.ok ? classified.oomKilled : null,
            }),
          );
          // Must terminate safely (never succeed with code 0) and match kernel oom_killed truth.
          assert.equal(classified.ok, true);
          assert.notEqual(classified.status, "ok");
          if (run.oom_killed) {
            assert.equal(classified.status, "memory_limit_exceeded");
          }
        }
      },
    );

    await t.test(
      "4. Verdict anti-spoofing: user-printed OOM strings never produce memory_limit_exceeded",
      async () => {
        const res = await engine.executeCase({
          language: "python",
          sourceCode:
            'import sys\nprint("MemoryError\\nstd::bad_alloc\\nJavaScript heap out of memory", file=sys.stderr)\nsys.exit(1)\n',
          stdin: "",
          expectedOutput: "",
          isHidden: false,
          caseIndex: 0,
          limits: {
            language: "python",
            cpuTimeLimitMs: 2_000,
            wallTimeLimitMs: 3_000,
            memoryLimitKb: 262_144,
            compileTimeoutMs: null,
          },
        });
        assert.equal(res.ok, true);
        assert.equal(res.status, "runtime_error");
        assert.equal(res.oomKilled, false);
      },
    );

    await t.test("5. Bounded process-cap probe (--processes=64) & sandbox recovery", async () => {
      // Non-destructive bounded loop attempting at most 75 short-lived idle children (no exponential fork!).
      const procProbe = [
        "import os, time",
        "pids = []",
        "blocked = 0",
        "for _ in range(75):",
        "    try:",
        "        pid = os.fork()",
        "        if pid == 0:",
        "            time.sleep(0.25)",
        "            os._exit(0)",
        "        pids.append(pid)",
        "    except OSError:",
        "        blocked += 1",
        "for pid in pids:",
        "    try: os.waitpid(pid, 0)",
        "    except ChildProcessError: pass",
        'print(f"spawned={len(pids)} blocked={blocked}")',
      ].join("\n");

      const res = await engine.executeCase({
        language: "python",
        sourceCode: procProbe,
        stdin: "",
        expectedOutput: null,
        isHidden: false,
        caseIndex: 0,
        limits: {
          language: "python",
          cpuTimeLimitMs: 3_000,
          wallTimeLimitMs: 4_000,
          memoryLimitKb: 262_144,
          compileTimeoutMs: null,
        },
      });
      console.log("[06E.4 PROC_CAP]", JSON.stringify(res));
      assert.equal(res.ok, true);
      assert.notEqual(res.status, "memory_limit_exceeded");
      if (res.status === "ok") {
        const m = res.stdout.match(/spawned=(\d+) blocked=(\d+)/);
        assert.ok(
          m && Number(m[1]) < 64 && Number(m[2]) > 0,
          `Expected cap < 64, got ${res.stdout}`,
        );
      }

      // Confirm immediate benign recovery right after process-cap probe.
      const recovery = await engine.executeCase({
        language: "python",
        sourceCode: "print('recovered')\n",
        stdin: "",
        expectedOutput: "recovered\n",
        isHidden: false,
        caseIndex: 0,
        limits: {
          language: "python",
          cpuTimeLimitMs: 2_000,
          wallTimeLimitMs: 3_000,
          memoryLimitKb: 262_144,
          compileTimeoutMs: null,
        },
      });
      assert.equal(recovery.ok, true);
      assert.equal(recovery.status, "ok");
      assert.equal(recovery.stdout, "recovered\n");
    });

    await t.test(
      "6. Output flood cap (OL), file write cap (--fsize), and ephemeral box isolation",
      async () => {
        // Bounded 256 KiB output hits 64 KiB PISTON_OUTPUT_MAX_SIZE -> OL -> runtime_error (not OOM).
        const outFlood = await engine.executeCase({
          language: "python",
          sourceCode: 'chunk = "A" * 1024\nfor _ in range(256):\n    print(chunk)\n',
          stdin: "",
          expectedOutput: "",
          isHidden: false,
          caseIndex: 0,
          limits: {
            language: "python",
            cpuTimeLimitMs: 3_000,
            wallTimeLimitMs: 4_000,
            memoryLimitKb: 262_144,
            compileTimeoutMs: null,
          },
        });
        console.log("[06E.4 OUTPUT_CAP]", JSON.stringify(outFlood));
        assert.equal(outFlood.ok, true);
        assert.equal(outFlood.status, "runtime_error");
        assert.equal(outFlood.stderr, "Output limit exceeded.");
        assert.equal(outFlood.oomKilled, false);

        // Bounded 12 MiB file write blocked by 10 MB --fsize.
        const fsizeProbe = await engine.executeCase({
          language: "python",
          sourceCode: [
            "try:",
            '    with open("big.bin", "wb") as f:',
            '        for _ in range(12): f.write(b"x" * (1024 * 1024))',
            '    print("UNEXPECTED_WROTE_12MB")',
            "except BaseException as e:",
            '    print("BLOCKED:", type(e).__name__)',
          ].join("\n"),
          stdin: "",
          expectedOutput: null,
          isHidden: false,
          caseIndex: 0,
          limits: {
            language: "python",
            cpuTimeLimitMs: 3_000,
            wallTimeLimitMs: 4_000,
            memoryLimitKb: 262_144,
            compileTimeoutMs: null,
          },
        });
        console.log("[06E.4 FSIZE]", JSON.stringify(fsizeProbe));
        assert.equal(fsizeProbe.ok, true);
        assert.equal(fsizeProbe.stdout.includes("UNEXPECTED_WROTE_12MB"), false);

        // Ephemeral persistence: Run 1 writes marker files, Run 2 checks neither persists.
        const writeMarker = await engine.executeCase({
          language: "python",
          sourceCode:
            'open("persist_probe.txt","w").write("secret")\nopen("/tmp/persist_probe.txt","w").write("secret")\nprint("wrote")\n',
          stdin: "",
          expectedOutput: "wrote\n",
          isHidden: false,
          caseIndex: 0,
          limits: {
            language: "python",
            cpuTimeLimitMs: 2_000,
            wallTimeLimitMs: 3_000,
            memoryLimitKb: 262_144,
            compileTimeoutMs: null,
          },
        });
        assert.equal(writeMarker.ok, true);
        assert.equal(writeMarker.status, "ok");

        const checkMarker = await engine.executeCase({
          language: "python",
          sourceCode:
            'import os\nprint(os.path.exists("persist_probe.txt"), os.path.exists("/tmp/persist_probe.txt"))\n',
          stdin: "",
          expectedOutput: "False False\n",
          isHidden: false,
          caseIndex: 0,
          limits: {
            language: "python",
            cpuTimeLimitMs: 2_000,
            wallTimeLimitMs: 3_000,
            memoryLimitKb: 262_144,
            compileTimeoutMs: null,
          },
        });
        console.log("[06E.4 EPHEMERAL]", JSON.stringify(checkMarker));
        assert.equal(checkMarker.ok, true);
        assert.equal(checkMarker.stdout.trim(), "False False");
      },
    );

    await t.test(
      "7. Environment/secret isolation, filesystem chroot boundary, and network/Postgres block",
      async () => {
        const boundaryScript = [
          "import json, os, socket",
          "env_keys = sorted(os.environ.keys())",
          "secret_hits = [k for k in env_keys if any(s in k.upper() for s in ('DATABASE','SECRET','TOKEN','PASSWORD','AUTH','POSTGRES'))]",
          "fs_results = {}",
          "for p in ['/etc/shadow', '/opt/outcode-sandbox/.env', '/root', '/piston_api/src/index.js']:",
          "    try:",
          "        open(p).read(16)",
          "        fs_results[p] = 'READABLE'",
          "    except Exception as e:",
          "        fs_results[p] = type(e).__name__",
          "net_results = {}",
          `targets = [('1.1.1.1', 80), ('127.0.0.1', 2000), ('127.0.0.1', 2001), ('127.0.0.1', 5432), ('${vmGatewayIp}', 5432), ('${vmGatewayIp}', 3000)]`,
          "for host, port in targets:",
          "    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)",
          "    s.settimeout(1.0)",
          "    try:",
          "        s.connect((host, port))",
          "        net_results[f'{host}:{port}'] = 'CONNECTED'",
          "    except Exception as e:",
          "        net_results[f'{host}:{port}'] = getattr(e, 'strerror', None) or type(e).__name__",
          "    finally:",
          "        s.close()",
          "try:",
          "    socket.getaddrinfo('example.com', 80)",
          "    net_results['dns:example.com'] = 'RESOLVED'",
          "except Exception as e:",
          "    net_results['dns:example.com'] = type(e).__name__",
          "print(json.dumps({'env_keys': env_keys, 'secret_hits': secret_hits, 'fs': fs_results, 'net': net_results}))",
        ].join("\n");

        const res = await engine.executeCase({
          language: "python",
          sourceCode: boundaryScript,
          stdin: "",
          expectedOutput: null,
          isHidden: false,
          caseIndex: 0,
          limits: {
            language: "python",
            cpuTimeLimitMs: 3_000,
            wallTimeLimitMs: 5_000,
            memoryLimitKb: 262_144,
            compileTimeoutMs: null,
          },
        });
        console.log("[06E.4 BOUNDARY]", res.stdout);
        assert.equal(res.ok, true);
        assert.equal(res.status, "ok");
        const report = JSON.parse(res.stdout);
        assert.deepEqual(report.secret_hits, []);
        for (const [p, status] of Object.entries(report.fs)) {
          assert.notEqual(status, "READABLE", `Sensitive path readable inside isolate: ${p}`);
        }
        for (const [target, status] of Object.entries(report.net)) {
          assert.notEqual(
            status,
            "CONNECTED",
            `Network target reachable inside isolate: ${target}`,
          );
          assert.notEqual(status, "RESOLVED", `DNS resolved inside isolate: ${target}`);
        }
      },
    );
  },
);

test(
  "Phase 06E.4 complete application-to-sandbox end-to-end verification on outcode_test with trusted reference code",
  { skip: skipReason || (!databaseUrl && "Set OUTCODE_TEST_DATABASE_URL for E2E verification.") },
  async (t) => {
    const { PrismaPg } = await import("@prisma/adapter-pg");
    const { PrismaClient } = await import("../../web/src/generated/prisma/client.ts");
    const { seedCuratedProblems } = await import("../../web/src/lib/execution/seed.ts");
    const { CURATED_PROBLEMS } = await import("../../web/src/lib/execution/problem-bank.ts");
    const { createRealtimeServer } = await import("../../realtime/src/server.ts");
    const { hashPassword } = await import("better-auth/crypto");
    const { io: createSocketClient } = await import("socket.io-client");

    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(databaseUrl).hostname));
    assert.equal(new URL(databaseUrl).pathname, "/outcode_test");

    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
    await seedCuratedProblems(prisma);
    const db = new pg.Client({ connectionString: databaseUrl });
    await db.connect();

    const webPort = await freePort();
    const realtimePort = await freePort();
    const base = `http://127.0.0.1:${webPort}`;
    const realtimeSecret = randomBytes(32).toString("hex");
    const players = [];
    let webServer;

    const realtimeServer = createRealtimeServer({
      host: "127.0.0.1",
      port: realtimePort,
      databaseUrl,
      realtimeTokenSecret: realtimeSecret,
      allowedOrigins: [base],
      maxSocketsPerUser: 5,
      maxSocketsPerIp: 40,
      handshakeRateWindowMs: 60_000,
      handshakeRateMaxPerIp: 100,
      idleRevalidateMs: 60_000,
      reconnectGraceMs: 200,
      replayGuardMaxEntries: 1_000,
    });

    const pistonEngine = createPistonWorkerEngine({
      baseUrl: pistonUrl,
      authToken: pistonToken,
    });

    const worker = createExecutionWorker({
      config: {
        databaseUrl,
        workerId: "worker-06e4-live",
        engineMode: "piston",
        publicExecutionEnabled: false,
        mockAllowed: false,
        pistonAllowed: true,
        piston: {
          url: pistonUrl,
          authToken: pistonToken,
          runtimeVersions: { cpp: "13.3.0", python: "3.12.3", javascript: "24.24.0" },
        },
        maxConcurrency: 1,
        leaseDurationMs: 30_000,
        heartbeatIntervalMs: 5_000,
        sweepIntervalMs: 150,
        cleanupIntervalMs: 600_000,
        retryBackoffMs: [1_000, 2_000],
        shutdownTimeoutMs: 10_000,
        retention: {
          practiceRunHours: 24,
          completedJobDays: 7,
          inactivePracticeDraftDays: 90,
          matchArtifactDays: 30,
          batchLimit: 200,
        },
      },
      engine: pistonEngine,
    });

    try {
      const boundRt = await realtimeServer.start();
      const rtUrl = `http://${boundRt.host}:${boundRt.port}`;
      await worker.start();

      webServer = spawn(
        process.execPath,
        ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(webPort)],
        {
          cwd: webAppRoot,
          env: {
            ...process.env,
            DATABASE_URL: databaseUrl,
            BETTER_AUTH_URL: base,
            BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
            REALTIME_TOKEN_SECRET: realtimeSecret,
            NEXT_PUBLIC_REALTIME_URL: rtUrl,
            EXECUTION_ENGINE: "piston",
            EXECUTION_PUBLIC_ENABLED: "false",
            PISTON_URL: pistonUrl,
            PISTON_AUTH_TOKEN: pistonToken,
            WORKER_MAX_CONCURRENCY: "1",
            NEXT_TELEMETRY_DISABLED: "1",
          },
          windowsHide: true,
          stdio: "ignore",
        },
      );

      for (let i = 0; ; i++) {
        try {
          if ((await fetch(`${base}/login`)).ok) break;
        } catch {
          // Wait for Next.js production server.
        }
        assert.ok(i < 100 && webServer.exitCode === null, "Next.js server failed to start.");
        await delay(150);
      }

      async function createPlayer(label) {
        const id = randomUUID();
        const email = `p06e4-${label}-${id.slice(0, 8)}@example.com`;
        const username = `p06e4_${label}_${id.slice(0, 5)}`.toLowerCase();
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
        await db.query(
          'INSERT INTO "player_profile" ("userId","username","displayName","avatar","language","createdAt","updatedAt") VALUES ($1,$2,$3,\'initials\',\'cpp\',$4,$4)',
          [id, username, label, now],
        );

        const loginRes = await fetch(`${base}/api/auth/sign-in/email`, {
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

      const alice = await createPlayer("alice");
      const bob = await createPlayer("bob");

      // Connect Alice's user-scoped realtime socket.
      const ticketRes = await fetch(`${base}/api/realtime/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: base, Cookie: alice.cookie },
        body: JSON.stringify({ scope: "user" }),
      });
      assert.equal(ticketRes.status, 200);
      const ticket = await ticketRes.json();
      const socket = createSocketClient(ticket.url, {
        auth: { token: ticket.token },
        extraHeaders: { origin: base },
        transports: ["websocket"],
        reconnection: false,
      });
      const rtEvents = [];
      socket.on("submission:updated", (ev) => rtEvents.push(ev));
      await new Promise((resolve, reject) => {
        socket.once("connect", resolve);
        socket.once("connect_error", reject);
      });
      const subAck = await new Promise((resolve) => socket.emit("user:subscribe", resolve));
      assert.equal(subAck.ok, true);

      // Trusted reference solutions for `pair-signal` across C++, Python, and JavaScript.
      const trustedSolutions = [
        [
          "cpp",
          `#include <iostream>\n#include <unordered_map>\nusing namespace std;\nint main() {\n  int n; long long target;\n  if (!(cin >> n >> target)) return 0;\n  unordered_map<long long, int> seen;\n  for (int i = 0; i < n; ++i) {\n    long long x; cin >> x;\n    auto it = seen.find(target - x);\n    if (it != seen.end()) { cout << it->second << " " << i << "\\n"; return 0; }\n    if (!seen.count(x)) seen[x] = i;\n  }\n  return 0;\n}\n`,
        ],
        [
          "python",
          `import sys\ndata = list(map(int, sys.stdin.read().split()))\nn, target = data[0], data[1]\nseen = {}\nfor i, x in enumerate(data[2:2+n]):\n    if target - x in seen:\n        print(seen[target - x], i)\n        break\n    seen.setdefault(x, i)\n`,
        ],
        [
          "javascript",
          `const fs = require("fs");\nconst nums = fs.readFileSync(0, "utf8").trim().split(/\\s+/).map(Number);\nconst n = nums[0], target = nums[1];\nconst seen = new Map();\nfor (let i = 0; i < n; i++) {\n  const x = nums[2 + i];\n  if (seen.has(target - x)) { console.log(seen.get(target - x) + " " + i); break; }\n  if (!seen.has(x)) seen.set(x, i);\n}\n`,
        ],
      ];

      await t.test(
        "Trusted C++, Python, and JavaScript reference submissions pass end-to-end with suppressed hidden metrics",
        async () => {
          for (const [language, sourceCode] of trustedSolutions) {
            const postRes = await fetch(`${base}/api/submissions`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Origin: base, Cookie: alice.cookie },
              body: JSON.stringify({
                problemSlug: "pair-signal",
                language,
                kind: "submit",
                sourceCode,
              }),
            });
            assert.equal(postRes.status, 201);
            const created = (await postRes.json()).submission;
            assert.equal(created.isSimulated, false);
            assert.equal(created.executionMode, "piston");

            const completedViaRt = await waitForCondition(
              () =>
                rtEvents.some((ev) => ev.submissionId === created.id && ev.status === "completed"),
              25_000,
            );
            assert.equal(
              completedViaRt,
              true,
              `Timed out waiting for realtime completion (${language})`,
            );

            const getRes = await fetch(`${base}/api/submissions/${created.id}`, {
              headers: { Cookie: alice.cookie },
            });
            assert.equal(getRes.status, 200);
            const snap = (await getRes.json()).submission;
            console.log(
              `[06E.4 E2E ACCEPT ${language}]`,
              JSON.stringify({
                verdict: snap.verdict,
                passedCount: snap.passedCount,
                totalCount: snap.totalCount,
                hiddenSummary: snap.hiddenSummary,
                runtimeMs: snap.runtimeMs,
                memoryKb: snap.memoryKb,
                isSimulated: snap.isSimulated,
                executionMode: snap.executionMode,
              }),
            );
            assert.equal(snap.verdict, "accepted");
            assert.equal(snap.passedCount, 8);
            assert.equal(snap.totalCount, 8);
            assert.deepEqual(snap.hiddenSummary, { total: 5, passed: 5 });
            assert.equal(snap.isSimulated, false);
            assert.equal(snap.executionMode, "piston");
            assert.equal(snap.runtimeMs, null);
            assert.equal(snap.memoryKb, null);
            assert.equal(snap.publicCaseResults.length, 3);

            // Cross-user isolation: Bob gets 404 on Alice's submission.
            const bobRes = await fetch(`${base}/api/submissions/${created.id}`, {
              headers: { Cookie: bob.cookie },
            });
            assert.equal(bobRes.status, 404);
          }
        },
      );

      await t.test(
        "Hidden-failing submission redacts all hidden outputs/stderr/metrics in API and DB; custom run returns exact metrics",
        async () => {
          // Hardcodes only the 3 public sample answers and fails all 5 hidden cases while emitting runtime canaries.
          const publicOnlyCode = [
            "import sys",
            "s = sys.stdin.read().strip()",
            'if s.startswith("4 9"): print("0 1")',
            'elif s.startswith("3 6"): print("1 2")',
            'elif s.startswith("2 6"): print("0 1")',
            "else:",
            '    print("HIDDEN" + "_CANARY_STDOUT_NEVER_LEAK")',
            '    print("HIDDEN" + "_CANARY_STDERR_NEVER_LEAK", file=sys.stderr)',
          ].join("\n");

          const postRes = await fetch(`${base}/api/submissions`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Origin: base, Cookie: alice.cookie },
            body: JSON.stringify({
              problemSlug: "pair-signal",
              language: "python",
              kind: "submit",
              sourceCode: publicOnlyCode,
            }),
          });
          assert.equal(postRes.status, 201);
          const subId = (await postRes.json()).submission.id;

          const done = await waitForCondition(
            () => rtEvents.some((ev) => ev.submissionId === subId && ev.status === "completed"),
            20_000,
          );
          assert.equal(done, true);

          const apiRes = await fetch(`${base}/api/submissions/${subId}`, {
            headers: { Cookie: alice.cookie },
          });
          const apiText = await apiRes.text();
          const snap = JSON.parse(apiText).submission;
          assert.equal(snap.verdict, "wrong_answer");
          assert.equal(snap.passedCount, 3);
          assert.deepEqual(snap.hiddenSummary, { total: 5, passed: 0 });
          assert.equal(snap.runtimeMs, null);
          assert.equal(snap.memoryKb, null);
          assert.equal(apiText.includes("HIDDEN_CANARY_"), false);
          assert.equal(JSON.stringify(rtEvents).includes("HIDDEN_CANARY_"), false);

          // Verify hidden inputs are absent and DB hidden case rows stored NULL stdout/stderr/runtime/memory.
          const hiddenCases = CURATED_PROBLEMS.find(
            (p) => p.slug === "pair-signal",
          ).testCases.filter((tc) => tc.isHidden);
          for (const hc of hiddenCases) {
            assert.equal(apiText.includes(hc.input.trim()), false);
          }
          const dbHiddenRows = (
            await db.query(
              'SELECT "stdout","stderr","runtimeMs","memoryKb" FROM "submission_case_result" WHERE "submissionId" = $1 AND "isHidden" = true',
              [subId],
            )
          ).rows;
          assert.equal(dbHiddenRows.length, 5);
          for (const r of dbHiddenRows) {
            assert.equal(r.stdout, null);
            assert.equal(r.stderr, null);
            assert.equal(r.runtimeMs, null);
            assert.equal(r.memoryKb, null);
          }

          // Public custom-stdin Run returns exact stdout and numeric runtime/memory.
          const runRes = await fetch(`${base}/api/submissions`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Origin: base, Cookie: alice.cookie },
            body: JSON.stringify({
              problemSlug: "pair-signal",
              language: "python",
              kind: "run",
              sourceCode: 'import sys\nprint("echo:" + sys.stdin.read().strip())\n',
              customInput: "outcode-live-custom",
            }),
          });
          assert.equal(runRes.status, 201);
          const runId = (await runRes.json()).submission.id;
          const runDone = await waitForCondition(
            () => rtEvents.some((ev) => ev.submissionId === runId && ev.status === "completed"),
            15_000,
          );
          assert.equal(runDone, true);
          const runSnap = (
            await (
              await fetch(`${base}/api/submissions/${runId}`, { headers: { Cookie: alice.cookie } })
            ).json()
          ).submission;
          assert.equal(runSnap.verdict, "accepted");
          assert.equal(runSnap.isSimulated, false);
          assert.equal(runSnap.publicCaseResults[0].stdout, "echo:outcode-live-custom\n");
          assert.equal(typeof runSnap.runtimeMs, "number");
          assert.equal(typeof runSnap.memoryKb, "number");
        },
      );

      await t.test(
        "Compile-error (C++) and runtime-error (Python) verdicts are classified accurately end-to-end",
        async () => {
          const cePost = await fetch(`${base}/api/submissions`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Origin: base, Cookie: alice.cookie },
            body: JSON.stringify({
              problemSlug: "pair-signal",
              language: "cpp",
              kind: "submit",
              sourceCode: "int main() { this_is_not_valid_cpp( }\n",
            }),
          });
          assert.equal(cePost.status, 201);
          const ceId = (await cePost.json()).submission.id;
          assert.equal(
            await waitForCondition(
              () => rtEvents.some((ev) => ev.submissionId === ceId && ev.status === "completed"),
              20_000,
            ),
            true,
          );
          const ceSnap = (
            await (
              await fetch(`${base}/api/submissions/${ceId}`, { headers: { Cookie: alice.cookie } })
            ).json()
          ).submission;
          console.log(
            "[06E.4 E2E CE]",
            JSON.stringify({
              verdict: ceSnap.verdict,
              passedCount: ceSnap.passedCount,
              hasCompileOutput: Boolean(ceSnap.compileOutput),
            }),
          );
          assert.equal(ceSnap.verdict, "compilation_error");
          assert.equal(ceSnap.passedCount, 0);
          assert.ok(ceSnap.compileOutput && ceSnap.compileOutput.length > 0);
          assert.equal(ceSnap.runtimeMs, null);
          assert.equal(ceSnap.memoryKb, null);

          const rePost = await fetch(`${base}/api/submissions`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Origin: base, Cookie: alice.cookie },
            body: JSON.stringify({
              problemSlug: "pair-signal",
              language: "python",
              kind: "run",
              sourceCode: "x = 1 / 0\n",
            }),
          });
          assert.equal(rePost.status, 201);
          const reId = (await rePost.json()).submission.id;
          assert.equal(
            await waitForCondition(
              () => rtEvents.some((ev) => ev.submissionId === reId && ev.status === "completed"),
              15_000,
            ),
            true,
          );
          const reSnap = (
            await (
              await fetch(`${base}/api/submissions/${reId}`, { headers: { Cookie: alice.cookie } })
            ).json()
          ).submission;
          console.log(
            "[06E.4 E2E RE]",
            JSON.stringify({
              verdict: reSnap.verdict,
              firstStderr: reSnap.publicCaseResults[0]?.stderr?.slice(0, 80),
            }),
          );
          assert.equal(reSnap.verdict, "runtime_error");
          assert.ok(reSnap.publicCaseResults[0]?.stderr?.includes("ZeroDivisionError"));
        },
      );

      socket.disconnect();
    } finally {
      await worker.stop().catch(() => {});
      await realtimeServer.stop().catch(() => {});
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
