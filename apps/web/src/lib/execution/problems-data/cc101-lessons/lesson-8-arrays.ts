import type { CuratedProblemDefinition, ProblemCurriculumMapping, ReferenceSolver } from "../types";
import { CC101_LANGS, cc101Starters } from "./helpers";

/**
 * CC101 Lesson 8 — Arrays (12 problems: 3 audited existing + 9 new)
 * Coverage: Arrays, One Dimensional Arrays, Multi Dimensional Arrays, Array Traversal.
 * All new problems keep bounds sized for plain C++ fixed arrays (int a[1000], int g[40][40])
 * so beginners never need std::vector, pointers, or advanced STL.
 */
export const CC101_LESSON_8_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "array-reverse-printer",
    title: "Array Reverse Printer",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Store `n` integers in a one-dimensional array and traverse it backwards from `n - 1` down to `0`.",
      "Accumulate elements located at even 0-based indices (`0, 2, 4, ...`).",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Read `n` integers into a 1D array `a[0..n-1]`.",
      "",
      "Print:",
      "- Line 1: the `n` elements in reverse order (`a[n-1] ... a[0]`) separated by spaces.",
      "- Line 2: the sum of elements at even 0-based indices (`a[0] + a[2] + ...`).",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Line 1: reversed array values.",
      "- Line 2: integer sum of even-indexed elements.",
      "",
      "### Example Explanation",
      "- For `[10, 20, 30, 40]`, reverse is `40 30 20 10`, and even indices (`0, 2`) sum to `10 + 30 = 40`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 1,000`", "- `-100,000 <= a[i] <= 100,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Store n integers in a plain array, print reversed, then print even-index sum",
      defaultOutput: "0\n0",
    }),
    testCases: [
      { input: "4\n10 20 30 40\n", expectedOutput: "40 30 20 10\n40\n", isHidden: false },
      { input: "5\n1 2 3 4 5\n", expectedOutput: "5 4 3 2 1\n9\n", isHidden: false },
      { input: "1\n-7\n", expectedOutput: "-7\n-7\n", isHidden: true },
      { input: "2\n5 9\n", expectedOutput: "9 5\n5\n", isHidden: true },
      { input: "6\n-3 8 -2 4 5 -1\n", expectedOutput: "-1 5 4 -2 8 -3\n0\n", isHidden: true },
      {
        input: "3\n100000 -100000 100000\n",
        expectedOutput: "100000 -100000 100000\n200000\n",
        isHidden: true,
      },
      { input: "4\n0 1 0 2\n", expectedOutput: "2 0 1 0\n0\n", isHidden: true },
    ],
  },
  {
    slug: "target-index-finder",
    title: "Target Index Finder",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Traverse a 1D array to locate the first occurrence, last occurrence, and frequency of a target value.",
      "Handle missing targets cleanly using sentinel `-1` indices.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an array of `n` integers and a `target` integer, scan the array to find:",
      "- `firstIdx`: 0-based index of the first occurrence of `target` (or `-1` if absent)",
      "- `lastIdx`: 0-based index of the last occurrence of `target` (or `-1` if absent)",
      "- `count`: total occurrences of `target`",
      "",
      "### Input",
      "- Line 1: two integers `n target`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Print `firstIdx lastIdx count` separated by single spaces.",
      "",
      "### Example Explanation",
      "- In `[5, 2, 7, 2, 9, 2]`, `2` appears first at index `1`, last at index `5`, and `3` times total -> `1 5 3`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 1,000`", "- `-10^6 <= a[i], target <= 10^6`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Scan the array to track first index, last index, and count of target",
      defaultOutput: "-1 -1 0",
    }),
    testCases: [
      { input: "6 2\n5 2 7 2 9 2\n", expectedOutput: "1 5 3\n", isHidden: false },
      { input: "4 8\n1 3 5 7\n", expectedOutput: "-1 -1 0\n", isHidden: false },
      { input: "1 42\n42\n", expectedOutput: "0 0 1\n", isHidden: true },
      { input: "5 0\n0 0 0 0 0\n", expectedOutput: "0 4 5\n", isHidden: true },
      { input: "5 -3\n-3 1 2 3 4\n", expectedOutput: "0 0 1\n", isHidden: true },
      { input: "5 9\n1 2 3 4 9\n", expectedOutput: "4 4 1\n", isHidden: true },
      { input: "6 -10\n-10 5 -10 5 -10 5\n", expectedOutput: "0 4 3\n", isHidden: true },
    ],
  },
  {
    slug: "score-above-average",
    title: "Score Above Average",
    difficulty: "easy",
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Store and traverse a 1D array in two passes (aggregation followed by filtering).",
      "Compare values against an average exactly using 64-bit integer cross-multiplication (`score * n > sum`).",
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
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Read scores into an array (use static long long scores[100000]), then print above, min, max",
      defaultOutput: "0 0 0",
    }),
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
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Manipulate 1D array indices with modular arithmetic (`(i + k) % n`).",
      "Handle shift counts larger than array length efficiently in one traversal.",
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
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Store array elements and print a[(i + (k % n)) % n] for i = 0..n-1",
      defaultOutput: "0",
    }),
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
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Traverse interior 1D array indices (`1..n-2`) safely without out-of-bounds access.",
      "Handle empty match results cleanly by printing `NONE`.",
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
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Scan interior indices 1..n-2 and print strict spikes or NONE",
      defaultOutput: "NONE",
    }),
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
  {
    slug: "second-largest-distinct",
    title: "Second Largest Distinct",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Find the maximum and strictly second-largest distinct element by traversing a 1D array.",
      "Handle duplicate maxima and negative values accurately without sorting.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an array of `n` integers, find the largest value `firstMax` and the largest value strictly less than `firstMax` (`secondMax`).",
      "",
      "If all elements in the array are equal (so no strictly smaller value exists), print `<firstMax> NONE`.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Print `firstMax secondMax` or `firstMax NONE`.",
      "",
      "### Example Explanation",
      "- In `[9, 4, 9, 7, 2]`, the largest value is `9` and the next distinct value below `9` is `7` -> `9 7`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 1,000`", "- `-10^6 <= a[i] <= 10^6`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Find max in pass 1, then largest value < max in pass 2 (or NONE)",
      defaultOutput: "0 NONE",
    }),
    testCases: [
      { input: "5\n9 4 9 7 2\n", expectedOutput: "9 7\n", isHidden: false },
      { input: "3\n5 5 5\n", expectedOutput: "5 NONE\n", isHidden: false },
      { input: "1\n-10\n", expectedOutput: "-10 NONE\n", isHidden: true },
      { input: "4\n-10 -20 -5 -5\n", expectedOutput: "-5 -10\n", isHidden: true },
      { input: "2\n1 2\n", expectedOutput: "2 1\n", isHidden: true },
      { input: "5\n100 99 98 97 96\n", expectedOutput: "100 99\n", isHidden: true },
      { input: "4\n-1000000 1000000 0 1000000\n", expectedOutput: "1000000 0\n", isHidden: true },
    ],
  },
  {
    slug: "prefix-running-totals",
    title: "Prefix Running Totals",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Build a derived 1D array `prefix[i]` where each entry equals the running sum `a[0] + ... + a[i]`.",
      "Identify the index where the cumulative sum reaches its peak.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an array `a` of `n` integers representing net daily changes, construct the running-total array `p` where `p[0] = a[0]` and `p[i] = p[i - 1] + a[i]` for `i >= 1`.",
      "",
      "Print:",
      "- Line 1: `p[0] p[1] ... p[n - 1]` separated by spaces.",
      "- Line 2: the maximum value in `p` and the earliest 0-based index where it occurs.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Line 1: `n` prefix sums.",
      "- Line 2: `maxPrefix earliestIndex`.",
      "",
      "### Example Explanation",
      "- For `[3, -1, 4, -2]`, prefix sums are `3 2 6 4`, peaking at `6` at index `2`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 1,000`", "- `-100,000 <= a[i] <= 100,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Compute prefix sum array p[0..n-1] and find its earliest maximum",
      defaultOutput: "0\n0 0",
    }),
    testCases: [
      { input: "4\n3 -1 4 -2\n", expectedOutput: "3 2 6 4\n6 2\n", isHidden: false },
      { input: "3\n-5 -2 -1\n", expectedOutput: "-5 -7 -8\n-5 0\n", isHidden: false },
      { input: "1\n12\n", expectedOutput: "12\n12 0\n", isHidden: true },
      { input: "4\n2 0 0 -1\n", expectedOutput: "2 2 2 1\n2 0\n", isHidden: true },
      { input: "5\n1 2 3 4 5\n", expectedOutput: "1 3 6 10 15\n15 4\n", isHidden: true },
      { input: "4\n-10 10 -10 10\n", expectedOutput: "-10 0 -10 0\n0 1\n", isHidden: true },
      {
        input: "3\n100000 100000 -50000\n",
        expectedOutput: "100000 200000 150000\n200000 1\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "adjacent-diff-peaks",
    title: "Adjacent Diff Peaks",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Traverse adjacent pairs `(a[i - 1], a[i])` in a 1D array safely.",
      "Track the earliest maximum absolute jump and count strictly increasing steps.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given `n` (`n >= 2`) elevation readings `a[0..n-1]`, inspect every adjacent transition from index `i - 1` to `i` (`1 <= i <= n - 1`):",
      "- `maxJump`: the maximum value of `abs(a[i] - a[i - 1])`",
      "- `jumpIndex`: the earliest 0-based index `i` achieving `maxJump`",
      "- `upSteps`: how many transitions satisfy `a[i] > a[i - 1]`",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Print three space-separated integers: `maxJump jumpIndex upSteps`.",
      "",
      "### Example Explanation",
      "- In `[10, 14, 5, 14]`: jumps are `4` (`i=1`), `9` (`i=2`), `9` (`i=3`); earliest max jump is `9` at `i=2`, with `2` upward steps (`10->14`, `5->14`).",
    ].join("\n"),
    constraintsMd: ["- `2 <= n <= 1,000`", "- `-10^6 <= a[i] <= 10^6`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "cmath"],
      hint: "Store readings in an array and scan transitions i = 1..n-1",
      defaultOutput: "0 1 0",
    }),
    testCases: [
      { input: "4\n10 14 5 14\n", expectedOutput: "9 2 2\n", isHidden: false },
      { input: "3\n7 7 7\n", expectedOutput: "0 1 0\n", isHidden: false },
      { input: "2\n-5 15\n", expectedOutput: "20 1 1\n", isHidden: true },
      { input: "5\n1 2 3 4 5\n", expectedOutput: "1 1 4\n", isHidden: true },
      { input: "5\n50 40 30 20 10\n", expectedOutput: "10 1 0\n", isHidden: true },
      { input: "5\n0 3 -7 2 12\n", expectedOutput: "10 2 3\n", isHidden: true },
      { input: "3\n-1000000 1000000 0\n", expectedOutput: "2000000 1 1\n", isHidden: true },
    ],
  },
  {
    slug: "matrix-row-col-sums",
    title: "Matrix Row and Column Sums",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Declare and populate a 2D array (`int grid[40][40]`) using nested loops.",
      "Traverse a 2D array both row-by-row and column-by-column.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an `R` by `C` matrix of integers stored in a 2D array, compute:",
      "- Line 1: the `R` row sums (`row 0` through `row R - 1`) separated by spaces.",
      "- Line 2: the `C` column sums (`col 0` through `col C - 1`) separated by spaces.",
      "",
      "### Input",
      "- Line 1: two integers `R C`.",
      "- Next `R` lines: `C` space-separated integers per row.",
      "",
      "### Output",
      "- Line 1: `R` space-separated row sums.",
      "- Line 2: `C` space-separated column sums.",
      "",
      "### Example Explanation",
      "- For `[[1, 2, 3], [4, 5, 6]]`, row sums are `6 15` and column sums are `5 7 9`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= R, C <= 40`", "- `-10,000 <= grid[r][c] <= 10,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Read into int grid[40][40], print row sums on line 1 and col sums on line 2",
      defaultOutput: "0\n0",
    }),
    testCases: [
      { input: "2 3\n1 2 3\n4 5 6\n", expectedOutput: "6 15\n5 7 9\n", isHidden: false },
      { input: "1 4\n5 -2 3 4\n", expectedOutput: "10\n5 -2 3 4\n", isHidden: false },
      { input: "3 1\n7\n-3\n2\n", expectedOutput: "7 -3 2\n6\n", isHidden: true },
      { input: "1 1\n42\n", expectedOutput: "42\n42\n", isHidden: true },
      { input: "3 3\n1 0 -1\n2 0 -2\n3 0 -3\n", expectedOutput: "0 0 0\n6 0 -6\n", isHidden: true },
      { input: "2 2\n-10 -20\n-30 -40\n", expectedOutput: "-30 -70\n-40 -60\n", isHidden: true },
      {
        input: "3 2\n10 20\n30 40\n50 60\n",
        expectedOutput: "30 70 110\n90 120\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "matrix-diagonal-balance",
    title: "Matrix Diagonal Balance",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Index the primary diagonal (`grid[i][i]`) and secondary diagonal (`grid[i][n - 1 - i]`) of a square 2D array.",
      "Compute the absolute difference between diagonal sums cleanly.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an `N` by `N` square integer matrix stored in a 2D array, compute:",
      "- `primarySum`: sum of `grid[i][i]` for `0 <= i < N`",
      "- `secondarySum`: sum of `grid[i][N - 1 - i]` for `0 <= i < N`",
      "- `diff`: `abs(primarySum - secondarySum)`",
      "",
      "### Input",
      "- Line 1: integer `N`.",
      "- Next `N` lines: `N` space-separated integers per row.",
      "",
      "### Output",
      "- Print three space-separated integers: `primarySum secondarySum diff`.",
      "",
      "### Example Explanation",
      "- For `[[2, 3, 1], [4, 5, 6], [7, 8, 9]]`, primary is `2 + 5 + 9 = 16`, secondary is `1 + 5 + 7 = 13`, diff is `3`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= N <= 40`", "- `-10,000 <= grid[r][c] <= 10,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "cmath"],
      hint: "Read N x N 2D array and sum primary (i,i) and secondary (i,N-1-i) diagonals",
      defaultOutput: "0 0 0",
    }),
    testCases: [
      { input: "3\n2 3 1\n4 5 6\n7 8 9\n", expectedOutput: "16 13 3\n", isHidden: false },
      { input: "2\n5 1\n2 4\n", expectedOutput: "9 3 6\n", isHidden: false },
      { input: "1\n-8\n", expectedOutput: "-8 -8 0\n", isHidden: true },
      { input: "3\n1 1 1\n1 1 1\n1 1 1\n", expectedOutput: "3 3 0\n", isHidden: true },
      { input: "2\n-10 5\n5 -10\n", expectedOutput: "-20 10 30\n", isHidden: true },
      {
        input: "4\n1 0 0 4\n0 2 3 0\n0 3 2 0\n4 0 0 1\n",
        expectedOutput: "6 14 8\n",
        isHidden: true,
      },
      { input: "3\n10 20 30\n40 50 60\n70 80 90\n", expectedOutput: "150 150 0\n", isHidden: true },
    ],
  },
  {
    slug: "matrix-transpose-view",
    title: "Matrix Transpose View",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Read an `R x C` 2D array and output its `C x R` transpose by swapping row and column traversal order.",
      "Avoid row/column bound mix-ups on rectangular matrices.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an `R` by `C` integer matrix `grid`, print its `C` by `R` transpose where entry `(c, r)` of the output equals `grid[r][c]`.",
      "",
      "### Input",
      "- Line 1: two integers `R C`.",
      "- Next `R` lines: `C` space-separated integers.",
      "",
      "### Output",
      "- Print `C` lines, each containing `R` space-separated integers.",
      "",
      "### Example Explanation",
      "- Transposing `2 x 3` matrix `[[1, 2, 3], [4, 5, 6]]` yields 3 rows: `1 4`, `2 5`, `3 6`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= R, C <= 40`", "- `-10,000 <= grid[r][c] <= 10,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Read grid[R][C] and print C rows of grid[r][c] for r = 0..R-1",
      defaultOutput: "0",
    }),
    testCases: [
      { input: "2 3\n1 2 3\n4 5 6\n", expectedOutput: "1 4\n2 5\n3 6\n", isHidden: false },
      { input: "1 3\n9 8 7\n", expectedOutput: "9\n8\n7\n", isHidden: false },
      { input: "3 1\n4\n5\n6\n", expectedOutput: "4 5 6\n", isHidden: true },
      { input: "1 1\n-5\n", expectedOutput: "-5\n", isHidden: true },
      { input: "2 2\n1 2\n3 4\n", expectedOutput: "1 3\n2 4\n", isHidden: true },
      { input: "3 2\n-1 2\n3 -4\n5 6\n", expectedOutput: "-1 3 5\n2 -4 6\n", isHidden: true },
      {
        input: "3 3\n1 2 3\n4 5 6\n7 8 9\n",
        expectedOutput: "1 4 7\n2 5 8\n3 6 9\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "matrix-saddle-count",
    title: "Matrix Saddle Count",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Precompute row maximums and column minimums in 1D helper arrays from a 2D array.",
      "Combine 2D traversal with row/column condition checks cleanly.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "In an `R` by `C` integer matrix `grid`, a cell `(r, c)` is a saddle point if its value `grid[r][c]` is the maximum in row `r` (`grid[r][c] >= grid[r][j]` for all `j`) AND the minimum in column `c` (`grid[r][c] <= grid[i][c]` for all `i`).",
      "",
      "Compute the total number of saddle points in `grid` and the sum of their values.",
      "",
      "### Input",
      "- Line 1: two integers `R C`.",
      "- Next `R` lines: `C` space-separated integers.",
      "",
      "### Output",
      "- Print two space-separated integers: `saddleCount saddleSum`.",
      "",
      "### Example Explanation",
      "- In `[[3, 7, 8], [9, 11, 13], [15, 16, 17]]`, cell `(0, 2) = 8` is max of row 0 (`3, 7, 8`) and min of col 2 (`8, 13, 17`), so output `1 8`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= R, C <= 40`", "- `-10,000 <= grid[r][c] <= 10,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Compute rowMax[40] and colMin[40], then count cells equal to both",
      defaultOutput: "0 0",
    }),
    testCases: [
      {
        input: "3 3\n3 7 8\n9 11 13\n15 16 17\n",
        expectedOutput: "1 8\n",
        isHidden: false,
      },
      {
        input: "2 2\n1 2\n4 3\n",
        expectedOutput: "1 2\n",
        isHidden: false,
      },
      {
        input: "2 2\n1 5\n5 1\n",
        expectedOutput: "0 0\n",
        isHidden: false,
      },
      {
        input: "1 1\n-4\n",
        expectedOutput: "1 -4\n",
        isHidden: true,
      },
      {
        input: "2 3\n5 5 5\n5 5 5\n",
        expectedOutput: "6 30\n",
        isHidden: true,
      },
      {
        input: "1 4\n2 9 4 9\n",
        expectedOutput: "2 18\n",
        isHidden: true,
      },
      {
        input: "3 1\n10\n-3\n4\n",
        expectedOutput: "1 -3\n",
        isHidden: true,
      },
      {
        input: "3 3\n10 20 15\n30 25 20\n5 18 12\n",
        expectedOutput: "1 18\n",
        isHidden: true,
      },
    ],
  },
];

