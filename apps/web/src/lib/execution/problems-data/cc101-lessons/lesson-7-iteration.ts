import type { CuratedProblemDefinition, ProblemCurriculumMapping, ReferenceSolver } from "../types";
import { CC101_LANGS, cc101Starters } from "./helpers";

/**
 * CC101 Lesson 7 — Iterative Structures (12 problems: 3 audited existing + 9 new)
 * Coverage: Iterative Structure, while Loop, do...while Loop, for Loop, Nested Loop,
 * break, continue.
 * Strictly solvable WITHOUT arrays (Lesson 8) or user-defined functions.
 */
export const CC101_LESSON_7_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "range-multiple-sum",
    title: "Range Multiple Sum",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Iterate across an inclusive integer range `[L, R]` using a `for` loop.",
      "Maintain count and sum accumulators for matching values.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given three integers `L`, `R`, and `k` (`L <= R`, `k >= 1`), count how many integers `x` in the inclusive range `[L, R]` are divisible by `k`, and compute their sum.",
      "",
      "### Input",
      "- Line 1: three space-separated integers `L R k`.",
      "",
      "### Output",
      "- Print two space-separated integers: `count sum`.",
      "",
      "### Example Explanation",
      "- Multiples of `3` in `[4, 15]` are `6, 9, 12, 15` -> count `4`, sum `42`.",
    ].join("\n"),
    constraintsMd: ["- `-100,000 <= L <= R <= 100,000`", "- `1 <= k <= 10,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Use a for loop from L to R to count and sum multiples of k",
      defaultOutput: "0 0",
    }),
    testCases: [
      { input: "4 15 3\n", expectedOutput: "4 42\n", isHidden: false },
      { input: "1 5 7\n", expectedOutput: "0 0\n", isHidden: false },
      { input: "-6 6 3\n", expectedOutput: "5 0\n", isHidden: true },
      { input: "10 10 5\n", expectedOutput: "1 10\n", isHidden: true },
      { input: "10 10 4\n", expectedOutput: "0 0\n", isHidden: true },
      { input: "1 100 1\n", expectedOutput: "100 5050\n", isHidden: true },
      { input: "-100000 100000 10000\n", expectedOutput: "21 0\n", isHidden: true },
    ],
  },
  {
    slug: "digit-sum-and-reverse",
    title: "Digit Sum and Reverse",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Extract decimal digits repeatedly using `% 10` and `/ 10` inside a `while` or `do...while` loop.",
      "Handle the zero edge case (`n = 0` has 1 digit) cleanly.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given a non-negative integer `n`, inspect its decimal digits using a loop to compute:",
      "- `digits`: total number of decimal digits (`0` has `1` digit)",
      "- `digitSum`: sum of all decimal digits",
      "- `reversed`: integer formed by reversing the digits (leading zeros dropped, so `1200` reverses to `21`)",
      "",
      "### Input",
      "- Line 1: a single non-negative integer `n`.",
      "",
      "### Output",
      "- Print three space-separated integers: `digits digitSum reversed`.",
      "",
      "### Example Explanation",
      "- `4072` has `4` digits, sum `4 + 0 + 7 + 2 = 13`, and reverse `2704`.",
    ].join("\n"),
    constraintsMd: ["- `0 <= n <= 1,000,000,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Use a while or do...while loop with % 10 and / 10",
      defaultOutput: "1 0 0",
    }),
    testCases: [
      { input: "4072\n", expectedOutput: "4 13 2704\n", isHidden: false },
      { input: "0\n", expectedOutput: "1 0 0\n", isHidden: false },
      { input: "1200\n", expectedOutput: "4 3 21\n", isHidden: false },
      { input: "9\n", expectedOutput: "1 9 9\n", isHidden: true },
      { input: "1000000000\n", expectedOutput: "10 1 1\n", isHidden: true },
      { input: "999999999\n", expectedOutput: "9 81 999999999\n", isHidden: true },
      { input: "123456\n", expectedOutput: "6 21 654321\n", isHidden: true },
      { input: "505\n", expectedOutput: "3 10 505\n", isHidden: true },
    ],
  },
  {
    slug: "sentinel-expense-total",
    title: "Sentinel Expense Total",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Read a stream of unknown length using a sentinel-controlled `while` loop that stops on `0`.",
      "Track count, sum, and maximum without storing inputs in an array.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A student enters positive daily expenses one by one, finishing by entering `0` as a sentinel value (any values after the first `0`, if present, are ignored).",
      "",
      "Compute the `count`, `sum`, and `maxExpense` of all positive entries before the sentinel `0`. If `0` is entered first, print `0 0 0`.",
      "",
      "### Input",
      "- Line 1: space-separated non-negative integers terminated by `0`.",
      "",
      "### Output",
      "- Print three space-separated integers: `count sum maxExpense`.",
      "",
      "### Example Explanation",
      "- For `35 50 20 0`, there are `3` expenses totaling `105` with max `50` -> `3 105 50`.",
    ].join("\n"),
    constraintsMd: [
      "- At most `10,000` positive integers precede the terminating `0`.",
      "- Each positive expense is in `1..100,000`.",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Read integers in a while loop until 0 and track count, sum, and max",
      defaultOutput: "0 0 0",
    }),
    testCases: [
      { input: "35 50 20 0\n", expectedOutput: "3 105 50\n", isHidden: false },
      { input: "0\n", expectedOutput: "0 0 0\n", isHidden: false },
      { input: "100 0\n", expectedOutput: "1 100 100\n", isHidden: true },
      { input: "15 15 15 15 0\n", expectedOutput: "4 60 15\n", isHidden: true },
      { input: "1 2 3 4 5 0 999\n", expectedOutput: "5 15 5\n", isHidden: true },
      { input: "100000 50000 100000 0\n", expectedOutput: "3 250000 100000\n", isHidden: true },
      { input: "7 3 9 2 8 1 0\n", expectedOutput: "6 30 9\n", isHidden: true },
    ],
  },
  {
    slug: "halving-steps-counter",
    title: "Halving Steps Counter",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Use a `do...while` post-test loop so the body always executes at least once.",
      "Track loop iterations and final state cleanly.",
    ],
    conceptPracticeNote:
      "Concept practice: use a `do...while` loop so `n = n / 2` executes at least once even when `n == 1`. Standard I/O judging checks outputs only.",
    statementMd: [
      "A cooling routine starts with an integer energy level `n >= 1` and performs integer halving (`n = n / 2`) inside a `do...while` loop, repeating while `n > 1`.",
      "",
      "Notice that because the halving step runs at least once before checking the condition, starting at `n = 1` performs `1` step and ends at `n = 0`.",
      "",
      "Print the number of halving steps performed and the final value of `n`.",
      "",
      "### Input",
      "- Line 1: a single integer `n`.",
      "",
      "### Output",
      "- Print two space-separated integers: `steps finalValue`.",
      "",
      "### Example Explanation",
      "- For `n = 10`: `10 -> 5 -> 2 -> 1`, which takes `3` steps and ends at `1` -> `3 1`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 1,000,000,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Use a do...while loop halving n until n <= 1",
      defaultOutput: "1 0",
    }),
    testCases: [
      { input: "10\n", expectedOutput: "3 1\n", isHidden: false },
      { input: "1\n", expectedOutput: "1 0\n", isHidden: false },
      { input: "2\n", expectedOutput: "1 1\n", isHidden: true },
      { input: "3\n", expectedOutput: "1 1\n", isHidden: true },
      { input: "4\n", expectedOutput: "2 1\n", isHidden: true },
      { input: "16\n", expectedOutput: "4 1\n", isHidden: true },
      { input: "1000000000\n", expectedOutput: "29 1\n", isHidden: true },
    ],
  },
  {
    slug: "streak-power-table",
    title: "Streak Power Table",
    difficulty: "easy",
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Maintain multiple loop accumulators (sum, count, running streak, and maximum streak) in one pass without needing an array.",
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
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Read each day's minutes in a loop and track total, qualified, and bestStreak",
      defaultOutput: "0 0 0",
    }),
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
    slug: "skip-noisy-readings",
    title: "Skip Noisy Readings",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Use `continue` inside a loop to skip invalid or out-of-range records cleanly.",
      "Accumulate statistics only over valid readings.",
    ],
    conceptPracticeNote:
      "Concept practice: use `continue` to skip any reading outside `[0, 100]`. Standard I/O judging checks outputs only.",
    statementMd: [
      "A lab humidity sensor outputs `n` integer readings. Any reading `< 0` or `> 100` is sensor noise and must be skipped.",
      "",
      "Compute the number of valid readings (`0 <= x <= 100`) and their sum.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Print two space-separated integers: `validCount validSum`.",
      "",
      "### Example Explanation",
      "- From `[-5, 45, 105, 80, 0]`, skip `-5` and `105`; `3` valid values remain with sum `125`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 10,000`", "- `-1000 <= reading <= 1000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Loop n times, skip readings outside 0..100 using continue, and sum the rest",
      defaultOutput: "0 0",
    }),
    testCases: [
      { input: "5\n-5 45 105 80 0\n", expectedOutput: "3 125\n", isHidden: false },
      { input: "3\n-1 101 500\n", expectedOutput: "0 0\n", isHidden: false },
      { input: "4\n0 100 50 25\n", expectedOutput: "4 175\n", isHidden: true },
      { input: "1\n100\n", expectedOutput: "1 100\n", isHidden: true },
      { input: "1\n-1000\n", expectedOutput: "0 0\n", isHidden: true },
      { input: "6\n10 20 101 30 -1 40\n", expectedOutput: "4 100\n", isHidden: true },
      { input: "5\n0 0 0 0 0\n", expectedOutput: "5 0\n", isHidden: true },
    ],
  },
  {
    slug: "step-stair-blueprint",
    title: "Step Stair Blueprint",
    difficulty: "easy",
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Coordinate nested `for` loops to emit exact leading spaces and pattern characters.",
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
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Use nested for loops to print h-r spaces and r # characters per row",
      defaultOutput: "#",
    }),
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
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Combine nested `for` loops with border `if...else` conditions to render 2D text patterns.",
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
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Use nested for loops to print * on borders and . inside",
      defaultOutput: "*",
    }),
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
    slug: "budget-cap-stop",
    title: "Budget Cap Stop",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Exit a loop early with `break` as soon as a budget threshold would be exceeded.",
      "Distinguish stopping at the first unaffordable item from skipping items.",
    ],
    conceptPracticeNote:
      "Concept practice: use `break` to stop scanning immediately when `spent + price > budget`. Standard I/O judging checks outputs only.",
    statementMd: [
      "A student walks through a prioritized supply list of `n` item prices with a fixed integer `budget`.",
      "",
      "Items must be bought strictly in order from first to last. As soon as the next item would push total spending strictly above `budget`, stop buying immediately (do not skip ahead to cheaper later items).",
      "",
      "Print `bought spent remaining`.",
      "",
      "### Input",
      "- Line 1: two integers `n budget`.",
      "- Line 2: `n` space-separated positive integers (item prices).",
      "",
      "### Output",
      "- Print three space-separated integers: `bought spent remaining`.",
      "",
      "### Example Explanation",
      "- With `budget = 100` and prices `[30, 45, 40, 10]`: buy `30` (`spent=30`), buy `45` (`spent=75`), stop at `40` (`75 + 40 > 100`) -> `2 75 25`.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= n <= 10,000`",
      "- `0 <= budget <= 10^9`",
      "- `1 <= price <= 100,000`",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Loop through prices and break as soon as spent + price > budget",
      defaultOutput: "0 0 0",
    }),
    testCases: [
      { input: "4 100\n30 45 40 10\n", expectedOutput: "2 75 25\n", isHidden: false },
      { input: "3 20\n25 10 5\n", expectedOutput: "0 0 20\n", isHidden: false },
      { input: "3 100\n20 30 50\n", expectedOutput: "3 100 0\n", isHidden: true },
      { input: "1 0\n5\n", expectedOutput: "0 0 0\n", isHidden: true },
      { input: "5 50\n10 10 10 10 10\n", expectedOutput: "5 50 0\n", isHidden: true },
      { input: "5 55\n20 20 20 5 5\n", expectedOutput: "2 40 15\n", isHidden: true },
      { input: "4 1000\n100 200 300 500\n", expectedOutput: "3 600 400\n", isHidden: true },
    ],
  },
  {
    slug: "prime-range-counter",
    title: "Prime Range Counter",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Use nested loops with an inner trial-division loop and `break` to test primality.",
      "Handle `1` (not prime) and `2` (the only even prime) accurately.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an inclusive integer range `[L, R]`, count how many prime numbers lie in `[L, R]` and compute their sum.",
      "",
      "Remember that `1` is not prime; a prime number is an integer `>= 2` with no divisors other than `1` and itself.",
      "",
      "### Input",
      "- Line 1: two space-separated integers `L R`.",
      "",
      "### Output",
      "- Print two space-separated integers: `primeCount primeSum`.",
      "",
      "### Example Explanation",
      "- Primes in `[1, 10]` are `2, 3, 5, 7` -> count `4`, sum `17`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= L <= R <= 5,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Use nested loops with break to count and sum primes in [L, R]",
      defaultOutput: "0 0",
    }),
    testCases: [
      { input: "1 10\n", expectedOutput: "4 17\n", isHidden: false },
      { input: "14 16\n", expectedOutput: "0 0\n", isHidden: false },
      { input: "1 1\n", expectedOutput: "0 0\n", isHidden: true },
      { input: "2 2\n", expectedOutput: "1 2\n", isHidden: true },
      { input: "10 30\n", expectedOutput: "6 112\n", isHidden: true },
      { input: "1 100\n", expectedOutput: "25 1060\n", isHidden: true },
      { input: "1 5000\n", expectedOutput: "669 1548136\n", isHidden: true },
    ],
  },
  {
    slug: "number-triangle-pyramid",
    title: "Number Triangle Pyramid",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Control inner loop bounds based on the outer row counter (`1..r`).",
      "Format space-separated numbers per row cleanly without trailing spaces.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an integer `n`, print an `n`-row number triangle where row `r` (`1 <= r <= n`) displays the integers `1` up to `r` and then back down to `1`, separated by single spaces.",
      "",
      "### Input",
      "- Line 1: a single integer `n`.",
      "",
      "### Output",
      "- Print `n` lines forming the symmetric number rows.",
      "",
      "### Example Explanation",
      "- For `n = 3`: line 1 is `1`, line 2 is `1 2 1`, line 3 is `1 2 3 2 1`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 12`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "For each row r from 1 to n, print 1..r then r-1..1 space-separated",
      defaultOutput: "1",
    }),
    testCases: [
      { input: "3\n", expectedOutput: "1\n1 2 1\n1 2 3 2 1\n", isHidden: false },
      { input: "1\n", expectedOutput: "1\n", isHidden: false },
      { input: "2\n", expectedOutput: "1\n1 2 1\n", isHidden: true },
      { input: "4\n", expectedOutput: "1\n1 2 1\n1 2 3 2 1\n1 2 3 4 3 2 1\n", isHidden: true },
      {
        input: "5\n",
        expectedOutput: "1\n1 2 1\n1 2 3 2 1\n1 2 3 4 3 2 1\n1 2 3 4 5 4 3 2 1\n",
        isHidden: true,
      },
      {
        input: "6\n",
        expectedOutput:
          "1\n1 2 1\n1 2 3 2 1\n1 2 3 4 3 2 1\n1 2 3 4 5 4 3 2 1\n1 2 3 4 5 6 5 4 3 2 1\n",
        isHidden: true,
      },
      {
        input: "7\n",
        expectedOutput:
          "1\n1 2 1\n1 2 3 2 1\n1 2 3 4 3 2 1\n1 2 3 4 5 4 3 2 1\n1 2 3 4 5 6 5 4 3 2 1\n1 2 3 4 5 6 7 6 5 4 3 2 1\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "checkerboard-grid-render",
    title: "Checkerboard Grid Render",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Use nested loops over `(r, c)` coordinates to alternate symbols using `(r + c) % 2`.",
      "Count generated symbols alongside printing without storing a 2D array.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Print an `R` by `C` checkerboard pattern using 0-based coordinates `(r, c)` where cell `(r, c)` is `#` if `(r + c) % 2 == 0` and `.` otherwise.",
      "",
      "After printing the `R` grid rows, print one final summary line containing the total count of `#` cells.",
      "",
      "### Input",
      "- Line 1: two space-separated integers `R C`.",
      "",
      "### Output",
      "- First `R` lines: each line has `C` characters (`#` or `.`).",
      "- Line `R + 1`: integer count of `#` cells.",
      "",
      "### Example Explanation",
      "- For `2 3`, row 0 is `#.#`, row 1 is `.#.`, and there are `3` `#` cells.",
    ].join("\n"),
    constraintsMd: ["- `1 <= R, C <= 30`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Print R x C checkerboard and total count of # cells",
      defaultOutput: "#\n1",
    }),
    testCases: [
      { input: "2 3\n", expectedOutput: "#.#\n.#.\n3\n", isHidden: false },
      { input: "3 3\n", expectedOutput: "#.#\n.#.\n#.#\n5\n", isHidden: false },
      { input: "1 1\n", expectedOutput: "#\n1\n", isHidden: true },
      { input: "1 5\n", expectedOutput: "#.#.#\n3\n", isHidden: true },
      { input: "4 1\n", expectedOutput: "#\n.\n#\n.\n2\n", isHidden: true },
      { input: "4 4\n", expectedOutput: "#.#.\n.#.#\n#.#.\n.#.#\n8\n", isHidden: true },
      { input: "3 4\n", expectedOutput: "#.#.\n.#.#\n#.#.\n6\n", isHidden: true },
    ],
  },
];

