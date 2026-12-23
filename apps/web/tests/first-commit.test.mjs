import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

// Next handles the server-only marker in the app build. Node tests run this module on the server.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only")
      return { url: "data:text/javascript,export{}", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const { bank, slots, selectAssessment } = await import("../src/lib/first-commit/bank.ts");
const { competencies } = await import("../src/config/first-commit.ts");

const expectedCompetencies = { fundamentals: 3, output: 3, bugs: 2, logic: 2 };
const expectedDifficulties = { easy: 3, medium: 4, hard: 3 };
const expectedSlots = {
  fundamentals: { easy: 2, medium: 1, hard: 0 },
  output: { easy: 1, medium: 1, hard: 1 },
  bugs: { easy: 0, medium: 1, hard: 1 },
  logic: { easy: 0, medium: 1, hard: 1 },
};

test("question metadata, distinct options, answer key and slot coverage", () => {
  assert.ok(bank.length >= 20);
  assert.equal(new Set(bank.map((q) => q.id)).size, bank.length);
  for (const q of bank) {
    for (const field of [
      "id",
      "competency",
      "difficulty",
      "bloom",
      "objective",
      "language",
      "statement",
      "explanation",
    ]) {
      assert.ok(typeof q[field] === "string" && q[field].trim());
    }
    assert.ok(["remember", "understand", "apply", "analyze", "evaluate"].includes(q.bloom));
    assert.equal(q.choices.length, 4);
    assert.ok(q.choices.every((choice) => typeof choice === "string" && choice.trim()));
    assert.equal(new Set(q.choices.map((choice) => choice.trim().toLowerCase())).size, 4);
    assert.ok(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < 4);
    assert.ok(q.choices[q.correct]);
    assert.ok(
      slots.some((slot) => slot.competency === q.competency && slot.difficulty === q.difficulty),
    );
  }
  for (const slot of slots) {
    assert.ok(
      bank.filter((q) => q.competency === slot.competency && q.difficulty === slot.difficulty)
        .length >=
        2 * slot.count,
    );
  }
});

test("assessment blueprint matches the independent Phase 03B requirements", () => {
  for (const [competency, difficulties] of Object.entries(expectedSlots)) {
    assert.equal(competencies[competency].count, expectedCompetencies[competency]);
    for (const [difficulty, count] of Object.entries(difficulties)) {
      assert.equal(
        slots
          .filter((slot) => slot.competency === competency && slot.difficulty === difficulty)
          .reduce((total, slot) => total + slot.count, 0),
        count,
      );
    }
  }
  assert.deepEqual(
    Object.values(competencies).map((item) => item.weight),
    [20, 25, 25, 30],
  );
});

test("generated forms preserve exact distributions and expose only rendering data", () => {
  for (const language of [
    undefined,
    "javascript",
    "cpp",
    "python",
    "typescript",
    "java",
    "csharp",
    "other",
  ]) {
    for (let i = 0; i < 40; i++) {
      const form = selectAssessment(language);
      assert.equal(form.length, 10);
      assert.equal(new Set(form.map((q) => q.id)).size, 10);
      const originals = form.map((q) => bank.find((b) => b.id === q.id));
      for (const [competency, count] of Object.entries(expectedCompetencies)) {
        assert.equal(originals.filter((q) => q.competency === competency).length, count);
      }
      for (const [difficulty, count] of Object.entries(expectedDifficulties)) {
        assert.equal(originals.filter((q) => q.difficulty === difficulty).length, count);
      }
      for (const slot of slots) {
        assert.equal(
          originals.filter(
            (q) => q.competency === slot.competency && q.difficulty === slot.difficulty,
          ).length,
          slot.count,
        );
      }
      for (const q of form) {
        const original = bank.find((b) => b.id === q.id);
        assert.deepEqual(Object.keys(q).sort(), ["choices", "code", "id", "language", "statement"]);
        assert.deepEqual(q.choices.map((c) => c.text).sort(), [...original.choices].sort());
        assert.equal(new Set(q.choices.map((choice) => choice.id)).size, 4);
        for (const choice of q.choices) {
          assert.deepEqual(Object.keys(choice).sort(), ["id", "text"]);
          assert.equal(choice.text, original.choices[Number(choice.id)]);
        }
        if (language === "javascript" && original.javascript) {
          assert.equal(q.language, "javascript");
          assert.equal(q.code, original.javascript);
        } else {
          assert.equal(q.language, original.language);
          assert.equal(q.code, original.code);
        }
      }
    }
  }
});

test("JavaScript variants produce the independently traced answer", () => {
  for (const q of bank.filter((item) => item.javascript)) {
    const outputs = [];
    runInNewContext(
      q.javascript,
      { console: { log: (value) => outputs.push(String(value)) } },
      { timeout: 500 },
    );
    assert.deepEqual(outputs, [q.choices[q.correct]]);
  }
});