export const CC101_LESSON_8_SOLVERS: Record<string, ReferenceSolver> = {
  "array-reverse-printer"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const arr = tokens.slice(1, 1 + n);
    let evenSum = 0;
    for (let i = 0; i < n; i += 2) evenSum += arr[i];
    return `${[...arr].reverse().join(" ")}\n${evenSum}`;
  },
  "target-index-finder"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const target = tokens[1];
    let first = -1;
    let last = -1;
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (tokens[2 + i] === target) {
        if (first === -1) first = i;
        last = i;
        count += 1;
      }
    }
    return `${first} ${last} ${count}`;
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
  "second-largest-distinct"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const arr = tokens.slice(1, 1 + n);
    let maxVal = arr[0];
    for (const v of arr) if (v > maxVal) maxVal = v;
    let second: number | null = null;
    for (const v of arr) {
      if (v < maxVal && (second === null || v > second)) second = v;
    }
    return second === null ? `${maxVal} NONE` : `${maxVal} ${second}`;
  },
  "prefix-running-totals"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const prefix: number[] = [];
    let running = 0;
    let bestVal = -Infinity;
    let bestIdx = 0;
    for (let i = 0; i < n; i++) {
      running += tokens[1 + i];
      prefix.push(running);
      if (running > bestVal) {
        bestVal = running;
        bestIdx = i;
      }
    }
    return `${prefix.join(" ")}\n${bestVal} ${bestIdx}`;
  },
  "adjacent-diff-peaks"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const arr = tokens.slice(1, 1 + n);
    let maxJump = -1;
    let jumpIdx = 1;
    let upSteps = 0;
    for (let i = 1; i < n; i++) {
      const diff = Math.abs(arr[i] - arr[i - 1]);
      if (diff > maxJump) {
        maxJump = diff;
        jumpIdx = i;
      }
      if (arr[i] > arr[i - 1]) upSteps += 1;
    }
    return `${maxJump} ${jumpIdx} ${upSteps}`;
  },
  "matrix-row-col-sums"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const R = tokens[0];
    const C = tokens[1];
    const rowSums = Array<number>(R).fill(0);
    const colSums = Array<number>(C).fill(0);
    let idx = 2;
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const v = tokens[idx++];
        rowSums[r] += v;
        colSums[c] += v;
      }
    }
    return `${rowSums.join(" ")}\n${colSums.join(" ")}`;
  },
  "matrix-diagonal-balance"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const N = tokens[0];
    let primary = 0;
    let secondary = 0;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const v = tokens[1 + r * N + c];
        if (r === c) primary += v;
        if (r + c === N - 1) secondary += v;
      }
    }
    return `${primary} ${secondary} ${Math.abs(primary - secondary)}`;
  },
  "matrix-transpose-view"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const R = tokens[0];
    const C = tokens[1];
    const grid: number[][] = [];
    let idx = 2;
    for (let r = 0; r < R; r++) {
      const row: number[] = [];
      for (let c = 0; c < C; c++) row.push(tokens[idx++]);
      grid.push(row);
    }
    const out: string[] = [];
    for (let c = 0; c < C; c++) {
      const line: number[] = [];
      for (let r = 0; r < R; r++) line.push(grid[r][c]);
      out.push(line.join(" "));
    }
    return out.join("\n");
  },
  "matrix-saddle-count"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const R = tokens[0];
    const C = tokens[1];
    const grid: number[][] = [];
    let idx = 2;
    for (let r = 0; r < R; r++) {
      const row: number[] = [];
      for (let c = 0; c < C; c++) row.push(tokens[idx++]);
      grid.push(row);
    }
    const rowMax = grid.map((row) => Math.max(...row));
    const colMin = Array.from({ length: C }, (_, c) => Math.min(...grid.map((row) => row[c])));
    let count = 0;
    let sum = 0;
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        if (grid[r][c] === rowMax[r] && grid[r][c] === colMin[c]) {
          count += 1;
          sum += grid[r][c];
        }
      }
    }
    return `${count} ${sum}`;
  },
};

