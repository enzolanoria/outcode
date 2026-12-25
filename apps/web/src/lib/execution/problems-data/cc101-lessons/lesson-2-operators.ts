import type { CuratedProblemDefinition, ProblemCurriculumMapping, ReferenceSolver } from "../types";
import { CC101_LANGS, cc101Starters } from "./helpers";

/**
 * CC101 Lesson 2 — Operators (9 problems: 2 audited existing + 7 new)
 * Coverage: Arithmetic Operators, Assignment Operators, Bitwise Operators.
 * Solvable using ONLY Lesson 1 + arithmetic, assignment, and bitwise operators.
 * No conditionals, no loops, no arrays, no built-in math/string functions.
 */
export const CC101_LESSON_2_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "campus-change-counter",
    title: "Campus Change Counter",
    difficulty: "easy",
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Compute exact integer quotients and remainders using `/` and `%`.",
      "Chain arithmetic and assignment updates without floating-point rounding errors.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A university canteen cashier gives change using four coin denominations: `20`, `10`, `5`, and `1` peso coins.",
      "",
      "Given a non-negative integer `change`, compute the count of each coin needed using the largest denominations first, followed by the total number of coins.",
      "",
      "### Input",
      "- Line 1: a single integer `change`.",
      "",
      "### Output",
      "- Print five space-separated integers: `c20 c10 c5 c1 total`.",
      "",
      "### Example Explanation",
      "- For `change = 38`: `1` twenty (`38 - 20 = 18`), `1` ten (`8`), `1` five (`3`), and `3` ones, totaling `6` coins (`1 1 1 3 6`).",
    ].join("\n"),
    constraintsMd: ["- `0 <= change <= 1,000,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Compute counts of 20, 10, 5, 1 coins and total",
      defaultOutput: "0 0 0 0 0",
    }),
    testCases: [
      { input: "38\n", expectedOutput: "1 1 1 3 6\n", isHidden: false },
      { input: "0\n", expectedOutput: "0 0 0 0 0\n", isHidden: false },
      { input: "75\n", expectedOutput: "3 1 1 0 5\n", isHidden: false },
      { input: "1\n", expectedOutput: "0 0 0 1 1\n", isHidden: true },
      { input: "19\n", expectedOutput: "0 1 1 4 6\n", isHidden: true },
      { input: "20\n", expectedOutput: "1 0 0 0 1\n", isHidden: true },
      { input: "99\n", expectedOutput: "4 1 1 4 10\n", isHidden: true },
      { input: "1000000\n", expectedOutput: "50000 0 0 0 50000\n", isHidden: true },
    ],
  },
  {
    slug: "receipt-discount-split",
    title: "Receipt Discount Split",
    difficulty: "easy",
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Compute integer percentage discounts cleanly using 64-bit integer arithmetic (`long long`).",
      "Split totals evenly across a group and track leftover centavos using `/` and `%`.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A study group orders snacks with integer subtotal `subtotal` (in centavos) and receives an integer discount percentage `discountPct` (`0` to `50`).",
      "",
      "The integer discount amount is `floor(subtotal * discountPct / 100)`, so `net = subtotal - discount`. The group of `members` students splits `net` equally using integer division `share = floor(net / members)` with remainder `leftover = net % members`.",
      "",
      "### Input",
      "- Line 1: three space-separated integers `subtotal discountPct members`.",
      "",
      "### Output",
      "- Print three space-separated integers: `net share leftover`.",
      "",
      "### Example Explanation",
      "- For `1000 15 3`: discount is `150`, `net = 850`, `850 / 3 = 283` with remainder `1`, so print `850 283 1`.",
    ].join("\n"),
    constraintsMd: [
      "- `0 <= subtotal <= 10^9`",
      "- `0 <= discountPct <= 50`",
      "- `1 <= members <= 1000`",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Compute net total, equal share, and remainder",
      defaultOutput: "0 0 0",
    }),
    testCases: [
      { input: "1000 15 3\n", expectedOutput: "850 283 1\n", isHidden: false },
      { input: "500 0 5\n", expectedOutput: "500 100 0\n", isHidden: false },
      { input: "999 10 4\n", expectedOutput: "900 225 0\n", isHidden: true },
      { input: "0 50 1\n", expectedOutput: "0 0 0\n", isHidden: true },
      { input: "1000000000 25 7\n", expectedOutput: "750000000 107142857 1\n", isHidden: true },
      { input: "123 33 2\n", expectedOutput: "83 41 1\n", isHidden: true },
      { input: "75 50 10\n", expectedOutput: "38 3 8\n", isHidden: true },
    ],
  },
  {
    slug: "time-seconds-unpacker",
    title: "Time Seconds Unpacker",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Decompose a total duration in seconds into hours, minutes, and remaining seconds.",
      "Apply operator precedence cleanly with integer division and modulo.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A lab timer counts elapsed time as a single non-negative integer `totalSeconds`.",
      "",
      "Convert `totalSeconds` into whole `hours`, remaining `minutes` (`0..59`), and remaining `seconds` (`0..59`).",
      "",
      "### Input",
      "- Line 1: a single integer `totalSeconds`.",
      "",
      "### Output",
      "- Print three space-separated integers: `hours minutes seconds`.",
      "",
      "### Example Explanation",
      "- `3665` seconds = `1` hour (`3600`s), `1` minute (`60`s), and `5` remaining seconds -> `1 1 5`.",
    ].join("\n"),
    constraintsMd: ["- `0 <= totalSeconds <= 1,000,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Convert totalSeconds into hours, minutes, and seconds",
      defaultOutput: "0 0 0",
    }),
    testCases: [
      { input: "3665\n", expectedOutput: "1 1 5\n", isHidden: false },
      { input: "59\n", expectedOutput: "0 0 59\n", isHidden: false },
      { input: "0\n", expectedOutput: "0 0 0\n", isHidden: true },
      { input: "60\n", expectedOutput: "0 1 0\n", isHidden: true },
      { input: "3600\n", expectedOutput: "1 0 0\n", isHidden: true },
      { input: "86399\n", expectedOutput: "23 59 59\n", isHidden: true },
      { input: "1000000\n", expectedOutput: "277 46 40\n", isHidden: true },
    ],
  },
  {
    slug: "border-tile-counter",
    title: "Border Tile Counter",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Translate geometric formulas into clean arithmetic expressions with parentheses.",
      "Use 64-bit integers (`long long`) to prevent multiplication overflow.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A rectangular bulletin board is tiled with a grid of `w` columns by `h` rows (`w >= 2`, `h >= 2`).",
      "",
      "Compute:",
      "- `perimeter = 2 * (w + h)`",
      "- `totalTiles = w * h`",
      "- `borderTiles = w * h - (w - 2) * (h - 2)`",
      "",
      "### Input",
      "- Line 1: two space-separated integers `w h`.",
      "",
      "### Output",
      "- Print three space-separated integers: `perimeter totalTiles borderTiles`.",
      "",
      "### Example Explanation",
      "- For `5 4`: perimeter is `18`, total tiles is `20`, and interior is `3 * 2 = 6`, leaving `14` border tiles.",
    ].join("\n"),
    constraintsMd: ["- `2 <= w, h <= 100,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Compute perimeter, totalTiles, and borderTiles",
      defaultOutput: "0 0 0",
    }),
    testCases: [
      { input: "5 4\n", expectedOutput: "18 20 14\n", isHidden: false },
      { input: "2 2\n", expectedOutput: "8 4 4\n", isHidden: false },
      { input: "3 3\n", expectedOutput: "12 9 8\n", isHidden: true },
      { input: "10 2\n", expectedOutput: "24 20 20\n", isHidden: true },
      { input: "2 15\n", expectedOutput: "34 30 30\n", isHidden: true },
      { input: "100 50\n", expectedOutput: "300 5000 296\n", isHidden: true },
      { input: "100000 100000\n", expectedOutput: "400000 10000000000 399996\n", isHidden: true },
    ],
  },
  {
    slug: "wallet-compound-ledger",
    title: "Wallet Compound Ledger",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Apply compound assignment operators (`+=`, `-=`, `*=`, `/=`) to update a single state variable step by step.",
      "Track intermediate variable values accurately across sequential statements.",
    ],
    conceptPracticeNote:
      "Concept practice: update a single `balance` variable using `+=`, `-=`, `*=`, and `/=`. Standard I/O judging checks printed outputs only.",
    statementMd: [
      "A student tracks a prepaid printing balance `balance` through four sequential adjustments:",
      "- Step 1: add `deposit` (`balance += deposit`)",
      "- Step 2: subtract `fee` (`balance -= fee`)",
      "- Step 3: multiply by `bonus` (`balance *= bonus`)",
      "- Step 4: integer-divide by `divisor` (`balance /= divisor`)",
      "",
      "Print the value of `balance` after each of the four steps on one line separated by spaces.",
      "",
      "### Input",
      "- Line 1: five space-separated integers `balance deposit fee bonus divisor`.",
      "",
      "### Output",
      "- Print four space-separated integers: `afterAdd afterSub afterMul afterDiv`.",
      "",
      "### Example Explanation",
      "- Starting at `100`, `+ 50 -> 150`, `- 30 -> 120`, `* 2 -> 240`, `/ 3 -> 80` -> `150 120 240 80`.",
    ].join("\n"),
    constraintsMd: [
      "- `0 <= balance, deposit, fee <= 100,000`",
      "- `balance + deposit >= fee`",
      "- `1 <= bonus, divisor <= 100`",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Update balance sequentially with +=, -=, *=, /= and print each step",
      defaultOutput: "0 0 0 0",
    }),
    testCases: [
      { input: "100 50 30 2 3\n", expectedOutput: "150 120 240 80\n", isHidden: false },
      { input: "20 5 10 4 3\n", expectedOutput: "25 15 60 20\n", isHidden: false },
      { input: "0 10 10 5 2\n", expectedOutput: "10 0 0 0\n", isHidden: true },
      { input: "50 0 0 1 1\n", expectedOutput: "50 50 50 50\n", isHidden: true },
      { input: "7 8 2 3 4\n", expectedOutput: "15 13 39 9\n", isHidden: true },
      {
        input: "100000 100000 50000 100 7\n",
        expectedOutput: "200000 150000 15000000 2142857\n",
        isHidden: true,
      },
      { input: "45 15 20 3 5\n", expectedOutput: "60 40 120 24\n", isHidden: true },
    ],
  },
  {
    slug: "score-wrap-assignment",
    title: "Score Wrap Assignment",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Combine `+=`, `*=`, and `%=` compound assignment operators in sequence.",
      "Predict how modulo assignment wraps a score into a bounded range `[0, mod - 1]`.",
    ],
    conceptPracticeNote:
      "Concept practice: use `+=`, `*=`, and `%=` on one `points` variable. Standard I/O judging checks outputs only.",
    statementMd: [
      "An arcade scoreboard maintains a non-negative integer `points` and applies three compound updates in order:",
      "- Step 1: `points += addVal`",
      "- Step 2: `points *= scale`",
      "- Step 3: `points %= cap`",
      "",
      "Print the value after Step 2 and the final wrapped value after Step 3.",
      "",
      "### Input",
      "- Line 1: four space-separated integers `points addVal scale cap`.",
      "",
      "### Output",
      "- Print two space-separated integers: `beforeWrap afterWrap`.",
      "",
      "### Example Explanation",
      "- For `12 8 5 60`: `12 + 8 = 20`, `20 * 5 = 100`, `100 % 60 = 40` -> `100 40`.",
    ].join("\n"),
    constraintsMd: [
      "- `0 <= points, addVal <= 1,000,000`",
      "- `1 <= scale <= 1,000`",
      "- `1 <= cap <= 1,000,000`",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Apply +=, *=, and %= to points and print beforeWrap and afterWrap",
      defaultOutput: "0 0",
    }),
    testCases: [
      { input: "12 8 5 60\n", expectedOutput: "100 40\n", isHidden: false },
      { input: "0 15 3 10\n", expectedOutput: "45 5\n", isHidden: false },
      { input: "10 0 1 10\n", expectedOutput: "10 0\n", isHidden: true },
      { input: "5 5 2 100\n", expectedOutput: "20 20\n", isHidden: true },
      { input: "1000000 1000000 1000 997\n", expectedOutput: "2000000000 54\n", isHidden: true },
      { input: "7 3 9 1\n", expectedOutput: "90 0\n", isHidden: true },
      { input: "25 14 4 50\n", expectedOutput: "156 6\n", isHidden: true },
    ],
  },
  {
    slug: "permission-bit-inspector",
    title: "Permission Bit Inspector",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Evaluate bitwise AND (`&`), OR (`|`), and XOR (`^`) on non-negative integers.",
      "Understand how binary bitmasks combine and compare permission flags.",
    ],
    conceptPracticeNote:
      "Concept practice: compute the results directly with bitwise `&`, `|`, and `^`. Standard I/O judging checks outputs only.",
    statementMd: [
      "Two lab access profiles are stored as non-negative integer bitmasks `a` and `b`.",
      "",
      "Compute:",
      "- `common = a & b` (permissions enabled in both profiles)",
      "- `combined = a | b` (permissions enabled in either profile)",
      "- `diff = a ^ b` (permissions enabled in exactly one profile)",
      "",
      "### Input",
      "- Line 1: two space-separated non-negative integers `a b`.",
      "",
      "### Output",
      "- Print three space-separated integers: `common combined diff`.",
      "",
      "### Example Explanation",
      "- `6` (`110_2`) and `3` (`011_2`): `6 & 3 = 2`, `6 | 3 = 7`, `6 ^ 3 = 5`.",
    ].join("\n"),
    constraintsMd: ["- `0 <= a, b <= 1,000,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Print (a & b), (a | b), and (a ^ b)",
      defaultOutput: "0 0 0",
    }),
    testCases: [
      { input: "6 3\n", expectedOutput: "2 7 5\n", isHidden: false },
      { input: "12 10\n", expectedOutput: "8 14 6\n", isHidden: false },
      { input: "0 0\n", expectedOutput: "0 0 0\n", isHidden: true },
      { input: "15 15\n", expectedOutput: "15 15 0\n", isHidden: true },
      { input: "8 7\n", expectedOutput: "0 15 15\n", isHidden: true },
      { input: "255 170\n", expectedOutput: "170 255 85\n", isHidden: true },
      { input: "1000000 524287\n", expectedOutput: "475712 1048575 572863\n", isHidden: true },
    ],
  },
  {
    slug: "bit-shift-scaler",
    title: "Bit Shift Scaler",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Use left shift (`<<`) and right shift (`>>`) operators on non-negative integers.",
      "Relate bit shifting to multiplication and floor division by powers of two.",
    ],
    conceptPracticeNote:
      "Concept practice: use `x << k` and `x >> k` directly. Standard I/O judging checks outputs only.",
    statementMd: [
      "A binary hardware register holds a non-negative integer `x` and receives a shift amount `k`.",
      "",
      "Compute:",
      "- `leftShifted = x << k`",
      "- `rightShifted = x >> k`",
      "",
      "### Input",
      "- Line 1: two space-separated integers `x k`.",
      "",
      "### Output",
      "- Print two space-separated integers: `leftShifted rightShifted`.",
      "",
      "### Example Explanation",
      "- For `x = 12`, `k = 2`: `12 << 2 = 48` and `12 >> 2 = 3`.",
    ].join("\n"),
    constraintsMd: ["- `0 <= x <= 1,000,000`", "- `0 <= k <= 10`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Print (x << k) and (x >> k)",
      defaultOutput: "0 0",
    }),
    testCases: [
      { input: "12 2\n", expectedOutput: "48 3\n", isHidden: false },
      { input: "5 0\n", expectedOutput: "5 5\n", isHidden: false },
      { input: "0 10\n", expectedOutput: "0 0\n", isHidden: true },
      { input: "1 10\n", expectedOutput: "1024 0\n", isHidden: true },
      { input: "255 4\n", expectedOutput: "4080 15\n", isHidden: true },
      { input: "1024 10\n", expectedOutput: "1048576 1\n", isHidden: true },
      { input: "1000000 10\n", expectedOutput: "1024000000 976\n", isHidden: true },
    ],
  },
  {
    slug: "flag-bit-editor",
    title: "Flag Bit Editor",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Combine bitwise shift (`<<`, `>>`), NOT (`~`), AND (`&`), OR (`|`), and XOR (`^`) on a single bit position.",
      "Inspect, set, clear, and toggle individual flags without needing conditionals.",
    ],
    conceptPracticeNote:
      "Concept practice: compute bit extraction, set, clear, and toggle with bitwise operators (`&`, `|`, `^`, `~`, `<<`, `>>`). Standard I/O judging checks outputs only.",
    statementMd: [
      "Given a non-negative integer `mask` and a 0-based bit index `k` (`0 <= k <= 20`), perform four independent bit operations on `mask`:",
      "- `bit`: the value (`0` or `1`) of bit `k`, computed as `(mask >> k) & 1`",
      "- `withSet`: `mask` with bit `k` forced to `1` (`mask | (1 << k)`)",
      "- `withClear`: `mask` with bit `k` forced to `0` (`mask & ~(1 << k)`)",
      "- `withToggle`: `mask` with bit `k` flipped (`mask ^ (1 << k)`)",
      "",
      "### Input",
      "- Line 1: two space-separated integers `mask k`.",
      "",
      "### Output",
      "- Print four space-separated integers: `bit withSet withClear withToggle`.",
      "",
      "### Example Explanation",
      "- For `mask = 10` (`1010_2`) and `k = 1`: bit 1 is `1`, setting keeps `10`, clearing produces `8` (`1000_2`), and toggling produces `8`.",
    ].join("\n"),
    constraintsMd: ["- `0 <= mask <= 1,000,000`", "- `0 <= k <= 20`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Print bit k, set bit k, clear bit k, and toggle bit k",
      defaultOutput: "0 0 0 0",
    }),
    testCases: [
      { input: "10 1\n", expectedOutput: "1 10 8 8\n", isHidden: false },
      { input: "10 2\n", expectedOutput: "0 14 10 14\n", isHidden: false },
      { input: "0 0\n", expectedOutput: "0 1 0 1\n", isHidden: true },
      { input: "1 0\n", expectedOutput: "1 1 0 0\n", isHidden: true },
      { input: "15 3\n", expectedOutput: "1 15 7 7\n", isHidden: true },
      { input: "0 20\n", expectedOutput: "0 1048576 0 1048576\n", isHidden: true },
      { input: "1000000 6\n", expectedOutput: "1 1000000 999936 999936\n", isHidden: true },
    ],
  },
];

