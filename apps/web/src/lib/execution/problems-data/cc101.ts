import type { CuratedProblemDefinition, ReferenceSolver } from "./types";

const ALL_LANGS = ["python", "cpp", "javascript"] as const;

function standardStarters(hint: string, defaultOutput: string) {
  return {
    python: [
      "import sys",
      "",
      "def solve() -> None:",
      "    data = sys.stdin.read().strip()",
      "    if not data:",
      "        return",
      `    # ${hint}`,
      `    print(${JSON.stringify(defaultOutput)})`,
      "",
      "if __name__ == '__main__':",
      "    solve()",
    ].join("\n"),
    cpp: [
      "#include <iostream>",
      "#include <string>",
      "#include <vector>",
      "",
      "int main() {",
      "    std::ios::sync_with_stdio(false);",
      "    std::cin.tie(nullptr);",
      "",
      `    // ${hint}`,
      `    std::cout << ${JSON.stringify(defaultOutput + "\n")};`,
      "    return 0;",
      "}",
    ].join("\n"),
    javascript: [
      'const fs = require("fs");',
      'const input = fs.readFileSync(0, "utf8").trim();',
      "if (input.length > 0) {",
      `  // ${hint}`,
      `  console.log(${JSON.stringify(defaultOutput)});`,
      "}",
    ].join("\n"),
  };
}

