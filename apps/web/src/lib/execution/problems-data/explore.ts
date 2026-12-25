import type { CuratedProblemDefinition, ReferenceSolver } from "./types";

const ALL_LANGS = ["python", "cpp", "javascript"] as const;

function starters(hint: string, fallback: string) {
  return {
    python: [
      "import sys",
      "",
      "def solve() -> None:",
      "    data = sys.stdin.read().split()",
      "    if not data:",
      "        return",
      `    # ${hint}`,
      `    print(${JSON.stringify(fallback)})`,
      "",
      "if __name__ == '__main__':",
      "    solve()",
    ].join("\n"),
    cpp: [
      "#include <iostream>",
      "#include <vector>",
      "",
      "int main() {",
      "    std::ios::sync_with_stdio(false);",
      "    std::cin.tie(nullptr);",
      "",
      `    // ${hint}`,
      `    std::cout << ${JSON.stringify(fallback + "\n")};`,
      "    return 0;",
      "}",
    ].join("\n"),
    javascript: [
      'const fs = require("fs");',
      'const tokens = fs.readFileSync(0, "utf8").trim().split(/\\s+/);',
      "if (tokens.length > 0 && tokens[0].length > 0) {",
      `  // ${hint}`,
      `  console.log(${JSON.stringify(fallback)});`,
      "}",
    ].join("\n"),
  };
}

export const EXPLORE_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "room-booking-greedy",
    title: "Room Booking Greedy",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Apply earliest-finish-time greedy interval selection.",
      "Distinguish half-open meeting boundaries (`nextStart >= currentEnd`) from strict overlap.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A student org receives `n` half-open room reservation requests `[start, end)` (`start < end`). Two meetings do not overlap if the next starts at or after the previous ends (`start2 >= end1`).",
      "",
      "Compute the maximum number of non-overlapping meetings that can be scheduled in a single room.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Next `n` lines: two integers `start end`.",
      "",
      "### Output",
      "- Print a single integer: the maximum number of scheduled meetings.",
      "",
      "### Example Explanation",
      "- From `[1, 4)`, `[3, 5)`, `[0, 6)`, `[5, 7)`, `[8, 9)`: pick `[1, 4)`, `[5, 7)`, and `[8, 9)` for `3` meetings.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `0 <= start < end <= 10^9`"].join("\n"),
    starterCode: starters("Select maximum non-overlapping meetings", "0"),
    testCases: [
      { input: "5\n1 4\n3 5\n0 6\n5 7\n8 9\n", expectedOutput: "3\n", isHidden: false },
      { input: "3\n1 3\n3 5\n5 7\n", expectedOutput: "3\n", isHidden: false },
      { input: "1\n10 20\n", expectedOutput: "1\n", isHidden: true },
      { input: "4\n1 10\n2 3\n4 5\n6 7\n", expectedOutput: "3\n", isHidden: true },
      { input: "4\n0 5\n0 5\n0 5\n0 5\n", expectedOutput: "1\n", isHidden: true },
      { input: "6\n5 9\n1 2\n3 4\n0 6\n5 7\n8 9\n", expectedOutput: "4\n", isHidden: true },
      {
        input: "3\n0 1000000000\n0 500000000\n500000000 1000000000\n",
        expectedOutput: "2\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "coin-way-counter",
    title: "Coin Minimum Planner",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Formulate a bottom-up 1D dynamic programming transition for unbounded minimum coin change.",
      "Recognize why greedy denomination selection fails on non-canonical coin systems.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given `m` distinct positive coin denominations (each usable arbitrarily many times) and a target sum `S`, compute the minimum number of coins required to make exact sum `S`, or `-1` if `S` cannot be formed.",
      "",
      "### Input",
      "- Line 1: two integers `m S`.",
      "- Line 2: `m` distinct positive integers.",
      "",
      "### Output",
      "- Print the minimum number of coins, or `-1`.",
      "",
      "### Example Explanation",
      "- With coins `[1, 3, 4]` and `S = 6`, greedy picks `4 + 1 + 1` (3 coins), while DP finds `3 + 3` (`2` coins).",
    ].join("\n"),
    constraintsMd: ["- `1 <= m <= 50`", "- `0 <= S <= 10,000`", "- `1 <= coin[i] <= 10,000`"].join(
      "\n",
    ),
    starterCode: starters("Compute minimum coins to reach S or -1", "-1"),
    testCases: [
      { input: "3 6\n1 3 4\n", expectedOutput: "2\n", isHidden: false },
      { input: "2 7\n2 4\n", expectedOutput: "-1\n", isHidden: false },
      { input: "3 0\n2 5 10\n", expectedOutput: "0\n", isHidden: false },
      { input: "1 9\n3\n", expectedOutput: "3\n", isHidden: true },
      { input: "4 11\n1 5 6 8\n", expectedOutput: "2\n", isHidden: true },
      { input: "3 100\n7 11 13\n", expectedOutput: "8\n", isHidden: true },
      { input: "2 1\n5 10\n", expectedOutput: "-1\n", isHidden: true },
      { input: "3 23\n2 5 10\n", expectedOutput: "6\n", isHidden: true },
    ],
  },
  {
    slug: "coprime-range-sieve",
    title: "Prime Range Sieve",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Precompute prime numbers with the Sieve of Eratosthenes in O(N log log N).",
      "Answer multiple range-count queries in O(1) each using prefix sums.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given `q` inclusive integer ranges `[L, R]`, print the number of prime integers `p` with `L <= p <= R` for each query.",
      "",
      "### Input",
      "- Line 1: integer `q`.",
      "- Next `q` lines: two integers `L R`.",
      "",
      "### Output",
      "- Print `q` lines, each containing the prime count in `[L, R]`.",
      "",
      "### Example Explanation",
      "- In `[1, 10]`, the primes are `2, 3, 5, 7` -> `4`. In `[14, 16]`, there are `0` primes.",
    ].join("\n"),
    constraintsMd: ["- `1 <= q <= 50,000`", "- `1 <= L <= R <= 200,000`"].join("\n"),
    starterCode: starters("Count primes in each [L, R] query", "0"),
    testCases: [
      { input: "2\n1 10\n14 16\n", expectedOutput: "4\n0\n", isHidden: false },
      { input: "3\n2 2\n1 1\n10 20\n", expectedOutput: "1\n0\n4\n", isHidden: false },
      { input: "1\n1 100\n", expectedOutput: "25\n", isHidden: true },
      { input: "2\n97 97\n98 100\n", expectedOutput: "1\n0\n", isHidden: true },
      { input: "2\n1 1000\n1001 2000\n", expectedOutput: "168\n135\n", isHidden: true },
      { input: "2\n1 200000\n199990 200000\n", expectedOutput: "17984\n1\n", isHidden: true },
      { input: "3\n2 3\n4 5\n6 7\n", expectedOutput: "2\n1\n1\n", isHidden: true },
    ],
  },
  {
    slug: "unique-signal-xor",
    title: "Unique Signal XOR",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Use bitwise XOR self-cancellation (`x ^ x == 0`) to isolate an unpaired value.",
      "Achieve O(n) time and O(1) auxiliary space without auxiliary hash tables.",
    ],
    conceptPracticeNote:
      "Concept practice: bitwise XOR solves this in O(1) extra space; input/output judging verifies correctness and runtime limits without enforcing a specific internal operator.",
    statementMd: [
      "A telemetry stream contains `n` integers (`n` is odd) where every sensor ID appears an even number of times except for exactly one unpaired ID that appears an odd number of times.",
      "",
      "Find and print that unique sensor ID.",
      "",
      "### Input",
      "- Line 1: odd integer `n`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Print the single unpaired integer.",
      "",
      "### Example Explanation",
      "- In `[4, 1, 2, 1, 2]`, `1` and `2` cancel out, leaving `4`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 200,001` (`n` is odd)", "- `-10^9 <= a[i] <= 10^9`"].join("\n"),
    starterCode: starters("Find the single unpaired integer using XOR", "0"),
    testCases: [
      { input: "5\n4 1 2 1 2\n", expectedOutput: "4\n", isHidden: false },
      { input: "1\n-7\n", expectedOutput: "-7\n", isHidden: false },
      { input: "3\n0 99 0\n", expectedOutput: "99\n", isHidden: true },
      { input: "7\n5 5 5 -10 -10 8 8\n", expectedOutput: "5\n", isHidden: true },
      {
        input: "5\n-1000000000 42 -1000000000 42 -999999999\n",
        expectedOutput: "-999999999\n",
        isHidden: true,
      },
      { input: "9\n1 2 3 4 5 4 3 2 1\n", expectedOutput: "5\n", isHidden: true },
      { input: "3\n7 7 0\n", expectedOutput: "0\n", isHidden: true },
    ],
  },
];