export const CC101_LESSON_2_SOLVERS: Record<string, ReferenceSolver> = {
  "campus-change-counter"(input) {
    let rem = Number(input.trim());
    const c20 = Math.floor(rem / 20);
    rem %= 20;
    const c10 = Math.floor(rem / 10);
    rem %= 10;
    const c5 = Math.floor(rem / 5);
    rem %= 5;
    const c1 = rem;
    return `${c20} ${c10} ${c5} ${c1} ${c20 + c10 + c5 + c1}`;
  },
  "receipt-discount-split"(input) {
    const [subtotal, discountPct, members] = input.trim().split(/\s+/).map(BigInt);
    const discount = (subtotal * discountPct) / 100n;
    const net = subtotal - discount;
    const share = net / members;
    const leftover = net % members;
    return `${net} ${share} ${leftover}`;
  },
  "time-seconds-unpacker"(input) {
    const s = Number(input.trim());
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return `${h} ${m} ${sec}`;
  },
  "border-tile-counter"(input) {
    const [w, h] = input.trim().split(/\s+/).map(BigInt);
    const perimeter = 2n * (w + h);
    const total = w * h;
    const border = total - (w - 2n) * (h - 2n);
    return `${perimeter} ${total} ${border}`;
  },
  "wallet-compound-ledger"(input) {
    const [b, dep, fee, bonus, div] = input.trim().split(/\s+/).map(BigInt);
    let bal = b;
    bal += dep;
    const s1 = bal;
    bal -= fee;
    const s2 = bal;
    bal *= bonus;
    const s3 = bal;
    bal /= div;
    const s4 = bal;
    return `${s1} ${s2} ${s3} ${s4}`;
  },
  "score-wrap-assignment"(input) {
    const [pts, addVal, scale, cap] = input.trim().split(/\s+/).map(BigInt);
    let p = pts;
    p += addVal;
    p *= scale;
    const beforeWrap = p;
    p %= cap;
    return `${beforeWrap} ${p}`;
  },
  "permission-bit-inspector"(input) {
    const [a, b] = input.trim().split(/\s+/).map(Number);
    return `${a & b} ${a | b} ${a ^ b}`;
  },
  "bit-shift-scaler"(input) {
    const [x, k] = input.trim().split(/\s+/).map(Number);
    return `${x << k} ${x >> k}`;
  },
  "flag-bit-editor"(input) {
    const [mask, k] = input.trim().split(/\s+/).map(Number);
    const bit = (mask >> k) & 1;
    const withSet = mask | (1 << k);
    const withClear = mask & ~(1 << k);
    const withToggle = mask ^ (1 << k);
    return `${bit} ${withSet} ${withClear} ${withToggle}`;
  },
};

