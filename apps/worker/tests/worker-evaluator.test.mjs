import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import {
  classifyRawCaseResult,
  evaluateSubmissionWithEngine,
  MAX_CASE_OUTPUT_BYTES,
  normalizeExecutionOutput,
  outputsMatchDeterministically,
  truncateUtf8Bytes,
} from "../src/evaluator.ts";
import {
  createDeterministicMockWorkerEngine,
  createDisabledWorkerEngine,
} from "../src/execution-engine.ts";
import { computeSubmissionStatusSeq } from "../src/queue.ts";

const SAMPLE_CASES = [
  {
    id: "pub-1",
    orderIndex: 0,
    input: "4 9\n2 7 11 15\n",
    expectedOutput: "0 1\n",
    isHidden: false,
  },
  { id: "pub-2", orderIndex: 1, input: "3 6\n3 2 4\n", expectedOutput: "1 2\n", isHidden: false },
  {
    id: "hid-1",
    orderIndex: 2,
    input: "SECRET_IN_1\n",
    expectedOutput: "SECRET_OUT_1\n",
    isHidden: true,
  },
  {
    id: "hid-2",
    orderIndex: 3,
    input: "SECRET_IN_2\n",
    expectedOutput: "SECRET_OUT_2\n",
    isHidden: true,
  },
];

const DEFAULT_LIMITS = {
  language: "python",
  cpuTimeLimitMs: 5_000,
  wallTimeLimitMs: 10_000,
  memoryLimitKb: 262_144,
  compileTimeoutMs: null,
};

test("evaluator normalizes output deterministically, truncates UTF-8 safely, and enforces statusSeq monotonicity", () => {
  assert.equal(normalizeExecutionOutput("0 1  \r\n\r\n"), "0 1");
  assert.equal(outputsMatchDeterministically("0 1\t\r\n", "0 1\n"), true);
  assert.equal(outputsMatchDeterministically(" 0 1\n", "0 1\n"), false);

  const emojiPayload = "🔥".repeat(5_000); // 20,000 bytes
  const truncated = truncateUtf8Bytes(emojiPayload, MAX_CASE_OUTPUT_BYTES);
  assert.ok(Buffer.byteLength(truncated, "utf8") <= MAX_CASE_OUTPUT_BYTES);
  assert.ok(truncated.endsWith("\n...[truncated]"));

  // Monotonic sequence across initial enqueue, running, retry requeue, retry running, and completion.
  const seqs = [
    computeSubmissionStatusSeq("queued", 0),
    computeSubmissionStatusSeq("running", 1),
    computeSubmissionStatusSeq("queued", 1),
    computeSubmissionStatusSeq("running", 2),
    computeSubmissionStatusSeq("completed", 2),
  ];
  for (let i = 1; i < seqs.length; i++) {
    assert.ok(seqs[i] > seqs[i - 1], `Expected ${seqs[i]} > ${seqs[i - 1]}`);
  }
});

