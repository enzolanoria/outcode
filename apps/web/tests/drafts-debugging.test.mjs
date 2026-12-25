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
  buildLocalDraftKey,
  clearAllLocalDrafts,
  purgeOtherUsersLocalDrafts,
  readLocalDraft,
  reconcileCrossTabDraft,
  reconcileInitialDraft,
  removeLocalDraft,
  writeLocalDraft,
} = await import("../src/lib/execution/draft-storage.ts");

const { extractSubmissionDiagnostics, parseExecutionDiagnostics } =
  await import("../src/lib/execution/diagnostics.ts");

const { computeOutputDiff, visualizeWhitespace } =
  await import("../src/lib/execution/output-diff.ts");

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    _map: map,
  };
}

test("local draft storage namespaces per user/scope/problem/language, handles quota failures, and enforces shared-browser privacy", () => {
  const storage = createMemoryStorage();
  storage.setItem("outcode-theme", "dark");

  const rec = {
    userId: "alice",
    problemSlug: "pair-signal",
    scopeKey: "practice",
    language: "python",
    sourceCode: "print('alice')",
    baseRevision: 1,
    updatedAtMs: 1_700_000_000_000,
    pendingSync: false,
  };
  assert.deepEqual(writeLocalDraft(rec, storage), { ok: true });

  const readBack = readLocalDraft("alice", "practice", "pair-signal", "python", storage);
  assert.equal(readBack.ok, true);
  assert.deepEqual(readBack.draft, rec);

  // Other user cannot read Alice's draft key.
  const bobRead = readLocalDraft("bob", "practice", "pair-signal", "python", storage);
  assert.equal(bobRead.ok, true);
  assert.equal(bobRead.draft, null);

  // Corrupt JSON fails safely to null without throwing.
  const key = buildLocalDraftKey("alice", "practice", "pair-signal", "cpp");
  storage.setItem(key, "{broken-json");
  assert.deepEqual(readLocalDraft("alice", "practice", "pair-signal", "cpp", storage), {
    ok: true,
    draft: null,
  });

  // Purging other users' drafts when Bob signs in deletes Alice's drafts while preserving theme preference.
  writeLocalDraft(
    { ...rec, userId: "bob", sourceCode: "print('bob')", language: "python" },
    storage,
  );
  const purged = purgeOtherUsersLocalDrafts("bob", storage);
  assert.equal(purged, 2); // alice python + corrupt alice cpp
  assert.equal(readLocalDraft("alice", "practice", "pair-signal", "python", storage).draft, null);
  assert.equal(
    readLocalDraft("bob", "practice", "pair-signal", "python", storage).draft?.sourceCode,
    "print('bob')",
  );
  assert.equal(storage.getItem("outcode-theme"), "dark");

  // Sign-out clears all Outcode drafts while keeping unrelated theme key intact.
  const cleared = clearAllLocalDrafts(storage);
  assert.equal(cleared, 1);
  assert.equal(readLocalDraft("bob", "practice", "pair-signal", "python", storage).draft, null);
  assert.equal(storage.getItem("outcode-theme"), "dark");

  // QuotaExceededError and blocked storage are handled gracefully.
  const quotaStorage = {
    ...createMemoryStorage(),
    setItem() {
      const err = new Error("quota");
      err.name = "QuotaExceededError";
      throw err;
    },
  };
  assert.deepEqual(writeLocalDraft(rec, quotaStorage), { ok: false, reason: "quota_exceeded" });
  assert.deepEqual(readLocalDraft("alice", "practice", "pair-signal", "python", null), {
    ok: false,
    reason: "storage_unavailable",
  });
  assert.doesNotThrow(() =>
    removeLocalDraft("alice", "practice", "pair-signal", "python", quotaStorage),
  );
});

