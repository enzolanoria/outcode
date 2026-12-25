import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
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
  clampEditorHeightPct,
  clampFontSize,
  clampLeftWidthPct,
  collectAvailableConcepts,
  collectContextualTrackTopics,
  computeRecommendedNextSlugs,
  createInitialCodeBuffers,
  DEFAULT_EDITOR_PREFERENCES,
  DEFAULT_WORKBENCH_LAYOUT,
  filterPracticeProblems,
  isBufferDirty,
  loadEditorPreferences,
  loadWorkbenchLayout,
  parseProblemMarkdown,
  resetBufferForLanguage,
  resolveInitialExecutionLanguage,
  saveEditorPreferences,
  saveWorkbenchLayout,
  switchBufferLanguage,
} = await import("../src/lib/execution/workbench-state.ts");

const { isPrimaryUnmodifiedClick } = await import("../src/lib/execution/fullscreen.ts");

test("auto-fullscreen click guard only triggers on unmodified primary left-clicks", () => {
  assert.equal(
    isPrimaryUnmodifiedClick({
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
    }),
    true,
  );
  // Middle-click, Ctrl+click, Meta+click, Shift+click must never hijack browser tab opening.
  assert.equal(
    isPrimaryUnmodifiedClick({
      button: 1,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
    }),
    false,
  );
  assert.equal(
    isPrimaryUnmodifiedClick({
      button: 0,
      metaKey: false,
      ctrlKey: true,
      shiftKey: false,
      altKey: false,
    }),
    false,
  );
  assert.equal(
    isPrimaryUnmodifiedClick({
      button: 0,
      metaKey: true,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
    }),
    false,
  );
  assert.equal(
    isPrimaryUnmodifiedClick({
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: true,
      altKey: false,
    }),
    false,
  );
});

const STARTER = {
  python: "print('py')",
  cpp: "int main() { return 0; }",
  javascript: "console.log('js');",
};

test("in-session language buffers preserve edits across switches and reset only the active language", () => {
  let buffers = createInitialCodeBuffers(STARTER);
  assert.equal(isBufferDirty(buffers, STARTER, "python"), false);

  // Edit Python, switch to C++, edit C++, switch back to Python -> both edits preserved.
  const toCpp = switchBufferLanguage(buffers, "python", "cpp", "print('my python solution')");
  buffers = toCpp.buffers;
  assert.equal(toCpp.language, "cpp");
  assert.equal(toCpp.code, STARTER.cpp);
  assert.equal(isBufferDirty(buffers, STARTER, "python"), true);
  assert.equal(isBufferDirty(buffers, STARTER, "cpp"), false);

  const toJs = switchBufferLanguage(buffers, "cpp", "javascript", "// custom cpp\nint main(){}");
  buffers = toJs.buffers;
  assert.equal(toJs.code, STARTER.javascript);

  const backToPy = switchBufferLanguage(buffers, "javascript", "python", STARTER.javascript);
  buffers = backToPy.buffers;
  assert.equal(backToPy.code, "print('my python solution')");
  assert.equal(buffers.cpp, "// custom cpp\nint main(){}");

  // Resetting Python restores Python starter code while preserving C++ buffer untouched.
  buffers = resetBufferForLanguage(buffers, STARTER, "python");
  assert.equal(buffers.python, STARTER.python);
  assert.equal(isBufferDirty(buffers, STARTER, "python"), false);
  assert.equal(buffers.cpp, "// custom cpp\nint main(){}");

  // Profile language mapping falls back safely to supported execution languages.
  assert.equal(resolveInitialExecutionLanguage("cpp"), "cpp");
  assert.equal(resolveInitialExecutionLanguage("javascript"), "javascript");
  assert.equal(resolveInitialExecutionLanguage("java"), "python");
  assert.equal(resolveInitialExecutionLanguage("other"), "python");
  // Language-specific problems always fall back to their allowed language list.
  assert.equal(resolveInitialExecutionLanguage("python", ["cpp"]), "cpp");
  assert.equal(resolveInitialExecutionLanguage("cpp", ["python"]), "python");
  // CC101 problems default to C++ even when the user's profile preference is Python or JS.
  assert.equal(
    resolveInitialExecutionLanguage("python", ["cpp", "python", "javascript"], "cc101"),
    "cpp",
  );
  assert.equal(
    resolveInitialExecutionLanguage("javascript", ["cpp", "python", "javascript"], "cc101"),
    "cpp",
  );
  // Non-CC101 tracks still honor the user's preferred profile language.
  assert.equal(
    resolveInitialExecutionLanguage("python", ["cpp", "python", "javascript"], "cc102"),
    "python",
  );
});