export const CC101_LESSON_7_SOLVERS: Record<string, ReferenceSolver> = {
  "range-multiple-sum"(input) {
    const [L, R, k] = input.trim().split(/\s+/).map(Number);
    let count = 0;
    let sum = 0;
    for (let x = L; x <= R; x++) {
      if (x % k === 0) {
        count += 1;
        sum += x;
      }
    }
    return `${count} ${sum}`;
  },
  "digit-sum-and-reverse"(input) {
    let n = Number(input.trim());
    let digits = 0;
    let sum = 0;
    let rev = 0;
    do {
      const d = n % 10;
      digits += 1;
      sum += d;
      rev = rev * 10 + d;
      n = Math.floor(n / 10);
    } while (n > 0);
    return `${digits} ${sum} ${rev}`;
  },
  "sentinel-expense-total"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    let count = 0;
    let sum = 0;
    let maxVal = 0;
    for (const v of tokens) {
      if (v === 0) break;
      count += 1;
      sum += v;
      if (v > maxVal) maxVal = v;
    }
    return `${count} ${sum} ${maxVal}`;
  },
  "halving-steps-counter"(input) {
    let n = Number(input.trim());
    let steps = 0;
    do {
      n = Math.floor(n / 2);
      steps += 1;
    } while (n > 1);
    return `${steps} ${n}`;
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
  "skip-noisy-readings"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    let count = 0;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const v = tokens[1 + i];
      if (v < 0 || v > 100) continue;
      count += 1;
      sum += v;
    }
    return `${count} ${sum}`;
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
  "budget-cap-stop"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const budget = tokens[1];
    let bought = 0;
    let spent = 0;
    for (let i = 0; i < n; i++) {
      const price = tokens[2 + i];
      if (spent + price > budget) break;
      spent += price;
      bought += 1;
    }
    return `${bought} ${spent} ${budget - spent}`;
  },
  "prime-range-counter"(input) {
    const [L, R] = input.trim().split(/\s+/).map(Number);
    let count = 0;
    let sum = 0;
    for (let x = Math.max(2, L); x <= R; x++) {
      let prime = true;
      for (let d = 2; d * d <= x; d++) {
        if (x % d === 0) {
          prime = false;
          break;
        }
      }
      if (prime) {
        count += 1;
        sum += x;
      }
    }
    return `${count} ${sum}`;
  },
  "number-triangle-pyramid"(input) {
    const n = Number(input.trim());
    const rows = [];
    for (let r = 1; r <= n; r++) {
      const nums = [];
      for (let c = 1; c <= r; c++) nums.push(c);
      for (let c = r - 1; c >= 1; c--) nums.push(c);
      rows.push(nums.join(" "));
    }
    return rows.join("\n");
  },
  "checkerboard-grid-render"(input) {
    const [R, C] = input.trim().split(/\s+/).map(Number);
    const rows = [];
    let hashes = 0;
    for (let r = 0; r < R; r++) {
      let line = "";
      for (let c = 0; c < C; c++) {
        if ((r + c) % 2 === 0) {
          line += "#";
          hashes += 1;
        } else {
          line += ".";
        }
      }
      rows.push(line);
    }
    rows.push(String(hashes));
    return rows.join("\n");
  },
};

