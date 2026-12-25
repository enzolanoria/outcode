import type { CuratedProblemDefinition, ProblemCurriculumMapping, ReferenceSolver } from "../types";
import { CC101_LANGS, cc101Starters } from "./helpers";

/**
 * CC101 Lesson 4 — Typecasting (5 problems)
 * Coverage: Explicit and implicit typecasting between int, double, and char.
 * Floating-point test cases use exact binary/decimal quotients so outputs are 100% deterministic
 * across C++, Python, and JavaScript without rounding ambiguity.
 */
export const CC101_LESSON_4_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "ascii-code-bridge",
    title: "ASCII Code Bridge",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Cast a `char` to its integer ASCII code using `static_cast<int>(ch)` or `(int)ch`.",
      "Cast an integer ASCII code back to a `char` using `static_cast<char>(code)`.",
    ],
    conceptPracticeNote:
      "Concept practice: convert between `char` and `int` with explicit typecasting. Standard I/O judging checks outputs only.",
    statementMd: [
      "Every printable ASCII character maps to a numeric code. Given a printable non-whitespace character `ch` and an integer ASCII code `code` (`33 <= code <= 125`):",
      "- Print the integer ASCII value of `ch`.",
      "- Print the character represented by `code`.",
      "- Print the next ASCII character `(char)(code + 1)`.",
      "",
      "### Input",
      "- Line 1: character `ch` and integer `code` separated by a space.",
      "",
      "### Output",
      "- Print `<asciiOfCh> <charOfCode> <nextChar>` separated by spaces.",
      "",
      "### Example Explanation",
      "- `'A'` has ASCII code `65`; code `97` is `'a'`, and `98` is `'b'` -> `65 a b`.",
    ].join("\n"),
    constraintsMd: [
      "- `ch` is a printable non-whitespace ASCII character (`33..126`).",
      "- `33 <= code <= 125`",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Cast ch to int and cast code / code + 1 to char",
      defaultOutput: "65 a b",
    }),
    testCases: [
      { input: "A 97\n", expectedOutput: "65 a b\n", isHidden: false },
      { input: "0 65\n", expectedOutput: "48 A B\n", isHidden: false },
      { input: "z 48\n", expectedOutput: "122 0 1\n", isHidden: true },
      { input: "! 33\n", expectedOutput: '33 ! "\n', isHidden: true },
      { input: "~ 125\n", expectedOutput: "126 } ~\n", isHidden: true },
      { input: "M 90\n", expectedOutput: "77 Z [\n", isHidden: true },
      { input: "9 57\n", expectedOutput: "57 9 :\n", isHidden: true },
    ],
  },
  {
    slug: "exact-quiz-average",
    title: "Exact Quiz Average",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Contrast integer division (`sum / 4`) with typecast floating-point division (`static_cast<double>(sum) / 4`).",
      "Format fixed 2-decimal output cleanly with `<iomanip>` (`fixed << setprecision(2)`).",
    ],
    conceptPracticeNote:
      "Concept practice: cast `sum` to `double` before dividing by `4` to avoid integer truncation. Standard I/O judging checks outputs only.",
    statementMd: [
      "A student completes 4 integer quizzes with scores `q1`, `q2`, `q3`, and `q4`.",
      "",
      "Compute both:",
      "- `intAvg`: the integer-truncated average `(q1 + q2 + q3 + q4) / 4`",
      "- `exactAvg`: the floating-point average `static_cast<double>(q1 + q2 + q3 + q4) / 4` printed with exactly 2 decimal places.",
      "",
      "### Input",
      "- Line 1: four space-separated non-negative integers `q1 q2 q3 q4`.",
      "",
      "### Output",
      "- Print `intAvg exactAvg` separated by a single space.",
      "",
      "### Example Explanation",
      "- For `80 85 90 92`, sum is `347`: integer average is `86`, exact average is `86.75`.",
    ].join("\n"),
    constraintsMd: ["- `0 <= q1, q2, q3, q4 <= 100`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "iomanip"],
      hint: "Compute integer average and double average (fixed, 2 decimals)",
      defaultOutput: "0 0.00",
    }),
    testCases: [
      { input: "80 85 90 92\n", expectedOutput: "86 86.75\n", isHidden: false },
      { input: "100 100 100 100\n", expectedOutput: "100 100.00\n", isHidden: false },
      { input: "0 0 0 1\n", expectedOutput: "0 0.25\n", isHidden: true },
      { input: "75 75 76 76\n", expectedOutput: "75 75.50\n", isHidden: true },
      { input: "0 0 0 0\n", expectedOutput: "0 0.00\n", isHidden: true },
      { input: "91 88 94 90\n", expectedOutput: "90 90.75\n", isHidden: true },
      { input: "50 60 70 81\n", expectedOutput: "65 65.25\n", isHidden: true },
    ],
  },
  {
    slug: "price-whole-and-cents",
    title: "Price Whole and Cents",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Cast a `double` value to `int` to truncate its fractional part cleanly.",
      "Subtract the truncated whole part from the original decimal value to inspect the remainder.",
    ],
    conceptPracticeNote:
      "Concept practice: extract the whole pesos with `static_cast<int>(price)` and compute the centavos from `price - whole`. Standard I/O judging checks outputs only.",
    statementMd: [
      "A vending machine records prices as exact quarter-peso decimals (ending in `.00`, `.25`, `.50`, or `.75`).",
      "",
      "Read a non-negative `double` value `price` and split it using typecasting into:",
      "- `whole = static_cast<int>(price)`",
      "- `cents = static_cast<int>((price - whole) * 100)`",
      "",
      "### Input",
      "- Line 1: a non-negative decimal number `price` ending in `.00`, `.25`, `.50`, or `.75`.",
      "",
      "### Output",
      "- Print two space-separated integers: `whole cents`.",
      "",
      "### Example Explanation",
      "- For `49.75`, casting to `int` yields `49`, and `(49.75 - 49) * 100` yields `75` -> `49 75`.",
    ].join("\n"),
    constraintsMd: [
      "- `0.00 <= price <= 10000.00`",
      "- Fractional part is always `.00`, `.25`, `.50`, or `.75` (exact in binary floating-point).",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Cast price to int for whole pesos and extract cents",
      defaultOutput: "0 0",
    }),
    testCases: [
      { input: "49.75\n", expectedOutput: "49 75\n", isHidden: false },
      { input: "12.50\n", expectedOutput: "12 50\n", isHidden: false },
      { input: "0.25\n", expectedOutput: "0 25\n", isHidden: true },
      { input: "0.00\n", expectedOutput: "0 0\n", isHidden: true },
      { input: "100.00\n", expectedOutput: "100 0\n", isHidden: true },
      { input: "9999.75\n", expectedOutput: "9999 75\n", isHidden: true },
      { input: "7.25\n", expectedOutput: "7 25\n", isHidden: true },
    ],
  },
  {
    slug: "ratio-split-preview",
    title: "Ratio Split Preview",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Promote integer operands to `double` before division to compute exact percentages.",
      "Compare integer division, modulo, and floating-point ratio outputs side by side.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given two integers `scored` and `total` (where `total` is always a factor of `100` or `200`, so the percentage is exact to 2 decimal places), compute:",
      "- `wholePct = (scored * 100) / total` (integer division)",
      "- `exactPct = (static_cast<double>(scored) * 100.0) / total` formatted to 2 decimal places.",
      "",
      "### Input",
      "- Line 1: two space-separated integers `scored total`.",
      "",
      "### Output",
      "- Print `wholePct exactPct` separated by a single space.",
      "",
      "### Example Explanation",
      "- For `3 8`: integer percentage is `300 / 8 = 37`, while floating-point percentage is `37.50`.",
    ].join("\n"),
    constraintsMd: [
      "- `0 <= scored <= total`",
      "- `total` is in `{2, 4, 5, 8, 10, 20, 25, 40, 50, 100, 200}`.",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "iomanip"],
      hint: "Print integer percentage and 2-decimal double percentage",
      defaultOutput: "0 0.00",
    }),
    testCases: [
      { input: "3 8\n", expectedOutput: "37 37.50\n", isHidden: false },
      { input: "19 40\n", expectedOutput: "47 47.50\n", isHidden: false },
      { input: "0 25\n", expectedOutput: "0 0.00\n", isHidden: true },
      { input: "50 50\n", expectedOutput: "100 100.00\n", isHidden: true },
      { input: "1 8\n", expectedOutput: "12 12.50\n", isHidden: true },
      { input: "7 40\n", expectedOutput: "17 17.50\n", isHidden: true },
      { input: "135 200\n", expectedOutput: "67 67.50\n", isHidden: true },
    ],
  },
  {
    slug: "letter-alphabet-shift",
    title: "Letter Alphabet Shift",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Perform arithmetic on `char` offsets and cast the result cleanly back to `char`.",
      "Wrap alphabet positions cleanly within `A-Z` using modulo 26.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an uppercase English letter `ch` (`A..Z`) and a non-negative shift `k`:",
      "- Compute its 1-based alphabet position (`A` -> `1`, `B` -> `2`, ..., `Z` -> `26`).",
      "- Shift `ch` forward by `k` positions wrapping around from `Z` back to `A`, and cast the shifted code back to `char`.",
      "",
      "### Input",
      "- Line 1: uppercase letter `ch` and integer `k` separated by a space.",
      "",
      "### Output",
      "- Print `position shiftedLetter` separated by a single space.",
      "",
      "### Example Explanation",
      "- `'Y'` is letter `25`; shifting forward by `3` wraps around `'Z'` to `'B'` -> `25 B`.",
    ].join("\n"),
    constraintsMd: ["- `ch` is an uppercase letter `A-Z`.", "- `0 <= k <= 1000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Compute 1-based alphabet position and wrapped shifted uppercase char",
      defaultOutput: "1 A",
    }),
    testCases: [
      { input: "Y 3\n", expectedOutput: "25 B\n", isHidden: false },
      { input: "A 0\n", expectedOutput: "1 A\n", isHidden: false },
      { input: "Z 1\n", expectedOutput: "26 A\n", isHidden: true },
      { input: "C 26\n", expectedOutput: "3 C\n", isHidden: true },
      { input: "M 13\n", expectedOutput: "13 Z\n", isHidden: true },
      { input: "A 1000\n", expectedOutput: "1 M\n", isHidden: true },
      { input: "Z 25\n", expectedOutput: "26 Y\n", isHidden: true },
    ],
  },
];