test("editor preferences and workbench layout clamp bounds, persist autoFullscreen, and tolerate corrupt or blocked storage", () => {
  assert.equal(clampFontSize(8), 12);
  assert.equal(clampFontSize(40), 20);
  assert.equal(clampFontSize(Number.NaN), DEFAULT_EDITOR_PREFERENCES.fontSize);
  assert.equal(DEFAULT_EDITOR_PREFERENCES.autoFullscreen, true);
  assert.equal(DEFAULT_WORKBENCH_LAYOUT.leftWidthPct, 35);
  assert.equal(DEFAULT_WORKBENCH_LAYOUT.editorHeightPct, 68);
  assert.equal(clampLeftWidthPct(10), 22);
  assert.equal(clampLeftWidthPct(80), 55);
  assert.equal(clampEditorHeightPct(10), 30);
  assert.equal(clampEditorHeightPct(95), 82);

  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };

  const custom = {
    fontSize: 16,
    tabSize: 2,
    wordWrap: "on",
    minimap: true,
    autoFullscreen: false,
  };
  saveEditorPreferences(custom, fakeStorage);
  assert.deepEqual(loadEditorPreferences(fakeStorage), custom);

  const customLayout = {
    leftWidthPct: 42,
    editorHeightPct: 72,
    descriptionCollapsed: true,
    outputCollapsed: false,
  };
  saveWorkbenchLayout(customLayout, fakeStorage);
  assert.deepEqual(loadWorkbenchLayout(fakeStorage), customLayout);

  // Corrupt JSON falls back safely to defaults.
  store.set("outcode-editor-prefs-v1", "{not-json");
  store.set("outcode-workbench-layout-v1", "{not-json");
  assert.deepEqual(loadEditorPreferences(fakeStorage), DEFAULT_EDITOR_PREFERENCES);
  assert.deepEqual(loadWorkbenchLayout(fakeStorage), DEFAULT_WORKBENCH_LAYOUT);

  // Storage throwing errors never crashes.
  const brokenStorage = {
    getItem() {
      throw new Error("denied");
    },
    setItem() {
      throw new Error("quota");
    },
  };
  assert.deepEqual(loadEditorPreferences(brokenStorage), DEFAULT_EDITOR_PREFERENCES);
  assert.deepEqual(loadWorkbenchLayout(brokenStorage), DEFAULT_WORKBENCH_LAYOUT);
  assert.doesNotThrow(() => saveEditorPreferences(custom, brokenStorage));
  assert.doesNotThrow(() => saveWorkbenchLayout(customLayout, brokenStorage));
});

