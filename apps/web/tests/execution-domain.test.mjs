import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";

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

const {
  buildDraftScopeKey,
  computeEffectiveExecutionLimits,
  EXECUTION_LIMITS,
  normalizeExecutionOutput,
  outputsMatchDeterministically,
  starterCodeSchema,
} = await import("../src/config/execution.ts");

const { CURATED_PROBLEMS } = await import("../src/lib/execution/problem-bank.ts");
const {
  createDisabledExecutionEngine,
  createMockExecutionEngine,
  getExecutionEngine,
  isMockExecutionAllowed,
  resolveExecutionEngineConfig,
} = await import("../src/lib/execution/engine.ts");

// Independent pure-JS reference solvers validating every curated test case.
const REFERENCE_SOLVERS = {
  "pair-signal"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const target = tokens[1];
    const nums = tokens.slice(2, 2 + n);
    const matches = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (nums[i] + nums[j] === target) matches.push(`${i} ${j}`);
      }
    }
    assert.equal(
      matches.length,
      1,
      `Expected unique pair for pair-signal, found ${matches.length}`,
    );
    return matches[0];
  },
  "bracket-audit"(input) {
    const s = input.trim();
    const pairs = { ")": "(", "]": "[", "}": "{" };
    const stack = [];
    for (const ch of s) {
      if (ch === "(" || ch === "[" || ch === "{") {
        stack.push(ch);
      } else {
        if (stack.pop() !== pairs[ch]) return "NO";
      }
    }
    return stack.length === 0 ? "YES" : "NO";
  },
  "deploy-windows"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const intervals = [];
    for (let i = 0; i < n; i++) {
      intervals.push([tokens[1 + 2 * i], tokens[2 + 2 * i]]);
    }
    intervals.sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
    const merged = [];
    for (const [l, r] of intervals) {
      if (merged.length === 0 || l > merged[merged.length - 1][1]) {
        merged.push([l, r]);
      } else {
        merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], r);
      }
    }
    return merged.map(([l, r]) => `${l} ${r}`).join("\n");
  },
  "relay-grid"(input) {
    const lines = input.trim().split(/\r?\n/);
    const [rows, cols] = lines[0].trim().split(/\s+/).map(Number);
    const grid = lines.slice(1, 1 + rows);
    let sr = -1;
    let sc = -1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] === "S") {
          sr = r;
          sc = c;
        }
      }
    }
    const dist = Array.from({ length: rows }, () => Array(cols).fill(-1));
    dist[sr][sc] = 0;
    const queue = [[sr, sc]];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let head = 0; head < queue.length; head++) {
      const [r, c] = queue[head];
      if (grid[r][c] === "E") return String(dist[r][c]);
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (
          nr >= 0 &&
          nr < rows &&
          nc >= 0 &&
          nc < cols &&
          grid[nr][nc] !== "#" &&
          dist[nr][nc] === -1
        ) {
          dist[nr][nc] = dist[r][c] + 1;
          queue.push([nr, nc]);
        }
      }
    }
    return "-1";
  },
};