export const CC101_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "campus-change-counter",
    title: "Campus Change Counter",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Read integers from standard input and compute exact integer quotients and remainders.",
      "Apply sequential modulo and division operations without floating-point rounding errors.",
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
    starterCode: standardStarters("Compute counts of 20, 10, 5, 1 coins and total", "0 0 0 0 0"),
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
    slug: "temperature-band-converter",
    title: "Temperature Band Converter",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Use typed constants and integer arithmetic to avoid floating-point formatting discrepancies.",
      "Classify numeric readings into ordered threshold bands.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A campus weather station reports an integer temperature `C` in degrees Celsius. To avoid floating-point drift, compute `F10 = C * 18 + 320` (Fahrenheit multiplied by 10) and classify `C` into a comfort band:",
      "- `COLD` if `C < 18`",
      "- `MILD` if `18 <= C <= 26`",
      "- `WARM` if `27 <= C <= 33`",
      "- `HOT` if `C >= 34`",
      "",
      "### Input",
      "- Line 1: a single integer `C`.",
      "",
      "### Output",
      "- Print `F10 BAND` separated by a single space.",
      "",
      "### Example Explanation",
      "- For `C = 25`: `25 * 18 + 320 = 770` (77.0°F) and `25` falls in `18..26`, so print `770 MILD`.",
    ].join("\n"),
    constraintsMd: ["- `-50 <= C <= 60`"].join("\n"),
    starterCode: standardStarters("Print F10 and comfort band", "320 COLD"),
    testCases: [
      { input: "25\n", expectedOutput: "770 MILD\n", isHidden: false },
      { input: "0\n", expectedOutput: "320 COLD\n", isHidden: false },
      { input: "35\n", expectedOutput: "950 HOT\n", isHidden: false },
      { input: "17\n", expectedOutput: "626 COLD\n", isHidden: true },
      { input: "18\n", expectedOutput: "644 MILD\n", isHidden: true },
      { input: "26\n", expectedOutput: "788 MILD\n", isHidden: true },
      { input: "27\n", expectedOutput: "806 WARM\n", isHidden: true },
      { input: "33\n", expectedOutput: "914 WARM\n", isHidden: true },
      { input: "-40\n", expectedOutput: "-400 COLD\n", isHidden: true },
    ],
  },
  {
    slug: "receipt-discount-split",
    title: "Receipt Discount Split",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Compute integer percentage discounts cleanly using 64-bit integer arithmetic.",
      "Split totals evenly across a group and track leftover centavos.",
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
    starterCode: standardStarters("Compute net total, equal share, and remainder", "0 0 0"),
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
    slug: "grade-equivalent-mapper",
    title: "Grade Equivalent Mapper",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Implement multi-branch conditional ranges cleanly without boundary off-by-one errors.",
      "Validate out-of-range inputs before computing results.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Map an integer exam score `score` to a Philippine-style numerical grade equivalent and status:",
      "- `98..100` -> `1.00 PASS`",
      "- `94..97` -> `1.25 PASS`",
      "- `90..93` -> `1.50 PASS`",
      "- `86..89` -> `1.75 PASS`",
      "- `82..85` -> `2.00 PASS`",
      "- `78..81` -> `2.25 PASS`",
      "- `75..77` -> `2.50 PASS`",
      "- `70..74` -> `3.00 PASS`",
      "- `0..69` -> `5.00 FAIL`",
      "- Any score `< 0` or `> 100` -> `INVALID`",
      "",
      "### Input",
      "- Line 1: a single integer `score`.",
      "",
      "### Output",
      "- Print the grade mapping line exactly as listed above.",
      "",
      "### Example Explanation",
      "- Score `91` falls inside `90..93`, producing `1.50 PASS`.",
    ].join("\n"),
    constraintsMd: ["- `-100 <= score <= 200`"].join("\n"),
    starterCode: standardStarters("Map score to grade equivalent and PASS/FAIL", "INVALID"),
    testCases: [
      { input: "91\n", expectedOutput: "1.50 PASS\n", isHidden: false },
      { input: "68\n", expectedOutput: "5.00 FAIL\n", isHidden: false },
      { input: "105\n", expectedOutput: "INVALID\n", isHidden: false },
      { input: "100\n", expectedOutput: "1.00 PASS\n", isHidden: true },
      { input: "98\n", expectedOutput: "1.00 PASS\n", isHidden: true },
      { input: "94\n", expectedOutput: "1.25 PASS\n", isHidden: true },
      { input: "86\n", expectedOutput: "1.75 PASS\n", isHidden: true },
      { input: "82\n", expectedOutput: "2.00 PASS\n", isHidden: true },
      { input: "78\n", expectedOutput: "2.25 PASS\n", isHidden: true },
      { input: "75\n", expectedOutput: "2.50 PASS\n", isHidden: true },
      { input: "70\n", expectedOutput: "3.00 PASS\n", isHidden: true },
      { input: "69\n", expectedOutput: "5.00 FAIL\n", isHidden: true },
      { input: "-1\n", expectedOutput: "INVALID\n", isHidden: true },
    ],
  },
  {
    slug: "lab-access-gate",
    title: "Lab Access Gate",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Combine logical AND, OR, and NOT expressions cleanly in conditionals.",
      "Order rule checks to report the exact reason access is granted or denied.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A computer laboratory door controller evaluates four integers: `hasId` (`0` or `1`), `cleared` (`0` or `1`), `isStaff` (`0` or `1`), and `hour` (`0` to `23`).",
      "",
      "Evaluate access in this exact priority order:",
      "- If `hasId == 0`, print `DENIED NO_ID`.",
      "- Else if `isStaff == 1`, print `GRANTED STAFF`.",
      "- Else if `cleared == 0`, print `DENIED UNCLEARED`.",
      "- Else if `hour < 7` or `hour > 20`, print `DENIED CLOSED`.",
      "- Otherwise, print `GRANTED STUDENT`.",
      "",
      "### Input",
      "- Line 1: four space-separated integers `hasId cleared isStaff hour`.",
      "",
      "### Output",
      "- Print the single decision line.",
      "",
      "### Example Explanation",
      "- `1 1 0 14` has an ID, is a cleared student, and `14` is between `7` and `20`, so print `GRANTED STUDENT`.",
    ].join("\n"),
    constraintsMd: ["- `hasId, cleared, isStaff` are `0` or `1`", "- `0 <= hour <= 23`"].join("\n"),
    starterCode: standardStarters("Evaluate lab door access rules", "DENIED NO_ID"),
    testCases: [
      { input: "1 1 0 14\n", expectedOutput: "GRANTED STUDENT\n", isHidden: false },
      { input: "1 0 1 22\n", expectedOutput: "GRANTED STAFF\n", isHidden: false },
      { input: "0 1 1 10\n", expectedOutput: "DENIED NO_ID\n", isHidden: false },
      { input: "1 0 0 10\n", expectedOutput: "DENIED UNCLEARED\n", isHidden: true },
      { input: "1 1 0 6\n", expectedOutput: "DENIED CLOSED\n", isHidden: true },
      { input: "1 1 0 7\n", expectedOutput: "GRANTED STUDENT\n", isHidden: true },
      { input: "1 1 0 20\n", expectedOutput: "GRANTED STUDENT\n", isHidden: true },
      { input: "1 1 0 21\n", expectedOutput: "DENIED CLOSED\n", isHidden: true },
    ],
  },
  {
    slug: "triangle-frame-check",
    title: "Triangle Frame Check",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Apply the triangle inequality using 64-bit arithmetic to avoid overflow.",
      "Classify valid triangles into equilateral, isosceles, and scalene cases.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given three integer rod lengths `a`, `b`, and `c`, determine whether they can form a non-degenerate triangle (all sides positive and the sum of any two sides strictly greater than the third).",
      "",
      "Print:",
      "- `INVALID` if they cannot form a triangle",
      "- `EQUILATERAL` if all three sides are equal",
      "- `ISOSCELES` if exactly two sides are equal",
      "- `SCALENE` if all three sides are distinct",
      "",
      "### Input",
      "- Line 1: three space-separated integers `a b c`.",
      "",
      "### Output",
      "- Print one classification word.",
      "",
      "### Example Explanation",
      "- `5 5 8` satisfies `5 + 5 > 8` and has two equal sides -> `ISOSCELES`.",
    ].join("\n"),
    constraintsMd: ["- `-10^9 <= a, b, c <= 10^9`"].join("\n"),
    starterCode: standardStarters("Classify triangle side lengths", "INVALID"),
    testCases: [
      { input: "5 5 8\n", expectedOutput: "ISOSCELES\n", isHidden: false },
      { input: "3 4 5\n", expectedOutput: "SCALENE\n", isHidden: false },
      { input: "1 2 3\n", expectedOutput: "INVALID\n", isHidden: false },
      { input: "7 7 7\n", expectedOutput: "EQUILATERAL\n", isHidden: true },
      { input: "0 4 4\n", expectedOutput: "INVALID\n", isHidden: true },
      { input: "-3 4 5\n", expectedOutput: "INVALID\n", isHidden: true },
      {
        input: "1000000000 1000000000 1000000000\n",
        expectedOutput: "EQUILATERAL\n",
        isHidden: true,
      },
      { input: "1000000000 1000000000 1\n", expectedOutput: "ISOSCELES\n", isHidden: true },
    ],
  },
  {
    slug: "step-stair-blueprint",
    title: "Step Stair Blueprint",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Coordinate nested loops to emit exact leading spaces and pattern characters.",
      "Verify row and column loop bounds cleanly.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an integer height `h`, print a right-aligned staircase of `#` characters with `h` rows.",
      "",
      "Row `r` (`1 <= r <= h`) consists of `h - r` leading space characters followed by `r` `#` characters.",
      "",
      "### Input",
      "- Line 1: a single integer `h`.",
      "",
      "### Output",
      "- Print `h` lines forming the right-aligned staircase.",
      "",
      "### Example Explanation",
      "- For `h = 3`, row 1 has 2 spaces + `#`, row 2 has 1 space + `##`, row 3 has 0 spaces + `###`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= h <= 50`"].join("\n"),
    starterCode: standardStarters("Print right-aligned staircase of height h", "#"),
    testCases: [
      { input: "3\n", expectedOutput: "  #\n ##\n###\n", isHidden: false },
      { input: "1\n", expectedOutput: "#\n", isHidden: false },
      { input: "2\n", expectedOutput: " #\n##\n", isHidden: true },
      { input: "4\n", expectedOutput: "   #\n  ##\n ###\n####\n", isHidden: true },
      { input: "5\n", expectedOutput: "    #\n   ##\n  ###\n ####\n#####\n", isHidden: true },
      {
        input: "6\n",
        expectedOutput: "     #\n    ##\n   ###\n  ####\n #####\n######\n",
        isHidden: true,
      },
      {
        input: "7\n",
        expectedOutput: "      #\n     ##\n    ###\n   ####\n  #####\n ######\n#######\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "hollow-banner-box",
    title: "Hollow Banner Box",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Use nested loops with border conditions to render 2D text patterns.",
      "Handle thin edge dimensions (`R = 1` or `C = 1`) without extra lines.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Print an `R` by `C` ASCII banner box where every border cell (first/last row or first/last column) is `*` and every interior cell is `.`.",
      "",
      "### Input",
      "- Line 1: two space-separated integers `R C`.",
      "",
      "### Output",
      "- Print `R` lines, each containing exactly `C` characters.",
      "",
      "### Example Explanation",
      "- For `3 4`, the top and bottom rows are `****` and the middle row has `*` on the ends and `..` inside (`*..*`).",
    ].join("\n"),
    constraintsMd: ["- `1 <= R, C <= 40`"].join("\n"),
    starterCode: standardStarters("Print R x C hollow box of * and .", "*"),
    testCases: [
      { input: "3 4\n", expectedOutput: "****\n*..*\n****\n", isHidden: false },
      { input: "2 2\n", expectedOutput: "**\n**\n", isHidden: false },
      { input: "1 5\n", expectedOutput: "*****\n", isHidden: true },
      { input: "4 1\n", expectedOutput: "*\n*\n*\n*\n", isHidden: true },
      { input: "1 1\n", expectedOutput: "*\n", isHidden: true },
      { input: "4 5\n", expectedOutput: "*****\n*...*\n*...*\n*****\n", isHidden: true },
      { input: "5 3\n", expectedOutput: "***\n*.*\n*.*\n*.*\n***\n", isHidden: true },
    ],
  },
  {
    slug: "streak-power-table",
    title: "Streak Power Table",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Maintain multiple loop accumulators (sum, count, running streak, and maximum streak) in one pass.",
      "Reset running counters properly when a streak breaks.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Over `n` days, a student logs daily coding practice minutes `m[0], m[1], ..., m[n - 1]`. A day qualifies if `m[i] >= goal`.",
      "",
      "Compute:",
      "- `total`: sum of all logged minutes",
      "- `qualified`: number of days with `m[i] >= goal`",
      "- `bestStreak`: longest consecutive run of qualifying days",
      "",
      "### Input",
      "- Line 1: two integers `n goal`.",
      "- Line 2: `n` space-separated integers `m[0] ... m[n - 1]`.",
      "",
      "### Output",
      "- Print `total qualified bestStreak` separated by spaces.",
      "",
      "### Example Explanation",
      "- With `goal = 30` and `[40, 30, 10, 35, 50, 60]`: total is `225`, `5` days qualify, and the longest streak is `3` (`35, 50, 60`).",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `0 <= goal, m[i] <= 1,440`"].join("\n"),
    starterCode: standardStarters(
      "Compute total minutes, qualified days, and best streak",
      "0 0 0",
    ),
    testCases: [
      { input: "6 30\n40 30 10 35 50 60\n", expectedOutput: "225 5 3\n", isHidden: false },
      { input: "4 60\n10 20 30 40\n", expectedOutput: "100 0 0\n", isHidden: false },
      { input: "1 0\n0\n", expectedOutput: "0 1 1\n", isHidden: true },
      { input: "5 20\n20 20 20 20 20\n", expectedOutput: "100 5 5\n", isHidden: true },
      { input: "7 50\n50 60 10 70 80 90 10\n", expectedOutput: "370 5 3\n", isHidden: true },
      { input: "5 15\n15 0 15 0 15\n", expectedOutput: "45 3 1\n", isHidden: true },
      { input: "4 100\n1440 1440 1440 1440\n", expectedOutput: "5760 4 4\n", isHidden: true },
    ],
  },
  {
    slug: "score-above-average",
    title: "Score Above Average",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Store and traverse an array in two passes (aggregation followed by filtering).",
      "Compare values against an average exactly using integer cross-multiplication (`score * n > sum`).",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an array of `n` integer quiz scores, compute:",
      "- `above`: how many scores are strictly greater than the arithmetic mean",
      "- `minScore`: the minimum score",
      "- `maxScore`: the maximum score",
      "",
      "Tip: `score > sum / n` is equivalent to `score * n > sum` in exact 64-bit integer arithmetic.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Print `above minScore maxScore`.",
      "",
      "### Example Explanation",
      "- For `[70, 80, 90, 100]`, the mean is `85`; scores `90` and `100` are strictly above `85`, min is `70`, max is `100` -> `2 70 100`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `-10^6 <= score <= 10^6`"].join("\n"),
    starterCode: standardStarters("Print above-average count, min score, and max score", "0 0 0"),
    testCases: [
      { input: "4\n70 80 90 100\n", expectedOutput: "2 70 100\n", isHidden: false },
      { input: "3\n50 50 50\n", expectedOutput: "0 50 50\n", isHidden: false },
      { input: "1\n42\n", expectedOutput: "0 42 42\n", isHidden: true },
      { input: "5\n-10 -5 0 5 10\n", expectedOutput: "2 -10 10\n", isHidden: true },
      { input: "3\n1 1 2\n", expectedOutput: "1 1 2\n", isHidden: true },
      { input: "4\n10 10 10 11\n", expectedOutput: "1 10 11\n", isHidden: true },
      {
        input: "6\n-100 -100 -100 -100 -100 -99\n",
        expectedOutput: "1 -100 -99\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "shelf-left-shift",
    title: "Shelf Left Shift",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Manipulate array indices with modular arithmetic (`(i + k) % n`).",
      "Handle shift counts larger than array length efficiently in O(n) time.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A library shelf holds `n` book IDs in order `a[0], a[1], ..., a[n - 1]`. Perform a cyclic left shift by `k` positions so the element originally at index `(i + k) % n` moves to index `i`.",
      "",
      "### Input",
      "- Line 1: two integers `n k`.",
      "- Line 2: `n` space-separated integers `a[0] ... a[n - 1]`.",
      "",
      "### Output",
      "- Print the `n` shifted integers separated by single spaces.",
      "",
      "### Example Explanation",
      "- Shifting `[10, 20, 30, 40, 50]` left by `2` yields `30 40 50 10 20`.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= n <= 100,000`",
      "- `0 <= k <= 10^9`",
      "- `-10^9 <= a[i] <= 10^9`",
    ].join("\n"),
    starterCode: standardStarters("Rotate array left by k positions", "0"),
    testCases: [
      { input: "5 2\n10 20 30 40 50\n", expectedOutput: "30 40 50 10 20\n", isHidden: false },
      { input: "4 0\n7 8 9 10\n", expectedOutput: "7 8 9 10\n", isHidden: false },
      { input: "3 7\n1 2 3\n", expectedOutput: "2 3 1\n", isHidden: false },
      { input: "1 1000000000\n99\n", expectedOutput: "99\n", isHidden: true },
      { input: "5 5\n5 4 3 2 1\n", expectedOutput: "5 4 3 2 1\n", isHidden: true },
      { input: "6 1000000000\n1 2 3 4 5 6\n", expectedOutput: "5 6 1 2 3 4\n", isHidden: true },
      { input: "4 3\n-5 -2 0 9\n", expectedOutput: "9 -5 -2 0\n", isHidden: true },
      {
        input: "5 1\n100 200 300 400 500\n",
        expectedOutput: "200 300 400 500 100\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "sensor-spike-filter",
    title: "Sensor Spike Filter",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Traverse interior array indices safely without out-of-bounds access.",
      "Collect matching indices and handle empty output cases cleanly.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given `n` sensor readings `a[0], a[1], ..., a[n - 1]`, an interior index `i` (`1 <= i <= n - 2`) is a strict spike if `a[i] > a[i - 1]` and `a[i] > a[i + 1]`.",
      "",
      "Print all strict spike indices in ascending order separated by spaces, or `NONE` if there are no strict spikes.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Space-separated 0-based spike indices, or `NONE`.",
      "",
      "### Example Explanation",
      "- In `[2, 5, 3, 8, 8, 1]`, index `1` (`5 > 2` and `5 > 3`) is a spike; index `3` (`8`) is not strictly greater than index `4` (`8`). Output: `1`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `-10^9 <= a[i] <= 10^9`"].join("\n"),
    starterCode: standardStarters("Print strict interior spike indices or NONE", "NONE"),
    testCases: [
      { input: "6\n2 5 3 8 8 1\n", expectedOutput: "1\n", isHidden: false },
      { input: "5\n1 4 2 7 3\n", expectedOutput: "1 3\n", isHidden: false },
      { input: "3\n1 2 3\n", expectedOutput: "NONE\n", isHidden: false },
      { input: "1\n10\n", expectedOutput: "NONE\n", isHidden: true },
      { input: "2\n10 5\n", expectedOutput: "NONE\n", isHidden: true },
      { input: "5\n5 5 5 5 5\n", expectedOutput: "NONE\n", isHidden: true },
      { input: "7\n-5 -1 -4 0 -2 10 9\n", expectedOutput: "1 3 5\n", isHidden: true },
      { input: "4\n0 1000000000 0 1000000000\n", expectedOutput: "1\n", isHidden: true },
    ],
  },
];