test("practice library filtering, curriculum recommendations, and safe markdown parsing work accurately without HTML injection", () => {
  const problems = [
    {
      id: "1",
      slug: "pair-signal",
      title: "Pair Signal",
      difficulty: "easy",
      concepts: ["Arrays", "Hash Maps"],
      topics: [
        { slug: "arrays", name: "Arrays" },
        { slug: "hashing-maps", name: "Hashing & Maps" },
      ],
      supportedLanguages: ["python", "cpp", "javascript"],
      placements: [
        {
          trackSlug: "cc103",
          trackCode: "CC103",
          trackTitle: "Data Structures & Algorithms",
          moduleSlug: "cc103-sort-hash",
          moduleTitle: "Sorting & Hashing",
          orderIndex: 1,
          isPrimary: true,
        },
        {
          trackSlug: "cc102",
          trackCode: "CC102",
          trackTitle: "Advanced Computer Programming",
          moduleSlug: "cc102-collections",
          moduleTitle: "Collections",
          orderIndex: 4,
          isPrimary: false,
        },
      ],
      prerequisites: [],
      learningObjectives: ["Use a hash map."],
      conceptPracticeNote: null,
      activeVersion: 1,
      publicTestCount: 3,
      hiddenTestCount: 5,
      completionStatus: "solved",
      submissionCount: 2,
    },
    {
      id: "2",
      slug: "range-reverse-ops",
      title: "Range Reverse Ops",
      difficulty: "medium",
      concepts: ["Pointers & References", "Arrays"],
      topics: [
        { slug: "pointers-references", name: "Pointers & References" },
        { slug: "arrays", name: "Arrays" },
      ],
      supportedLanguages: ["cpp"],
      placements: [
        {
          trackSlug: "cc102",
          trackCode: "CC102",
          trackTitle: "Advanced Computer Programming",
          moduleSlug: "cc102-pointers-structs",
          moduleTitle: "C++ Pointers & Structs",
          orderIndex: 1,
          isPrimary: true,
        },
      ],
      prerequisites: [{ slug: "pair-signal", title: "Pair Signal" }],
      learningObjectives: ["Practice C++ iterators."],
      conceptPracticeNote: "Standard I/O grading checks output only.",
      activeVersion: 1,
      publicTestCount: 2,
      hiddenTestCount: 5,
      completionStatus: "simulated_accepted",
      submissionCount: 1,
    },
    {
      id: "3",
      slug: "deploy-windows",
      title: "Deploy Windows",
      difficulty: "medium",
      concepts: ["Sorting", "Intervals"],
      topics: [{ slug: "sorting", name: "Sorting" }],
      supportedLanguages: ["python", "cpp", "javascript"],
      placements: [
        {
          trackSlug: "cc103",
          trackCode: "CC103",
          trackTitle: "Data Structures & Algorithms",
          moduleSlug: "cc103-sort-hash",
          moduleTitle: "Sorting & Hashing",
          orderIndex: 2,
          isPrimary: true,
        },
      ],
      prerequisites: [{ slug: "range-reverse-ops", title: "Range Reverse Ops" }],
      learningObjectives: ["Sort and merge intervals."],
      conceptPracticeNote: null,
      activeVersion: 1,
      publicTestCount: 3,
      hiddenTestCount: 5,
      completionStatus: "unstarted",
      submissionCount: 0,
    },
  ];

  assert.deepEqual(collectAvailableConcepts(problems), [
    "Arrays",
    "Hash Maps",
    "Intervals",
    "Pointers & References",
    "Sorting",
  ]);

  assert.deepEqual(
    filterPracticeProblems(problems, {
      query: "cc102",
      difficulty: "all",
      track: "all",
      topic: "all",
      language: "all",
      status: "all",
    }).map((p) => p.slug),
    ["pair-signal", "range-reverse-ops"],
  );
  assert.deepEqual(
    filterPracticeProblems(problems, {
      query: "",
      difficulty: "medium",
      track: "cc103",
      topic: "sorting",
      language: "javascript",
      status: "unstarted",
    }).map((p) => p.slug),
    ["deploy-windows"],
  );
  // Language filter isolates C++-only problems vs Python-supported problems accurately.
  assert.deepEqual(
    filterPracticeProblems(problems, {
      query: "",
      difficulty: "all",
      track: "cc102",
      topic: "all",
      language: "python",
      status: "all",
    }).map((p) => p.slug),
    ["pair-signal"],
  );
  assert.deepEqual(
    filterPracticeProblems(problems, {
      query: "",
      difficulty: "all",
      track: "all",
      topic: "all",
      language: "all",
      status: "solved",
    }).map((p) => p.slug),
    ["pair-signal"],
  );

  // Prerequisite-based recommendations skip solved problems, ignore upcoming tracks,
  // prioritize problems with solved prerequisites, and still include remaining problems as fallback.
  const tracks = [
    {
      id: "t0",
      slug: "cc100",
      code: "CC100",
      title: "Web Fundamentals",
      subtitle: "Upcoming",
      description: "",
      orderIndex: 0,
      targetProblemCount: 30,
      status: "upcoming",
      curriculumNote: null,
      totalProblems: 0,
      solvedCount: 0,
      simulatedCount: 0,
      attemptedCount: 0,
      modules: [],
    },
    {
      id: "t2",
      slug: "cc102",
      code: "CC102",
      title: "Advanced Programming",
      subtitle: "",
      description: "",
      orderIndex: 2,
      targetProblemCount: 70,
      status: "active",
      curriculumNote: null,
      totalProblems: 2,
      solvedCount: 1,
      simulatedCount: 1,
      attemptedCount: 0,
      modules: [
        {
          id: "m1",
          slug: "m1",
          title: "M1",
          description: "",
          orderIndex: 0,
          problemSlugs: ["pair-signal", "range-reverse-ops"],
          totalProblems: 2,
          solvedCount: 1,
          simulatedCount: 1,
          attemptedCount: 0,
        },
      ],
    },
    {
      id: "t3",
      slug: "cc103",
      code: "CC103",
      title: "DSA",
      subtitle: "",
      description: "",
      orderIndex: 3,
      targetProblemCount: 90,
      status: "active",
      curriculumNote: null,
      totalProblems: 2,
      solvedCount: 1,
      simulatedCount: 0,
      attemptedCount: 0,
      modules: [
        {
          id: "m2",
          slug: "m2",
          title: "M2",
          description: "",
          orderIndex: 0,
          problemSlugs: ["deploy-windows"],
          totalProblems: 1,
          solvedCount: 0,
          simulatedCount: 0,
          attemptedCount: 0,
        },
      ],
    },
  ];
  assert.deepEqual(computeRecommendedNextSlugs(problems, tracks, 4), [
    "range-reverse-ops",
    "deploy-windows",
  ]);

  // Contextual topic helper returns only topics relevant to the selected lesson (or full track when "all").
  const bySlug = new Map(problems.map((p) => [p.slug, p]));
  const multiLessonTrack = {
    ...tracks[1],
    modules: [
      {
        id: "m-a",
        slug: "lesson-a",
        title: "Lesson 1",
        description: "",
        orderIndex: 0,
        problemSlugs: ["pair-signal"],
        totalProblems: 1,
        solvedCount: 1,
        simulatedCount: 0,
        attemptedCount: 0,
      },
      {
        id: "m-b",
        slug: "lesson-b",
        title: "Lesson 2",
        description: "",
        orderIndex: 1,
        problemSlugs: ["range-reverse-ops"],
        totalProblems: 1,
        solvedCount: 0,
        simulatedCount: 1,
        attemptedCount: 0,
      },
    ],
  };
  assert.deepEqual(
    collectContextualTrackTopics(multiLessonTrack, "all", bySlug).map((t) => t.slug),
    ["arrays", "hashing-maps", "pointers-references"],
  );
  assert.deepEqual(
    collectContextualTrackTopics(multiLessonTrack, "lesson-a", bySlug).map((t) => t.slug),
    ["arrays", "hashing-maps"],
  );
  assert.deepEqual(
    collectContextualTrackTopics(multiLessonTrack, "lesson-b", bySlug).map((t) => t.slug),
    ["pointers-references", "arrays"],
  );

  const blocks = parseProblemMarkdown(
    "Given `n` **nodes** and `a ** b`.\n\n### Input\n- Line 1: **exact** `n` and `m`.\n- Line 2: <script>alert(1)</script>",
  );
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].type, "paragraph");
  assert.deepEqual(blocks[0].tokens, [
    { type: "text", value: "Given " },
    { type: "code", value: "n" },
    { type: "text", value: " " },
    { type: "strong", value: "nodes" },
    { type: "text", value: " and " },
    { type: "code", value: "a ** b" },
    { type: "text", value: "." },
  ]);
  assert.equal(blocks[1].type, "heading");
  assert.equal(blocks[1].text, "Input");
  assert.equal(blocks[2].type, "list");
  assert.equal(blocks[2].items.length, 2);
});