export const CC101_LESSON_7_MAPPINGS: readonly ProblemCurriculumMapping[] = [
  {
    slug: "range-multiple-sum",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["cc101-for-loop"],
    prerequisiteSlugs: ["passing-cutoff-checker"],
  },
  {
    slug: "digit-sum-and-reverse",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["cc101-while-loop"],
    prerequisiteSlugs: ["range-multiple-sum"],
  },
  {
    slug: "sentinel-expense-total",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["cc101-while-loop"],
    prerequisiteSlugs: ["digit-sum-and-reverse"],
  },
  {
    slug: "halving-steps-counter",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 3, isPrimary: true },
    ],
    topicSlugs: ["cc101-do-while-loop"],
    prerequisiteSlugs: ["digit-sum-and-reverse"],
  },
  {
    slug: "streak-power-table",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 4, isPrimary: true },
    ],
    topicSlugs: ["cc101-for-loop"],
    prerequisiteSlugs: ["range-multiple-sum"],
  },
  {
    slug: "skip-noisy-readings",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 5, isPrimary: true },
    ],
    topicSlugs: ["cc101-break-continue", "cc101-for-loop"],
    prerequisiteSlugs: ["streak-power-table"],
  },
  {
    slug: "step-stair-blueprint",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 6, isPrimary: true },
    ],
    topicSlugs: ["cc101-nested-loop"],
    prerequisiteSlugs: ["range-multiple-sum"],
  },
  {
    slug: "hollow-banner-box",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 7, isPrimary: true },
    ],
    topicSlugs: ["cc101-nested-loop"],
    prerequisiteSlugs: ["step-stair-blueprint"],
  },
  {
    slug: "budget-cap-stop",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 8, isPrimary: true },
    ],
    topicSlugs: ["cc101-break-continue"],
    prerequisiteSlugs: ["skip-noisy-readings"],
  },
  {
    slug: "prime-range-counter",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 9, isPrimary: true },
    ],
    topicSlugs: ["cc101-nested-loop", "cc101-break-continue"],
    prerequisiteSlugs: ["range-multiple-sum", "skip-noisy-readings"],
  },
  {
    slug: "number-triangle-pyramid",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 10, isPrimary: true },
    ],
    topicSlugs: ["cc101-nested-loop"],
    prerequisiteSlugs: ["step-stair-blueprint"],
  },
  {
    slug: "checkerboard-grid-render",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-iteration", orderIndex: 11, isPrimary: true },
    ],
    topicSlugs: ["cc101-nested-loop"],
    prerequisiteSlugs: ["hollow-banner-box"],
  },
];