export const CC101_SOLVERS: Record<string, ReferenceSolver> = {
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
  "temperature-band-converter"(input) {
    const c = Number(input.trim());
    const f10 = c * 18 + 320;
    const band = c < 18 ? "COLD" : c <= 26 ? "MILD" : c <= 33 ? "WARM" : "HOT";
    return `${f10} ${band}`;
  },
  "receipt-discount-split"(input) {
    const [subtotal, discountPct, members] = input.trim().split(/\s+/).map(BigInt);
    const discount = (subtotal * discountPct) / 100n;
    const net = subtotal - discount;
    const share = net / members;
    const leftover = net % members;
    return `${net} ${share} ${leftover}`;
  },
  "grade-equivalent-mapper"(input) {
    const s = Number(input.trim());
    if (s < 0 || s > 100) return "INVALID";
    if (s >= 98) return "1.00 PASS";
    if (s >= 94) return "1.25 PASS";
    if (s >= 90) return "1.50 PASS";
    if (s >= 86) return "1.75 PASS";
    if (s >= 82) return "2.00 PASS";
    if (s >= 78) return "2.25 PASS";
    if (s >= 75) return "2.50 PASS";
    if (s >= 70) return "3.00 PASS";
    return "5.00 FAIL";
  },
  "lab-access-gate"(input) {
    const [hasId, cleared, isStaff, hour] = input.trim().split(/\s+/).map(Number);
    if (hasId === 0) return "DENIED NO_ID";
    if (isStaff === 1) return "GRANTED STAFF";
    if (cleared === 0) return "DENIED UNCLEARED";
    if (hour < 7 || hour > 20) return "DENIED CLOSED";
    return "GRANTED STUDENT";
  },
  "triangle-frame-check"(input) {
    const [a, b, c] = input.trim().split(/\s+/).map(BigInt);
    if (a <= 0n || b <= 0n || c <= 0n || a + b <= c || a + c <= b || b + c <= a) {
      return "INVALID";
    }
    if (a === b && b === c) return "EQUILATERAL";
    if (a === b || b === c || a === c) return "ISOSCELES";
    return "SCALENE";
  },
  "step-stair-blueprint"(input) {
    const h = Number(input.trim());
    const rows = [];
    for (let r = 1; r <= h; r++) {
      rows.push(" ".repeat(h - r) + "#".repeat(r));
    }
    return rows.join("\n");
  },
  "hollow-banner-box"(input) {
    const [R, C] = input.trim().split(/\s+/).map(Number);
    const rows = [];
    for (let r = 0; r < R; r++) {
      let line = "";
      for (let c = 0; c < C; c++) {
        line += r === 0 || r === R - 1 || c === 0 || c === C - 1 ? "*" : ".";
      }
      rows.push(line);
    }
    return rows.join("\n");
  },
  "streak-power-table"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const goal = tokens[1];
    let total = 0;
    let qualified = 0;
    let current = 0;
    let best = 0;
    for (let i = 0; i < n; i++) {
      const m = tokens[2 + i];
      total += m;
      if (m >= goal) {
        qualified += 1;
        current += 1;
        if (current > best) best = current;
      } else {
        current = 0;
      }
    }
    return `${total} ${qualified} ${best}`;
  },
  "score-above-average"(input) {
    const tokens = input.trim().split(/\s+/).map(BigInt);
    const n = tokens[0];
    let sum = 0n;
    let minVal = tokens[1];
    let maxVal = tokens[1];
    for (let i = 0n; i < n; i++) {
      const v = tokens[Number(1n + i)];
      sum += v;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    let above = 0;
    for (let i = 0n; i < n; i++) {
      if (tokens[Number(1n + i)] * n > sum) above += 1;
    }
    return `${above} ${minVal} ${maxVal}`;
  },
  "shelf-left-shift"(input) {
    const tokens = input.trim().split(/\s+/);
    const n = Number(tokens[0]);
    const k = Number(BigInt(tokens[1]) % BigInt(n));
    const arr = tokens.slice(2, 2 + n);
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push(arr[(i + k) % n]);
    }
    return out.join(" ");
  },
  "sensor-spike-filter"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const arr = tokens.slice(1, 1 + n);
    const peaks = [];
    for (let i = 1; i < n - 1; i++) {
      if (arr[i] > arr[i - 1] && arr[i] > arr[i + 1]) peaks.push(i);
    }
    return peaks.length > 0 ? peaks.join(" ") : "NONE";
  },
};