test("curated problem bank has valid metadata, starter code, and reference-verified public/hidden cases", () => {
  assert.ok(CURATED_PROBLEMS.length >= 3 && CURATED_PROBLEMS.length <= 5);
  const slugs = new Set();

  for (const problem of CURATED_PROBLEMS) {
    assert.match(problem.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(slugs.has(problem.slug), false);
    slugs.add(problem.slug);

    assert.equal(starterCodeSchema.safeParse(problem.starterCode).success, true);
    assert.ok(problem.statementMd.trim().length > 40);
    assert.ok(problem.constraintsMd.trim().length > 15);

    const publicCases = problem.testCases.filter((tc) => !tc.isHidden);
    const hiddenCases = problem.testCases.filter((tc) => tc.isHidden);
    assert.ok(publicCases.length >= 2, `${problem.slug} needs >= 2 public cases`);
    assert.ok(hiddenCases.length >= 5, `${problem.slug} needs >= 5 hidden cases`);

    const solver = REFERENCE_SOLVERS[problem.slug];
    assert.ok(solver, `Missing reference solver for ${problem.slug}`);
    for (let i = 0; i < problem.testCases.length; i++) {
      const tc = problem.testCases[i];
      const computed = solver(tc.input);
      assert.equal(
        outputsMatchDeterministically(computed, tc.expectedOutput),
        true,
        `${problem.slug} case #${i} mismatch: got ${JSON.stringify(computed)}, expected ${JSON.stringify(tc.expectedOutput)}`,
      );
    }
  }
});

test("output normalization, language limits, and draft scope keys follow deterministic rules", () => {
  assert.equal(normalizeExecutionOutput("1 6  \r\n8 10\t\r\n\r\n"), "1 6\n8 10");
  assert.equal(normalizeExecutionOutput("  indented  \n"), "  indented");
  assert.equal(outputsMatchDeterministically("YES \r\n\n", "YES\n"), true);
  assert.equal(outputsMatchDeterministically("  YES\n", "YES\n"), false);

  const cpp = computeEffectiveExecutionLimits("cpp", 2_000, 262_144);
  const py = computeEffectiveExecutionLimits("python", 2_000, 262_144);
  const js = computeEffectiveExecutionLimits("javascript", 2_000, 262_144);
  assert.equal(cpp.cpuTimeLimitMs, 2_000);
  assert.equal(cpp.memoryLimitKb, 262_144);
  assert.equal(py.cpuTimeLimitMs, 5_000);
  assert.equal(js.cpuTimeLimitMs, 4_000);
  assert.equal(js.memoryLimitKb, 393_216); // V8 headroom floor

  assert.equal(buildDraftScopeKey(null), "practice");
  assert.equal(buildDraftScopeKey("match-42"), "match:match-42");
  assert.throws(() => buildDraftScopeKey("   "));
});

test("execution engine defaults to disabled, rejects unapproved live modes in 06A, and mock enforces bounds", async () => {
  const defaultCfg = resolveExecutionEngineConfig({});
  assert.deepEqual(defaultCfg, {
    mode: "disabled",
    publicExecutionEnabled: false,
    judge0Url: null,
    hasJudge0AuthToken: false,
  });

  const disabled = getExecutionEngine({});
  assert.equal(disabled.kind, "disabled");
  assert.equal((await disabled.healthCheck()).ok, false);
  const disabledRes = await disabled.execute({
    language: "python",
    sourceCode: "print(1)",
    stdin: "",
    limits: computeEffectiveExecutionLimits("python", 2_000, 262_144),
  });
  assert.equal(disabledRes.ok, false);
  assert.equal(disabledRes.reason, "execution_disabled");

  assert.throws(() => getExecutionEngine({ EXECUTION_ENGINE: "judge0" }));
  assert.throws(() => getExecutionEngine({ EXECUTION_ENGINE: "mock" }));
  assert.equal(createDisabledExecutionEngine().kind, "disabled");

  // Mock adapter is strictly blocked in production, public mode, non-loopback URLs, or when external origins exist.
  assert.equal(
    isMockExecutionAllowed({
      NODE_ENV: "production",
      OUTCODE_ALLOW_MOCK_EXECUTION_IN_LOCAL_TEST: "true",
      BETTER_AUTH_URL: "https://outcode.example.com",
    }),
    false,
  );
  assert.equal(
    isMockExecutionAllowed({
      NODE_ENV: "production",
      OUTCODE_ALLOW_MOCK_EXECUTION_IN_LOCAL_TEST: "true",
      BETTER_AUTH_URL: "http://127.0.0.1:3000",
      REALTIME_ALLOWED_ORIGINS: "https://outcode.example.com",
    }),
    false,
  );
  assert.equal(
    isMockExecutionAllowed({
      NODE_ENV: "production",
      OUTCODE_ALLOW_MOCK_EXECUTION_IN_LOCAL_TEST: "true",
      BETTER_AUTH_URL: "http://127.0.0.1:3000",
      EXECUTION_PUBLIC_ENABLED: "false",
    }),
    true,
  );
  assert.throws(() =>
    createMockExecutionEngine(
      () => ({
        ok: true,
        verdict: "accepted",
        stdout: "",
        stderr: "",
        compileOutput: null,
        runtimeMs: 1,
        memoryKb: 1,
      }),
      { NODE_ENV: "production" },
    ),
  );
  assert.throws(() =>
    createMockExecutionEngine(
      () => ({
        ok: true,
        verdict: "accepted",
        stdout: "",
        stderr: "",
        compileOutput: null,
        runtimeMs: 1,
        memoryKb: 1,
      }),
      { NODE_ENV: "development", EXECUTION_PUBLIC_ENABLED: "true" },
    ),
  );

  // Mock adapter enforces payload size bounds and returns deterministic simulated output without running user code.
  const mock = createMockExecutionEngine(
    () => ({
      ok: true,
      verdict: "accepted",
      stdout: "0 1\n",
      stderr: "",
      compileOutput: null,
      runtimeMs: 12,
      memoryKb: 1024,
    }),
    { NODE_ENV: "test" },
  );
  assert.equal((await mock.healthCheck()).ok, true);
  const oversized = await mock.execute({
    language: "python",
    sourceCode: "a".repeat(EXECUTION_LIMITS.MAX_SOURCE_CODE_BYTES + 1),
    stdin: "",
    limits: computeEffectiveExecutionLimits("python", 2_000, 262_144),
  });
  assert.equal(oversized.ok, false);
  assert.equal(oversized.reason, "invalid_request");

  const validMock = await mock.execute({
    language: "python",
    sourceCode: "print('0 1')",
    stdin: "4 9\n2 7 11 15\n",
    limits: computeEffectiveExecutionLimits("python", 2_000, 262_144),
  });
  assert.equal(validMock.ok, true);
  assert.equal(validMock.verdict, "accepted");
});

test("submission rate limiter enforces per-action windows and strict input schema rejects invalid payloads", async () => {
  const { createSubmissionRateLimiter } = await import("../src/lib/execution/rate-limit.ts");
  const { createSubmissionInputSchema } = await import("../src/lib/execution/validation.ts");

  const limiter = createSubmissionRateLimiter({
    run: { windowMs: 60_000, max: 2 },
    submit: { windowMs: 60_000, max: 1 },
    read: { windowMs: 60_000, max: 5 },
  });

  const now = 1_700_000_000_000;
  assert.equal(limiter.consume("submit", "alice", now).allowed, true);
  const blocked = limiter.consume("submit", "alice", now + 1_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 0);
  // Separate bucket for run & separate user are unaffected.
  assert.equal(limiter.consume("run", "alice", now + 1_000).allowed, true);
  assert.equal(limiter.consume("submit", "bob", now + 1_000).allowed, true);
  // Window expiry restores quota cleanly.
  assert.equal(limiter.consume("submit", "alice", now + 60_001).allowed, true);

  assert.equal(
    createSubmissionInputSchema.safeParse({
      problemSlug: "pair-signal",
      language: "python",
      kind: "submit",
      sourceCode: "print(1)",
      customInput: "disallowed-on-submit",
    }).success,
    false,
  );
  assert.equal(
    createSubmissionInputSchema.safeParse({
      problemSlug: "pair-signal",
      language: "python",
      kind: "run",
      sourceCode: "print(1)",
      customInput: "1 2\n",
      clientRequestId: "req-1",
    }).success,
    true,
  );
});