export const CC101_LESSON_2_MAPPINGS: readonly ProblemCurriculumMapping[] = [
  {
    slug: "campus-change-counter",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-operators", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["cc101-arithmetic-ops"],
    prerequisiteSlugs: ["echo-integer-triplet"],
  },
  {
    slug: "receipt-discount-split",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-operators", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["cc101-arithmetic-ops"],
    prerequisiteSlugs: ["campus-change-counter"],
  },
  {
    slug: "time-seconds-unpacker",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-operators", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["cc101-arithmetic-ops"],
    prerequisiteSlugs: ["campus-change-counter"],
  },
  {
    slug: "border-tile-counter",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-operators", orderIndex: 3, isPrimary: true },
    ],
    topicSlugs: ["cc101-arithmetic-ops"],
    prerequisiteSlugs: ["receipt-discount-split"],
  },
  {
    slug: "wallet-compound-ledger",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-operators", orderIndex: 4, isPrimary: true },
    ],
    topicSlugs: ["cc101-assignment-ops", "cc101-arithmetic-ops"],
    prerequisiteSlugs: ["time-seconds-unpacker"],
  },
  {
    slug: "score-wrap-assignment",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-operators", orderIndex: 5, isPrimary: true },
    ],
    topicSlugs: ["cc101-assignment-ops"],
    prerequisiteSlugs: ["wallet-compound-ledger"],
  },
  {
    slug: "permission-bit-inspector",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-operators", orderIndex: 6, isPrimary: true },
    ],
    topicSlugs: ["cc101-bitwise-ops"],
    prerequisiteSlugs: ["wallet-compound-ledger"],
  },
  {
    slug: "bit-shift-scaler",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-operators", orderIndex: 7, isPrimary: true },
    ],
    topicSlugs: ["cc101-bitwise-ops"],
    prerequisiteSlugs: ["permission-bit-inspector"],
  },
  {
    slug: "flag-bit-editor",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-operators", orderIndex: 8, isPrimary: true },
    ],
    topicSlugs: ["cc101-bitwise-ops"],
    prerequisiteSlugs: ["bit-shift-scaler"],
  },
];
