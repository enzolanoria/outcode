import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { randomBytes } from "node:crypto";
import http from "node:http";
import { test } from "node:test";
import { resolveWorkerConfig } from "../src/config.ts";
import {
  classifyPistonExecuteResponse,
  createPistonWorkerEngine,
  pistonExecuteResponseSchema,
} from "../src/engines/piston.ts";
import { classifyRawCaseResult, evaluateSubmissionWithEngine } from "../src/evaluator.ts";
import { createExecutionWorker, resolveWorkerEngine } from "../src/worker.ts";

const DEFAULT_LIMITS = {
  language: "cpp",
  cpuTimeLimitMs: 2_000,
  wallTimeLimitMs: 5_000,
  memoryLimitKb: 262_144,
  compileTimeoutMs: 10_000,
};

function listenEphemeral(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

test("Piston response classifier enforces compile-first verdicts, kernel-only OOM evidence, and infrastructure error separation", () => {
  // 1. Missing `oom_killed` boolean fails strict contract validation (rejects unpatched Piston).
  const unpatched = pistonExecuteResponseSchema.safeParse({
    language: "python",
    version: "3.12.3",
    run: { stdout: "ok\n", stderr: "", code: 0, signal: null, status: null },
  });
  assert.equal(unpatched.success, false);

  // 2. Compile-first: Piston copies failed `compile` into `run` on C++ errors; must classify as compilation_error.
  const cppCompileErr = classifyPistonExecuteResponse({
    language: "c++",
    version: "13.3.0",
    compile: {
      stdout: "",
      stderr: "main.cpp:1:21: error: expected ';' before '}' token\n",
      code: 1,
      signal: null,
      status: "RE",
      cpu_time: 12,
      wall_time: 14,
      memory: 3_896_000,
      oom_killed: false,
    },
    run: {
      stdout: "",
      stderr: "main.cpp:1:21: error: expected ';' before '}' token\n",
      code: 1,
      signal: null,
      status: "RE",
      cpu_time: 12,
      wall_time: 14,
      memory: 3_896_000,
      oom_killed: false,
    },
  });
  assert.equal(cppCompileErr.ok, true);
  assert.equal(cppCompileErr.status, "compilation_error");
  assert.match(cppCompileErr.compileOutput, /expected ';'/);

  // 3. Infrastructure compile faults (status XX, kernel compile OOM, empty-stderr signal kill) -> retryable internal errors, NEVER player compilation_error.
  for (const [stagePatch, expectedErr] of [
    [{ status: "XX", code: null, stderr: "" }, "piston_compile_internal_error"],
    [{ status: "SG", signal: "SIGKILL", oom_killed: true, stderr: "" }, "piston_compile_oom"],
    [
      { status: "SG", signal: "SIGKILL", oom_killed: false, stderr: "" },
      "piston_compile_signal_failure",
    ],
  ]) {
    const res = classifyPistonExecuteResponse({
      language: "c++",
      version: "13.3.0",
      compile: {
        stdout: "",
        stderr: "",
        code: null,
        signal: null,
        status: null,
        cpu_time: 0,
        wall_time: 0,
        memory: 0,
        oom_killed: false,
        ...stagePatch,
      },
    });
    assert.equal(res.ok, false);
    assert.equal(res.retryable, true);
    assert.equal(res.errorCode, expectedErr);
  }

  // 4. Kernel-authoritative OOM (`oom_killed: true`) -> memory_limit_exceeded.
  const kernelOom = classifyPistonExecuteResponse({
    language: "c++",
    version: "13.3.0",
    compile: {
      stdout: "",
      stderr: "",
      code: 0,
      signal: null,
      status: null,
      cpu_time: 100,
      wall_time: 120,
      memory: 40_000_000,
      oom_killed: false,
    },
    run: {
      stdout: "",
      stderr: "",
      code: null,
      signal: "SIGKILL",
      status: "SG",
      cpu_time: 40,
      wall_time: 50,
      memory: 262_144_000,
      oom_killed: true,
    },
  });
  assert.equal(kernelOom.ok, true);
  assert.equal(kernelOom.status, "memory_limit_exceeded");
  assert.equal(kernelOom.oomKilled, true);
  assert.equal(classifyRawCaseResult(kernelOom, "0\n", DEFAULT_LIMITS), "memory_limit_exceeded");

  // 5. Anti-spoofing & no memory-proximity heuristic:
  // Even at 100% memory proximity AND spoofed stderr ("MemoryError" / "std::bad_alloc" / "heap out of memory"),
  // `oom_killed: false` MUST remain `runtime_error` (never promoted to memory_limit_exceeded!).
  const spoofedOom = classifyPistonExecuteResponse({
    language: "python",
    version: "3.12.3",
    run: {
      stdout: "",
      stderr: "MemoryError\nstd::bad_alloc\nFATAL ERROR: JavaScript heap out of memory\n",
      code: 1,
      signal: "SIGKILL",
      status: "SG",
      cpu_time: 20,
      wall_time: 22,
      memory: DEFAULT_LIMITS.memoryLimitKb * 1_000,
      oom_killed: false,
    },
  });
  assert.equal(spoofedOom.ok, true);
  assert.equal(spoofedOom.status, "runtime_error");
  assert.equal(spoofedOom.oomKilled, false);
  assert.equal(classifyRawCaseResult(spoofedOom, "0\n", DEFAULT_LIMITS), "runtime_error");

  // 6. Output limit (`OL`/`EL`) with Piston's synthetic SIGKILL stays `runtime_error`, never OOM.
  for (const status of ["OL", "EL"]) {
    const outLimit = classifyPistonExecuteResponse({
      language: "python",
      version: "3.12.3",
      run: {
        stdout: "",
        stderr: "",
        code: null,
        signal: "SIGKILL",
        status,
        cpu_time: 10,
        wall_time: 12,
        memory: 10_000_000,
        oom_killed: false,
      },
    });
    assert.equal(outLimit.ok, true);
    assert.equal(outLimit.status, "runtime_error");
    assert.equal(outLimit.stderr, "Output limit exceeded.");
  }

  // 7. Time limit (`TO`) and internal isolate error (`XX`).
  const tle = classifyPistonExecuteResponse({
    language: "javascript",
    version: "24.24.0",
    run: {
      stdout: "",
      stderr: "",
      code: null,
      signal: "SIGKILL",
      status: "TO",
      cpu_time: 4_000,
      wall_time: 5_000,
      memory: 20_000_000,
      oom_killed: false,
    },
  });
  assert.equal(tle.ok, true);
  assert.equal(tle.status, "time_limit_exceeded");

  const infraRun = classifyPistonExecuteResponse({
    language: "javascript",
    version: "24.24.0",
    run: {
      stdout: "",
      stderr: "",
      code: null,
      signal: null,
      status: "XX",
      cpu_time: 0,
      wall_time: 0,
      memory: 0,
      oom_killed: false,
    },
  });
  assert.equal(infraRun.ok, false);
  assert.equal(infraRun.retryable, true);
  assert.equal(infraRun.errorCode, "piston_run_internal_error");
});

test("Piston worker adapter validates auth/runtimes, executes benign fixtures, suppresses hidden metrics, and handles HTTP errors", async () => {
  const token = randomBytes(32).toString("hex");
  let mode = "ok";
  let lastRequest = null;

  const mockProxy = http.createServer((req, res) => {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${token}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }

    if (req.method === "GET" && req.url === "/api/v2/runtimes") {
      if (mode === "missing_runtime") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify([{ language: "python", version: "3.12.3" }]));
        return;
      }
      if (mode === "http_502") {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "sandbox_unavailable" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify([
          { language: "c++", version: "13.3.0", aliases: ["cpp", "g++"], runtime: "gcc" },
          { language: "python", version: "3.12.3", aliases: ["py", "py3"] },
          { language: "javascript", version: "24.24.0", aliases: ["js"], runtime: "node" },
        ]),
      );
      return;
    }

    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      lastRequest = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (mode === "http_502") {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "sandbox_unavailable" }));
        return;
      }
      if (mode === "http_400") {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "bad_sandbox_request" }));
        return;
      }
      if (mode === "unpatched") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            language: lastRequest.language,
            version: lastRequest.version,
            run: { stdout: "42\n", stderr: "", code: 0, signal: null, status: null },
          }),
        );
        return;
      }

      // Benign fixture echo for C++ / Python / JS.
      const stdinVal = String(lastRequest.stdin ?? "").trim();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          language: lastRequest.language,
          version: lastRequest.version,
          ...(lastRequest.language === "c++"
            ? {
                compile: {
                  stdout: "",
                  stderr: "",
                  code: 0,
                  signal: null,
                  status: null,
                  cpu_time: 210,
                  wall_time: 250,
                  memory: 48_000_000,
                  oom_killed: false,
                },
              }
            : {}),
          run: {
            stdout: `${stdinVal || "hello"}\n`,
            stderr: "",
            code: 0,
            signal: null,
            status: null,
            cpu_time: 14,
            wall_time: 16,
            memory: 6_400_000,
            oom_killed: false,
          },
        }),
      );
    });
  });

  const port = await listenEphemeral(mockProxy);
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const engine = createPistonWorkerEngine({ baseUrl, authToken: token });
    assert.equal(engine.kind, "piston");
    assert.equal(engine.isSimulated, false);
    assert.deepEqual(await engine.healthCheck(), { ok: true });

    // Missing runtime fails healthCheck closed.
    mode = "missing_runtime";
    const missingHealth = await engine.healthCheck();
    assert.equal(missingHealth.ok, false);
    assert.match(missingHealth.reason, /missing pinned runtimes/);

    // Wrong token fails healthCheck closed with 401/403.
    mode = "ok";
    const badEngine = createPistonWorkerEngine({ baseUrl, authToken: "f".repeat(64) });
    assert.equal((await badEngine.healthCheck()).ok, false);
    const badExec = await badEngine.executeCase({
      language: "python",
      sourceCode: "print('hello')",
      stdin: "",
      expectedOutput: "hello\n",
      isHidden: false,
      caseIndex: 0,
      limits: { ...DEFAULT_LIMITS, language: "python", compileTimeoutMs: null },
    });
    assert.equal(badExec.ok, false);
    assert.equal(badExec.retryable, false);
    assert.equal(badExec.errorCode, "piston_auth_failed");

    // Full hidden-bearing submit via evaluateSubmissionWithEngine verifies payload mapping + hidden metric suppression.
    const outcome = await evaluateSubmissionWithEngine({
      engine,
      kind: "submit",
      language: "cpp",
      sourceCode: '#include <iostream>\nint main(){ std::cout << "hello\\n"; }\n',
      customInput: null,
      testCases: [
        {
          id: "pub-1",
          orderIndex: 0,
          input: "hello\n",
          expectedOutput: "hello\n",
          isHidden: false,
        },
        {
          id: "hid-1",
          orderIndex: 1,
          input: "secret\n",
          expectedOutput: "secret\n",
          isHidden: true,
        },
      ],
      limits: DEFAULT_LIMITS,
    });
    assert.equal(outcome.ok, true);
    assert.equal(outcome.verdict, "accepted");
    assert.equal(outcome.passedCount, 2);
    assert.equal(outcome.hiddenPassedCount, 1);
    assert.equal(outcome.hiddenTotalCount, 1);
    assert.equal(outcome.runtimeMs, null);
    assert.equal(outcome.memoryKb, null);
    assert.equal(outcome.caseResults[0].runtimeMs, 14);
    assert.equal(outcome.caseResults[0].memoryKb, 6_400);
    assert.equal(outcome.caseResults[1].stdout, null);
    assert.equal(outcome.caseResults[1].runtimeMs, null);
    assert.equal(outcome.caseResults[1].memoryKb, null);

    // Verify exact outgoing Piston payload contract.
    assert.equal(lastRequest.language, "c++");
    assert.equal(lastRequest.version, "13.3.0");
    assert.equal(lastRequest.files[0].name, "main.cpp");
    assert.equal(lastRequest.run_memory_limit, DEFAULT_LIMITS.memoryLimitKb * 1_000);

    // Retryable 502 vs non-retryable 400 vs unpatched missing oom_killed.
    mode = "http_502";
    const err502 = await engine.executeCase({
      language: "python",
      sourceCode: "print(1)",
      stdin: "",
      expectedOutput: "1\n",
      isHidden: false,
      caseIndex: 0,
      limits: { ...DEFAULT_LIMITS, language: "python", compileTimeoutMs: null },
    });
    assert.deepEqual(err502, { ok: false, retryable: true, errorCode: "piston_http_502" });

    mode = "http_400";
    const err400 = await engine.executeCase({
      language: "python",
      sourceCode: "print(1)",
      stdin: "",
      expectedOutput: "1\n",
      isHidden: false,
      caseIndex: 0,
      limits: { ...DEFAULT_LIMITS, language: "python", compileTimeoutMs: null },
    });
    assert.deepEqual(err400, { ok: false, retryable: false, errorCode: "piston_http_400" });

    mode = "unpatched";
    const errUnpatched = await engine.executeCase({
      language: "python",
      sourceCode: "print(1)",
      stdin: "",
      expectedOutput: "1\n",
      isHidden: false,
      caseIndex: 0,
      limits: { ...DEFAULT_LIMITS, language: "python", compileTimeoutMs: null },
    });
    assert.deepEqual(errUnpatched, {
      ok: false,
      retryable: true,
      errorCode: "piston_invalid_response",
    });

    // Fail-closed worker config & startup healthCheck guard.
    const cfgPublicBlocked = resolveWorkerConfig({
      DATABASE_URL: "postgresql://outcode:pw@127.0.0.1:5432/outcode_test",
      EXECUTION_ENGINE: "piston",
      EXECUTION_PUBLIC_ENABLED: "true",
      PISTON_URL: baseUrl,
      PISTON_AUTH_TOKEN: token,
      WORKER_MAX_CONCURRENCY: "4",
    });
    assert.equal(cfgPublicBlocked.pistonAllowed, false);
    assert.equal(cfgPublicBlocked.maxConcurrency, 1);
    assert.equal(resolveWorkerEngine(cfgPublicBlocked).kind, "disabled");

    const cfgLocalValid = resolveWorkerConfig({
      DATABASE_URL: "postgresql://outcode:pw@127.0.0.1:5432/outcode_test",
      EXECUTION_ENGINE: "piston",
      EXECUTION_PUBLIC_ENABLED: "false",
      BETTER_AUTH_URL: "http://127.0.0.1:3000",
      PISTON_URL: baseUrl,
      PISTON_AUTH_TOKEN: token,
      WORKER_MAX_CONCURRENCY: "4",
    });
    assert.equal(cfgLocalValid.pistonAllowed, true);
    assert.equal(cfgLocalValid.maxConcurrency, 1);
    assert.equal(resolveWorkerEngine(cfgLocalValid).kind, "piston");

    // Worker.start() fails closed when sandbox healthCheck fails (never claims jobs).
    mode = "http_502";
    const failingWorker = createExecutionWorker({ config: cfgLocalValid });
    await assert.rejects(() => failingWorker.start(), /Refusing to start @outcode\/worker/);
    await failingWorker.stop();
  } finally {
    await closeServer(mockProxy);
  }
});
