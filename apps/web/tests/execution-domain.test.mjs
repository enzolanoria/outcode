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

const { CURATED_PROBLEMS, CURATED_REFERENCE_SOLVERS } =
  await import("../src/lib/execution/problem-bank.ts");
const { CURRICULUM_TOPICS, LEARNING_TRACKS, PROBLEM_CURRICULUM_MAPPINGS } =
  await import("../src/lib/execution/problems-data/curriculum.ts");
const {
  createDisabledExecutionEngine,
  createMockExecutionEngine,
  getExecutionEngine,
  isMockExecutionAllowed,
  resolveExecutionEngineConfig,
} = await import("../src/lib/execution/engine.ts");

test("curated problem bank has 44 valid problems, 329 reference-verified cases, acyclic prerequisites, and aligned progression", () => {
  assert.equal(CURATED_PROBLEMS.length, 44);
  const slugs = new Set();
  const bySlug = new Map();
  let totalVerifiedCases = 0;

  for (const problem of CURATED_PROBLEMS) {
    assert.match(problem.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(slugs.has(problem.slug), false, `Duplicate problem slug: ${problem.slug}`);
    slugs.add(problem.slug);
    bySlug.set(problem.slug, problem);

    assert.ok(problem.supportedLanguages.length >= 1, `${problem.slug} needs >= 1 language`);
    assert.ok(problem.learningObjectives.length >= 1, `${problem.slug} needs learning objectives`);
    assert.equal(starterCodeSchema.safeParse(problem.starterCode).success, true);
    assert.deepEqual(
      Object.keys(problem.starterCode).sort(),
      [...problem.supportedLanguages].sort(),
      `${problem.slug} starterCode keys must match supportedLanguages`,
    );
    for (const lang of problem.supportedLanguages) {
      assert.ok(
        problem.starterCode[lang] && problem.starterCode[lang].trim().length > 10,
        `${problem.slug} missing starter code for ${lang}`,
      );
    }
    assert.ok(problem.statementMd.trim().length > 40);
    assert.ok(problem.constraintsMd.trim().length > 15);

    const publicCases = problem.testCases.filter((tc) => !tc.isHidden);
    const hiddenCases = problem.testCases.filter((tc) => tc.isHidden);
    assert.ok(publicCases.length >= 2, `${problem.slug} needs >= 2 public cases`);
    assert.ok(hiddenCases.length >= 5, `${problem.slug} needs >= 5 hidden cases`);

    const solver = CURATED_REFERENCE_SOLVERS[problem.slug];
    assert.ok(solver, `Missing reference solver for ${problem.slug}`);
    for (let i = 0; i < problem.testCases.length; i++) {
      const tc = problem.testCases[i];
      const computed = solver(tc.input);
      assert.equal(
        outputsMatchDeterministically(computed, tc.expectedOutput),
        true,
        `${problem.slug} case #${i} mismatch: got ${JSON.stringify(computed)}, expected ${JSON.stringify(tc.expectedOutput)}`,
      );
      totalVerifiedCases += 1;
    }
  }
  assert.equal(totalVerifiedCases, 329);

  // Verify curriculum tracks, modules, topics, and mappings have complete referential integrity.
  assert.equal(LEARNING_TRACKS.length, 5);
  const cc100 = LEARNING_TRACKS.find((t) => t.slug === "cc100");
  assert.ok(cc100 && cc100.status === "upcoming" && cc100.targetProblemCount === 30);

  const trackModuleKeys = new Set();
  for (const track of LEARNING_TRACKS) {
    assert.ok(track.modules.length >= 2, `Track ${track.slug} needs >= 2 modules`);
    for (const mod of track.modules) {
      trackModuleKeys.add(`${track.slug}/${mod.slug}`);
    }
  }
  const topicSlugs = new Set(CURRICULUM_TOPICS.map((t) => t.slug));

  assert.equal(PROBLEM_CURRICULUM_MAPPINGS.length, CURATED_PROBLEMS.length);
  const mappedSlugs = new Set();
  const mappingBySlug = new Map();
  const primaryCountByTrack = new Map();
  const diffRank = { easy: 1, medium: 2, hard: 3 };
  let multiTrackCount = 0;

  for (const mapping of PROBLEM_CURRICULUM_MAPPINGS) {
    assert.equal(slugs.has(mapping.slug), true, `Unknown mapped slug: ${mapping.slug}`);
    assert.equal(mappedSlugs.has(mapping.slug), false, `Duplicate mapping for ${mapping.slug}`);
    mappedSlugs.add(mapping.slug);
    mappingBySlug.set(mapping.slug, mapping);

    assert.ok(mapping.placements.length >= 1, `${mapping.slug} needs >= 1 placement`);
    const primaryPlacements = mapping.placements.filter((p) => p.isPrimary);
    assert.equal(primaryPlacements.length, 1, `${mapping.slug} needs exactly 1 primary placement`);
    primaryCountByTrack.set(
      primaryPlacements[0].trackSlug,
      (primaryCountByTrack.get(primaryPlacements[0].trackSlug) ?? 0) + 1,
    );
    if (mapping.placements.length > 1) multiTrackCount += 1;

    for (const placement of mapping.placements) {
      assert.equal(
        trackModuleKeys.has(`${placement.trackSlug}/${placement.moduleSlug}`),
        true,
        `Invalid placement ${placement.trackSlug}/${placement.moduleSlug} for ${mapping.slug}`,
      );
    }
    assert.ok(mapping.topicSlugs.length >= 1, `${mapping.slug} needs >= 1 topic`);
    for (const topicSlug of mapping.topicSlugs) {
      assert.equal(
        topicSlugs.has(topicSlug),
        true,
        `Unknown topic ${topicSlug} in ${mapping.slug}`,
      );
    }
    const problem = bySlug.get(mapping.slug);
    for (const prereqSlug of mapping.prerequisiteSlugs) {
      assert.notEqual(prereqSlug, mapping.slug, `Self-prerequisite in ${mapping.slug}`);
      assert.equal(
        slugs.has(prereqSlug),
        true,
        `Unknown prerequisite ${prereqSlug} in ${mapping.slug}`,
      );
      const prereq = bySlug.get(prereqSlug);
      assert.ok(
        diffRank[prereq.difficulty] <= diffRank[problem.difficulty],
        `${mapping.slug} (${problem.difficulty}) should not depend on harder prerequisite ${prereqSlug} (${prereq.difficulty})`,
      );
    }
  }

  // Detect circular prerequisites using 3-color DFS (strict DAG invariant).
  const visitState = new Map(); // 0=unvisited, 1=visiting, 2=visited
  function assertAcyclic(slug, trail) {
    visitState.set(slug, 1);
    const map = mappingBySlug.get(slug);
    for (const prereq of map?.prerequisiteSlugs ?? []) {
      const state = visitState.get(prereq) ?? 0;
      assert.notEqual(
        state,
        1,
        `Circular prerequisite detected: ${[...trail, prereq].join(" -> ")}`,
      );
      if (state === 0) assertAcyclic(prereq, [...trail, prereq]);
    }
    visitState.set(slug, 2);
  }
  for (const slug of slugs) {
    if ((visitState.get(slug) ?? 0) === 0) assertAcyclic(slug, [slug]);
  }

  // Exact primary curriculum distribution: 12 CC101 + 12 CC102 + 16 CC103 (12 new + 4 foundational) + 4 Explore = 44.
  assert.equal(primaryCountByTrack.get("cc101"), 12);
  assert.equal(primaryCountByTrack.get("cc102"), 12);
  assert.equal(primaryCountByTrack.get("cc103"), 16);
  assert.equal(primaryCountByTrack.get("explore"), 4);
  assert.ok(multiTrackCount >= 3, "Expected cross-track problem placements without duplication");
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