test("initial and cross-tab draft reconciliation handles offline recovery, clean adoption, and revision conflicts", () => {
  const starter = "print('starter')";
  const serverV2 = {
    id: "d1",
    problemId: "p1",
    problemSlug: "pair-signal",
    matchId: null,
    scopeKey: "practice",
    language: "python",
    sourceCode: "print('server-v2')",
    revision: 2,
    updatedAt: "2026-12-24T12:00:00.000Z",
  };

  // Offline local edit based on server rev 2 -> restores local and marks for fast-forward sync.
  const offlineFastForward = reconcileInitialDraft({
    language: "python",
    starterCode: starter,
    serverDraft: serverV2,
    localDraft: {
      userId: "alice",
      problemSlug: "pair-signal",
      scopeKey: "practice",
      language: "python",
      sourceCode: "print('offline-edit')",
      baseRevision: 2,
      updatedAtMs: 1_700_000_005_000,
      pendingSync: true,
    },
    isOnline: false,
  });
  assert.equal(offlineFastForward.code, "print('offline-edit')");
  assert.equal(offlineFastForward.saveStatus, "offline");
  assert.equal(offlineFastForward.needsServerSync, true);
  assert.equal(offlineFastForward.conflict, null);

  // Offline local edit based on stale rev 1 while server advanced to rev 2 -> explicit conflict, no silent clobber!
  const diverged = reconcileInitialDraft({
    language: "python",
    starterCode: starter,
    serverDraft: serverV2,
    localDraft: {
      userId: "alice",
      problemSlug: "pair-signal",
      scopeKey: "practice",
      language: "python",
      sourceCode: "print('local-from-rev1')",
      baseRevision: 1,
      updatedAtMs: 1_700_000_005_000,
      pendingSync: true,
    },
    isOnline: true,
  });
  assert.equal(diverged.saveStatus, "conflict");
  assert.equal(diverged.needsServerSync, false);
  assert.equal(diverged.code, "print('local-from-rev1')");
  assert.equal(diverged.conflict?.serverCode, "print('server-v2')");
  assert.equal(diverged.conflict?.serverRevision, 2);

  // Server draft reset in another tab while local had pending edits from rev 1 -> conflict instead of silent loss.
  const resetElsewhere = reconcileInitialDraft({
    language: "python",
    starterCode: starter,
    serverDraft: null,
    localDraft: {
      userId: "alice",
      problemSlug: "pair-signal",
      scopeKey: "practice",
      language: "python",
      sourceCode: "print('unsynced')",
      baseRevision: 1,
      updatedAtMs: 1_700_000_005_000,
      pendingSync: true,
    },
    isOnline: true,
  });
  assert.equal(resetElsewhere.saveStatus, "conflict");
  assert.equal(resetElsewhere.conflict?.serverCode, starter);
  assert.equal(resetElsewhere.conflict?.serverRevision, null);

  // Cross-tab event: idle tab smoothly adopts saved remote update; dirty tab surfaces cross-tab conflict.
  const incomingSaved = {
    userId: "alice",
    problemSlug: "pair-signal",
    scopeKey: "practice",
    language: "python",
    sourceCode: "print('tab-b-v3')",
    baseRevision: 3,
    updatedAtMs: 1_700_000_010_000,
    pendingSync: false,
  };
  const idleAdopt = reconcileCrossTabDraft({
    language: "python",
    starterCode: starter,
    currentCode: "print('server-v2')",
    currentPendingSync: false,
    incoming: incomingSaved,
  });
  assert.equal(idleAdopt.kind, "apply_remote");
  assert.equal(idleAdopt.code, "print('tab-b-v3')");
  assert.equal(idleAdopt.serverRevision, 3);

  const dirtyConflict = reconcileCrossTabDraft({
    language: "python",
    starterCode: starter,
    currentCode: "print('tab-a-unsaved')",
    currentPendingSync: true,
    incoming: incomingSaved,
  });
  assert.equal(dirtyConflict.kind, "conflict");
  assert.equal(dirtyConflict.conflict.reason, "cross_tab_conflict");
  assert.equal(dirtyConflict.conflict.serverRevision, 3);
});