export const CC101_LESSON_4_SOLVERS: Record<string, ReferenceSolver> = {
  "ascii-code-bridge"(input) {
    const [ch, codeStr] = input.trim().split(/\s+/);
    const code = Number(codeStr);
    return `${ch.charCodeAt(0)} ${String.fromCharCode(code)} ${String.fromCharCode(code + 1)}`;
  },
  "exact-quiz-average"(input) {
    const nums = input.trim().split(/\s+/).map(Number);
    const sum = nums[0] + nums[1] + nums[2] + nums[3];
    const intAvg = Math.floor(sum / 4);
    const exactAvg = (sum / 4).toFixed(2);
    return `${intAvg} ${exactAvg}`;
  },
  "price-whole-and-cents"(input) {
    const val = Number(input.trim());
    const whole = Math.trunc(val);
    const cents = Math.round((val - whole) * 100);
    return `${whole} ${cents}`;
  },
  "ratio-split-preview"(input) {
    const [scored, total] = input.trim().split(/\s+/).map(Number);
    const wholePct = Math.floor((scored * 100) / total);
    const exactPct = ((scored * 100) / total).toFixed(2);
    return `${wholePct} ${exactPct}`;
  },
  "letter-alphabet-shift"(input) {
    const [ch, kStr] = input.trim().split(/\s+/);
    const offset = ch.charCodeAt(0) - 65;
    const k = Number(kStr);
    const shifted = String.fromCharCode(65 + ((offset + k) % 26));
    return `${offset + 1} ${shifted}`;
  },
};

export const CC101_LESSON_4_MAPPINGS: readonly ProblemCurriculumMapping[] = [
  {
    slug: "ascii-code-bridge",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-typecasting", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["cc101-typecasting"],
    prerequisiteSlugs: ["word-endpoints-badge"],
  },
  {
    slug: "exact-quiz-average",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-typecasting", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["cc101-typecasting"],
    prerequisiteSlugs: ["receipt-discount-split"],
  },
  {
    slug: "price-whole-and-cents",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-typecasting", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["cc101-typecasting"],
    prerequisiteSlugs: ["exact-quiz-average"],
  },
  {
    slug: "ratio-split-preview",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-typecasting", orderIndex: 3, isPrimary: true },
    ],
    topicSlugs: ["cc101-typecasting"],
    prerequisiteSlugs: ["exact-quiz-average"],
  },
  {
    slug: "letter-alphabet-shift",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-typecasting", orderIndex: 4, isPrimary: true },
    ],
    topicSlugs: ["cc101-typecasting"],
    prerequisiteSlugs: ["ascii-code-bridge"],
  },
];