export const EXPLORE_SOLVERS: Record<string, ReferenceSolver> = {
  "room-booking-greedy"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const items = [];
    for (let i = 0; i < n; i++) {
      items.push([tokens[1 + 2 * i], tokens[2 + 2 * i]]);
    }
    items.sort((a, b) => (a[1] !== b[1] ? a[1] - b[1] : a[0] - b[0]));
    let count = 0;
    let lastEnd = -Infinity;
    for (const [s, e] of items) {
      if (s >= lastEnd) {
        count += 1;
        lastEnd = e;
      }
    }
    return String(count);
  },
  "coin-way-counter"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const m = tokens[0];
    const S = tokens[1];
    const coins = tokens.slice(2, 2 + m);
    const INF = 1e9;
    const dp = new Array(S + 1).fill(INF);
    dp[0] = 0;
    for (const c of coins) {
      for (let v = c; v <= S; v++) {
        if (dp[v - c] + 1 < dp[v]) dp[v] = dp[v - c] + 1;
      }
    }
    return dp[S] >= INF ? "-1" : String(dp[S]);
  },
  "coprime-range-sieve"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const q = tokens[0];
    const queries = [];
    let maxR = 2;
    for (let i = 0; i < q; i++) {
      const l = tokens[1 + 2 * i];
      const r = tokens[2 + 2 * i];
      queries.push([l, r]);
      if (r > maxR) maxR = r;
    }
    const isPrime = new Uint8Array(maxR + 1);
    isPrime.fill(1);
    isPrime[0] = 0;
    isPrime[1] = 0;
    for (let p = 2; p * p <= maxR; p++) {
      if (isPrime[p]) {
        for (let m = p * p; m <= maxR; m += p) isPrime[m] = 0;
      }
    }
    const pref = new Int32Array(maxR + 1);
    for (let i = 1; i <= maxR; i++) pref[i] = pref[i - 1] + isPrime[i];
    return queries.map(([l, r]) => String(pref[r] - pref[l - 1])).join("\n");
  },
  "unique-signal-xor"(input) {
    const tokens = input.trim().split(/\s+/).map(BigInt);
    const n = Number(tokens[0]);
    let acc = 0n;
    for (let i = 0; i < n; i++) acc ^= tokens[1 + i];
    return acc.toString();
  },
};