test("deterministic mock worker engine restricts prod/public contexts and classifies all verdicts accurately", async () => {
  assert.throws(() => createDeterministicMockWorkerEngine({ env: { NODE_ENV: "production" } }));
  assert.throws(() =>
    createDeterministicMockWorkerEngine({
      env: { NODE_ENV: "development", EXECUTION_PUBLIC_ENABLED: "true" },
    }),
  );

  const disabled = createDisabledWorkerEngine();
  assert.equal(disabled.kind, "disabled");
  const disabledOutcome = await evaluateSubmissionWithEngine({
    engine: disabled,
    kind: "submit",
    language: "python",
    sourceCode: "# MOCK_FIXTURE:ACCEPT",
    customInput: null,
    testCases: SAMPLE_CASES,
    limits: DEFAULT_LIMITS,
  });
  assert.equal(disabledOutcome.ok, false);
  assert.equal(disabledOutcome.errorCode, "execution_disabled");

  const mock = createDeterministicMockWorkerEngine({ env: { NODE_ENV: "test" } });
  assert.equal(mock.isSimulated, true);

  // Submit ACCEPTED: evaluates all 4 cases (2 public + 2 hidden) and redacts hidden outputs.
  const accepted = await evaluateSubmissionWithEngine({
    engine: mock,
    kind: "submit",
    language: "python",
    sourceCode: "# MOCK_FIXTURE:ACCEPT",
    customInput: null,
    testCases: SAMPLE_CASES,
    limits: DEFAULT_LIMITS,
  });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.verdict, "accepted");
  assert.equal(accepted.passedCount, 4);
  assert.equal(accepted.totalCount, 4);
  assert.equal(accepted.hiddenPassedCount, 2);
  assert.equal(accepted.hiddenTotalCount, 2);
  for (const row of accepted.caseResults) {
    if (row.isHidden) {
      assert.equal(row.stdout, null);
      assert.equal(row.stderr, null);
      assert.equal(row.runtimeMs, null);
      assert.equal(row.memoryKb, null);
    } else {
      assert.ok(typeof row.stdout === "string" && row.stdout.length > 0);
    }
  }
  // All hidden-bearing submissions suppress aggregate runtime/memory metrics (including accepted).
  assert.equal(accepted.runtimeMs, null);
  assert.equal(accepted.memoryKb, null);

  // Run without custom input: evaluates ONLY public cases (never hidden).
  const publicRun = await evaluateSubmissionWithEngine({
    engine: mock,
    kind: "run",
    language: "python",
    sourceCode: "# MOCK_FIXTURE:ACCEPT",
    customInput: null,
    testCases: SAMPLE_CASES,
    limits: DEFAULT_LIMITS,
  });
  assert.equal(publicRun.ok, true);
  assert.equal(publicRun.totalCount, 2);
  assert.equal(publicRun.hiddenTotalCount, 0);

  // Run with custom input: single public run with expectedOutput=null.
  const customRun = await evaluateSubmissionWithEngine({
    engine: mock,
    kind: "run",
    language: "python",
    sourceCode: "# MOCK_FIXTURE:ACCEPT",
    customInput: "hello custom",
    testCases: SAMPLE_CASES,
    limits: DEFAULT_LIMITS,
  });
  assert.equal(customRun.ok, true);
  assert.equal(customRun.verdict, "accepted");
  assert.equal(customRun.totalCount, 1);
  assert.equal(customRun.caseResults[0].stdout, "mock-echo:hello custom\n");

  // Hidden failure redacts raw stdout/stderr AND omits aggregate runtime/memory side-channels.
  const hiddenFail = await evaluateSubmissionWithEngine({
    engine: mock,
    kind: "submit",
    language: "python",
    sourceCode: "# MOCK_FIXTURE:FAIL_HIDDEN",
    customInput: null,
    testCases: SAMPLE_CASES,
    limits: DEFAULT_LIMITS,
  });
  assert.equal(hiddenFail.ok, true);
  assert.equal(hiddenFail.verdict, "wrong_answer");
  assert.equal(hiddenFail.passedCount, 2);
  assert.equal(hiddenFail.hiddenPassedCount, 0);
  assert.equal(hiddenFail.hiddenTotalCount, 2);
  assert.equal(hiddenFail.runtimeMs, null);
  assert.equal(hiddenFail.memoryKb, null);
  assert.equal(JSON.stringify(hiddenFail).includes("SECRET_HIDDEN_"), false);
  // Public-only runs still report exact aggregate runtime/memory, while all hidden-bearing submits omit them.
  assert.equal(accepted.runtimeMs, null);
  assert.equal(accepted.memoryKb, null);
  assert.equal(typeof publicRun.runtimeMs, "number");
  assert.equal(typeof publicRun.memoryKb, "number");

  // Compile error short-circuits before executing cases.
  const compileErr = await evaluateSubmissionWithEngine({
    engine: mock,
    kind: "submit",
    language: "cpp",
    sourceCode: "// MOCK_FIXTURE:COMPILE_ERROR",
    customInput: null,
    testCases: SAMPLE_CASES,
    limits: { ...DEFAULT_LIMITS, language: "cpp", compileTimeoutMs: 10_000 },
  });
  assert.equal(compileErr.ok, true);
  assert.equal(compileErr.verdict, "compilation_error");
  assert.equal(compileErr.caseResults.length, 0);
  assert.ok(compileErr.compileOutput?.includes("expected ';'"));

  // TLE, MLE, and OOM SIGKILL -> memory_limit_exceeded mapping.
  for (const [marker, expectedVerdict] of [
    ["# MOCK_FIXTURE:TLE", "time_limit_exceeded"],
    ["# MOCK_FIXTURE:MLE", "memory_limit_exceeded"],
    ["# MOCK_FIXTURE:OOM_SIGNAL", "memory_limit_exceeded"],
    ["# MOCK_FIXTURE:RUNTIME_ERROR", "runtime_error"],
    ["# MOCK_FIXTURE:WRONG_ANSWER", "wrong_answer"],
  ]) {
    const res = await evaluateSubmissionWithEngine({
      engine: mock,
      kind: "submit",
      language: "python",
      sourceCode: marker,
      customInput: null,
      testCases: SAMPLE_CASES,
      limits: DEFAULT_LIMITS,
    });
    assert.equal(res.ok, true);
    assert.equal(res.verdict, expectedVerdict);
    assert.equal(JSON.stringify(res).includes("SECRET_HIDDEN_"), false);
  }

  // Verify raw OOM classification even when oomKilled flag is omitted and memoryKb hits limit,
  // while a non-OOM SIGKILL below memoryLimitKb stays runtime_error (never misclassified as MLE).
  assert.equal(
    classifyRawCaseResult(
      {
        ok: true,
        status: "runtime_error",
        stdout: "",
        stderr: "Killed",
        compileOutput: null,
        runtimeMs: 100,
        memoryKb: 262_144,
      },
      "0 1",
      DEFAULT_LIMITS,
    ),
    "memory_limit_exceeded",
  );
  assert.equal(
    classifyRawCaseResult(
      {
        ok: true,
        status: "runtime_error",
        stdout: "",
        stderr: "Killed (SIGKILL - process limit)",
        compileOutput: null,
        runtimeMs: 12,
        memoryKb: 12_000,
        oomKilled: false,
      },
      "0 1",
      DEFAULT_LIMITS,
    ),
    "runtime_error",
  );

  // Hidden case compilation_error with null compileOutput must never fall back to raw.stderr.
  const hiddenCompileEngine = createDeterministicMockWorkerEngine({
    env: { NODE_ENV: "test" },
    customHandler: () => ({
      ok: true,
      status: "compilation_error",
      stdout: "",
      stderr: "SECRET_HIDDEN_STDERR_NEVER_LEAK",
      compileOutput: null,
      runtimeMs: 0,
      memoryKb: 0,
    }),
  });
  const hiddenCompileOutcome = await evaluateSubmissionWithEngine({
    engine: hiddenCompileEngine,
    kind: "submit",
    language: "python",
    sourceCode: "pass",
    customInput: null,
    testCases: [SAMPLE_CASES[2]],
    limits: DEFAULT_LIMITS,
  });
  assert.equal(hiddenCompileOutcome.ok, true);
  assert.equal(hiddenCompileOutcome.verdict, "compilation_error");
  assert.equal(hiddenCompileOutcome.compileOutput, "Compilation failed.");
});