test("compiler and runtime diagnostics parser extracts C++, Python, and JavaScript locations without hidden-test leakage", () => {
  const cppDiags = parseExecutionDiagnostics(
    "cpp",
    [
      "main.cpp:14:9: warning: unused variable 'x' [-Wunused-variable]",
      "main.cpp:18:22: error: expected ';' before 'return'",
    ].join("\n"),
    "compiler",
  );
  assert.equal(cppDiags.length, 2);
  assert.equal(cppDiags[0].line, 14);
  assert.equal(cppDiags[0].column, 9);
  assert.equal(cppDiags[0].severity, "warning");
  assert.equal(cppDiags[1].line, 18);
  assert.equal(cppDiags[1].column, 22);
  assert.equal(cppDiags[1].severity, "error");

  const pyDiags = parseExecutionDiagnostics(
    "python",
    [
      '  File "main.py", line 7',
      "    if x == 1",
      "             ^",
      "SyntaxError: expected ':'",
    ].join("\n"),
    "runtime",
    "Sample Case 1",
  );
  assert.equal(pyDiags.length, 1);
  assert.equal(pyDiags[0].line, 7);
  assert.equal(pyDiags[0].column, 10);
  assert.match(pyDiags[0].message, /SyntaxError/);

  const jsDiags = parseExecutionDiagnostics(
    "javascript",
    [
      "/box/main.js:12",
      "console.log(missingVar);",
      "            ^",
      "ReferenceError: missingVar is not defined",
      "    at solve (/box/main.js:12:13)",
    ].join("\n"),
    "runtime",
    "Sample Case 2",
  );
  assert.ok(jsDiags.length >= 1);
  assert.equal(jsDiags[0].line, 12);
  assert.equal(jsDiags[0].column, 13);
  assert.match(jsDiags[0].message, /ReferenceError/);

  // Language mismatch returns zero markers so Python diagnostics never annotate a C++ buffer.
  const fakeSub = {
    id: "sub-1",
    problemId: "p-1",
    problemSlug: "pair-signal",
    problemTitle: "Pair Signal",
    problemVersion: 1,
    kind: "run",
    language: "cpp",
    sourceCode: "int main() { return 0 }",
    status: "completed",
    verdict: "compilation_error",
    statusSeq: 1001,
    executionMode: "mock",
    isSimulated: true,
    passedCount: 0,
    totalCount: 3,
    hiddenSummary: { total: 0, passed: 0 },
    runtimeMs: 0,
    memoryKb: 0,
    compileOutput: "main.cpp:1:24: error: expected ';' before '}'",
    customInput: null,
    publicCaseResults: [],
    createdAt: "2026-12-24T12:00:00.000Z",
    completedAt: "2026-12-24T12:00:01.000Z",
  };
  assert.equal(extractSubmissionDiagnostics(fakeSub, "python").length, 0);
  assert.equal(extractSubmissionDiagnostics(fakeSub, "cpp").length, 1);
});

test("output diff engine highlights line-by-line differences, inline spans, and whitespace-only mismatches", () => {
  const exact = computeOutputDiff("0 1\n", "0 1\n");
  assert.equal(exact.isExactRawMatch, true);
  assert.equal(exact.whitespaceOnlyMismatch, false);
  assert.equal(exact.changedLineCount, 0);

  // Leading space differs from normalized expected -> detected as whitespace-only mismatch!
  const wsOnly = computeOutputDiff("YES\n", "  YES\n");
  assert.equal(wsOnly.isExactRawMatch, false);
  assert.equal(wsOnly.isNormalizedMatch, false);
  assert.equal(wsOnly.whitespaceOnlyMismatch, true);
  assert.equal(visualizeWhitespace("  a\tb\r"), "··a→   b␍");

  // Multi-line content diff with changed, missing, and extra lines.
  const multi = computeOutputDiff("1 6\n8 10\n15 18\n", "1 6\n8 11\n15 18\n99 100\n");
  assert.equal(multi.isExactRawMatch, false);
  assert.equal(multi.whitespaceOnlyMismatch, false);
  assert.equal(
    multi.rows.some((r) => r.kind === "changed" && r.expectedText === "8 10"),
    true,
  );
  assert.equal(
    multi.rows.some((r) => r.kind === "extra" && r.actualText === "99 100"),
    true,
  );

  // Large output (> 400 lines) is bounded cleanly without quadratic blowup.
  const bigExp = Array.from({ length: 500 }, (_, i) => `line ${i}`).join("\n");
  const bigAct = Array.from({ length: 500 }, (_, i) => `line ${i + 1}`).join("\n");
  const bigDiff = computeOutputDiff(bigExp, bigAct);
  assert.equal(bigDiff.truncated, true);
  assert.equal(bigDiff.rows.length, 400);
});