export const CC101_LESSON_8_MAPPINGS: readonly ProblemCurriculumMapping[] = [
  {
    slug: "array-reverse-printer",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["cc101-1d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["streak-power-table"],
  },
  {
    slug: "target-index-finder",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["cc101-1d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["array-reverse-printer"],
  },
  {
    slug: "score-above-average",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["cc101-1d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["array-reverse-printer"],
  },
  {
    slug: "shelf-left-shift",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 3, isPrimary: true },
    ],
    topicSlugs: ["cc101-1d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["score-above-average"],
  },
  {
    slug: "sensor-spike-filter",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 4, isPrimary: true },
    ],
    topicSlugs: ["cc101-1d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["score-above-average"],
  },
  {
    slug: "second-largest-distinct",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 5, isPrimary: true },
    ],
    topicSlugs: ["cc101-1d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["target-index-finder"],
  },
  {
    slug: "prefix-running-totals",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 6, isPrimary: true },
    ],
    topicSlugs: ["cc101-1d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["array-reverse-printer"],
  },
  {
    slug: "adjacent-diff-peaks",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 7, isPrimary: true },
    ],
    topicSlugs: ["cc101-1d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["sensor-spike-filter"],
  },
  {
    slug: "matrix-row-col-sums",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 8, isPrimary: true },
    ],
    topicSlugs: ["cc101-2d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["score-above-average", "hollow-banner-box"],
  },
  {
    slug: "matrix-diagonal-balance",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 9, isPrimary: true },
    ],
    topicSlugs: ["cc101-2d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["matrix-row-col-sums"],
  },
  {
    slug: "matrix-transpose-view",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 10, isPrimary: true },
    ],
    topicSlugs: ["cc101-2d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["matrix-row-col-sums"],
  },
  {
    slug: "matrix-saddle-count",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-arrays", orderIndex: 11, isPrimary: true },
    ],
    topicSlugs: ["cc101-2d-arrays", "cc101-array-traversal"],
    prerequisiteSlugs: ["matrix-row-col-sums"],
  },
];
