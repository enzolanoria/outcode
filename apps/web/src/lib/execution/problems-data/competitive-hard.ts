import type { CuratedProblemDefinition, ReferenceSolver } from "./types";

const ALL_LANGS = ["python", "cpp", "javascript"] as const;

function hardStarters(hint: string) {
  return {
    python: [
      "import sys",
      "",
      "def solve() -> None:",
      "    data = sys.stdin.read().split()",
      "    if not data:",
      "        return",
      `    # TODO: ${hint}`,
      "",
      "if __name__ == '__main__':",
      "    solve()",
    ].join("\n"),
    cpp: [
      "#include <iostream>",
      "#include <vector>",
      "#include <string>",
      "",
      "int main() {",
      "    std::ios::sync_with_stdio(false);",
      "    std::cin.tie(nullptr);",
      "",
      `    // TODO: ${hint}`,
      "    return 0;",
      "}",
    ].join("\n"),
    javascript: [
      'const fs = require("fs");',
      'const tokens = fs.readFileSync(0, "utf8").trim().split(/\\s+/);',
      "if (tokens.length > 0 && tokens[0].length > 0) {",
      `  // TODO: ${hint}`,
      "}",
    ].join("\n"),
  };
}

export const COMPETITIVE_HARD_PROBLEMS: readonly CuratedProblemDefinition[] = [
  // =========================================================================
  // Graph Traversal (2)
  // =========================================================================
  {
    slug: "bipartite-shift-split",
    title: "Bipartite Shift Split",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Test graph bipartiteness across all connected components using BFS/DFS 2-coloring.",
      "Maximize one partition side independently per component while detecting odd cycles and self-loops.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A lab schedules `n` engineers (labeled `1` to `n`) into two shifts: Shift 1 and Shift 2. You are given `m` undirected conflict pairs `(u, v)` meaning engineer `u` and engineer `v` cannot be placed in the same shift.",
      "",
      "Determine whether a valid split exists. If no valid split exists, print `-1`. Otherwise, print the maximum number of engineers that can be assigned to Shift 1.",
      "",
      "### Input",
      "- Line 1: two integers `n m`.",
      "- Next `m` lines: two integers `u v` (`1 <= u, v <= n`). Duplicate edges or self-loops may appear.",
      "",
      "### Output",
      "- Print a single integer: the maximum size of Shift 1, or `-1` if impossible.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `0 <= m <= 200,000`", "- `1 <= u, v <= n`"].join(
      "\n",
    ),
    starterCode: hardStarters("2-color every component and sum max(sideA, sideB), or print -1"),
    testCases: [
      { input: "4 3\n1 2\n2 3\n3 4\n", expectedOutput: "2\n", isHidden: false },
      { input: "3 3\n1 2\n2 3\n3 1\n", expectedOutput: "-1\n", isHidden: false },
      { input: "5 0\n", expectedOutput: "5\n", isHidden: true },
      { input: "5 3\n1 2\n1 3\n4 5\n", expectedOutput: "3\n", isHidden: true },
      { input: "4 2\n1 1\n2 3\n", expectedOutput: "-1\n", isHidden: true },
      { input: "6 5\n1 2\n1 3\n1 4\n1 5\n5 6\n", expectedOutput: "4\n", isHidden: true },
      { input: "4 4\n1 2\n2 3\n3 4\n4 1\n", expectedOutput: "2\n", isHidden: true },
      { input: "7 5\n1 2\n1 2\n3 4\n4 5\n6 7\n", expectedOutput: "4\n", isHidden: true },
    ],
  },
  {
    slug: "critical-relay-bridges",
    title: "Critical Relay Bridges",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Compute DFS discovery and low-link values (Tarjan's algorithm) to identify all graph bridges in O(n + m).",
      "Handle parallel edges and disconnected graphs correctly by tracking edge IDs rather than parent vertices alone.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "An undirected network has `n` routers (labeled `1` to `n`) and `m` cable links. A link is a critical bridge if removing that single link strictly increases the number of connected components in the network.",
      "",
      "Note: If two routers are connected by parallel (duplicate) links, neither parallel link is a bridge.",
      "",
      "Find all critical bridges and output them in canonical sorted order.",
      "",
      "### Input",
      "- Line 1: two integers `n m`.",
      "- Next `m` lines: two integers `u v` (`1 <= u, v <= n`).",
      "",
      "### Output",
      "- Line 1: integer `k`, the number of critical bridges.",
      "- Next `k` lines: each bridge as `u v` with `u < v`, sorted ascending by `u` then `v`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 50,000`", "- `0 <= m <= 100,000`", "- `1 <= u, v <= n`"].join(
      "\n",
    ),
    starterCode: hardStarters("Find all bridges with Tarjan low-link DFS and print sorted pairs"),
    testCases: [
      { input: "4 4\n1 2\n2 3\n3 1\n3 4\n", expectedOutput: "1\n3 4\n", isHidden: false },
      { input: "3 2\n1 2\n2 3\n", expectedOutput: "2\n1 2\n2 3\n", isHidden: false },
      { input: "3 3\n1 2\n2 3\n3 1\n", expectedOutput: "0\n", isHidden: true },
      { input: "4 4\n1 2\n1 2\n2 3\n3 4\n", expectedOutput: "2\n2 3\n3 4\n", isHidden: true },
      { input: "5 0\n", expectedOutput: "0\n", isHidden: true },
      {
        input: "6 6\n1 2\n2 3\n3 1\n4 5\n5 6\n3 4\n",
        expectedOutput: "3\n3 4\n4 5\n5 6\n",
        isHidden: true,
      },
      { input: "2 2\n1 1\n1 2\n", expectedOutput: "1\n1 2\n", isHidden: true },
      {
        input: "7 8\n1 2\n2 3\n3 4\n4 1\n2 5\n5 6\n6 7\n7 5\n",
        expectedOutput: "1\n2 5\n",
        isHidden: true,
      },
    ],
  },

  // =========================================================================
  // Shortest Paths (2)
  // =========================================================================
  {
    slug: "weighted-fiber-route",
    title: "Weighted Fiber Route",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Implement binary-heap Dijkstra's shortest path algorithm in O((n + m) log n).",
      "Handle 64-bit path sums, zero-weight links, parallel directed edges, and unreachable destinations.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "You are given a directed network of `n` data centers (labeled `1` to `n`) and `m` directed fiber links `(u, v, w)` with non-negative latency `w`.",
      "",
      "Compute the minimum total latency to route a packet from data center `1` to data center `n`, or print `-1` if data center `n` is unreachable.",
      "",
      "### Input",
      "- Line 1: two integers `n m`.",
      "- Next `m` lines: three integers `u v w` (`1 <= u, v <= n`, `0 <= w <= 10^9`).",
      "",
      "### Output",
      "- Print a single integer: the shortest distance from `1` to `n`, or `-1`.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= n <= 100,000`",
      "- `0 <= m <= 200,000`",
      "- `0 <= w <= 10^9` (shortest paths fit in 64-bit integers and <= 10^14)",
    ].join("\n"),
    starterCode: hardStarters("Run Dijkstra from node 1 to node n and print distance or -1"),
    testCases: [
      {
        input: "4 5\n1 2 4\n1 3 1\n3 2 2\n2 4 1\n3 4 5\n",
        expectedOutput: "4\n",
        isHidden: false,
      },
      { input: "3 1\n1 2 7\n", expectedOutput: "-1\n", isHidden: false },
      { input: "1 0\n", expectedOutput: "0\n", isHidden: true },
      {
        input: "3 4\n1 2 10\n1 2 3\n2 3 0\n1 3 5\n",
        expectedOutput: "3\n",
        isHidden: true,
      },
      {
        input: "4 3\n1 2 1000000000\n2 3 1000000000\n3 4 1000000000\n",
        expectedOutput: "3000000000\n",
        isHidden: true,
      },
      {
        input: "5 7\n1 2 10\n1 3 3\n3 2 1\n2 4 2\n3 4 8\n4 5 1\n2 5 9\n",
        expectedOutput: "7\n",
        isHidden: true,
      },
      {
        input: "4 4\n1 2 0\n2 1 0\n2 3 0\n3 4 0\n",
        expectedOutput: "0\n",
        isHidden: true,
      },
      {
        input: "5 4\n2 3 1\n3 4 1\n4 5 1\n1 2 5\n",
        expectedOutput: "8\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "zero-one-toll-grid",
    title: "Zero-One Toll Grid",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Solve 0/1 edge-weight shortest path problems in O(R * C) using double-ended queue (0-1 BFS).",
      "Distinguish minimum-cost traversal from unweighted shortest-hop BFS.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A courier robot starts at the top-left corner `(0, 0)` of an `R x C` city grid and must reach the bottom-right corner `(R - 1, C - 1)` using 4-directional moves (up, down, left, right).",
      "",
      "Each cell is one of:",
      "- `.` — free lane (entering costs `0` tolls)",
      "- `T` — toll checkpoint (entering costs `1` toll)",
      "- `#` — blocked wall (cannot enter)",
      "",
      "Both `(0, 0)` and `(R - 1, C - 1)` are guaranteed to be `.`. Compute the minimum number of tolls required to reach `(R - 1, C - 1)`, or print `-1` if unreachable.",
      "",
      "### Input",
      "- Line 1: two integers `R C`.",
      "- Next `R` lines: a string of length `C` made of `.`, `T`, and `#`.",
      "",
      "### Output",
      "- Print the minimum toll cost, or `-1`.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= R, C <= 500`",
      "- `R * C <= 250,000`",
      "- Cells `(0, 0)` and `(R - 1, C - 1)` are always `.`.",
    ].join("\n"),
    starterCode: hardStarters("Use 0-1 BFS with a deque to minimize toll cells entered"),
    testCases: [
      { input: "3 4\n.T..\n.T#.\n..T.\n", expectedOutput: "1\n", isHidden: false },
      { input: "2 3\n.#.\n#T.\n", expectedOutput: "-1\n", isHidden: false },
      { input: "1 1\n.\n", expectedOutput: "0\n", isHidden: true },
      { input: "1 5\n.TTT.\n", expectedOutput: "3\n", isHidden: true },
      { input: "4 4\n.T..\n.T#.\n.T#.\n...#\n", expectedOutput: "-1\n", isHidden: true },
      {
        input: "4 5\n.TTTT\n....T\nTTT.T\nT....\n",
        expectedOutput: "0\n",
        isHidden: true,
      },
      {
        input: "3 5\n.T.T.\n#T#T#\n.T.T.\n",
        expectedOutput: "4\n",
        isHidden: true,
      },
      {
        input: "5 5\n.TTTT\n####T\n..T.T\n.####\n.....\n",
        expectedOutput: "7\n",
        isHidden: true,
      },
    ],
  },

  // =========================================================================
  // Dynamic Programming (2)
  // =========================================================================
  {
    slug: "knapsack-budget-load",
    title: "Knapsack Budget Load",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Formulate 0/1 knapsack dynamic programming with O(W) rolling space.",
      "Iterate capacity in reverse order to enforce single-use item constraints accurately.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A robotics team has a budget of `W` credits and `n` candidate modules. Module `i` costs `cost[i]` credits and delivers `value[i]` performance points. Each module can be bought at most once.",
      "",
      "Compute the maximum total performance points achievable without exceeding budget `W`.",
      "",
      "### Input",
      "- Line 1: two integers `n W`.",
      "- Next `n` lines: two integers `cost[i] value[i]`.",
      "",
      "### Output",
      "- Print a single integer: the maximum total value.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= n <= 200`",
      "- `0 <= W <= 10,000`",
      "- `1 <= cost[i] <= 10,000`",
      "- `0 <= value[i] <= 10^9`",
    ].join("\n"),
    starterCode: hardStarters("Solve 0/1 knapsack with 1D reverse-order DP"),
    testCases: [
      { input: "4 7\n3 4\n4 5\n2 3\n5 6\n", expectedOutput: "9\n", isHidden: false },
      { input: "3 5\n6 10\n7 20\n8 30\n", expectedOutput: "0\n", isHidden: false },
      { input: "2 0\n1 100\n2 200\n", expectedOutput: "0\n", isHidden: true },
      { input: "3 6\n3 10\n3 10\n6 19\n", expectedOutput: "20\n", isHidden: true },
      {
        input: "4 10\n4 1000000000\n4 1000000000\n5 1500000000\n2 600000000\n",
        expectedOutput: "2600000000\n",
        isHidden: true,
      },
      { input: "5 15\n12 4\n2 2\n1 1\n1 2\n4 10\n", expectedOutput: "15\n", isHidden: true },
      { input: "1 10\n10 42\n", expectedOutput: "42\n", isHidden: true },
      {
        input: "6 11\n1 1\n2 6\n5 18\n6 22\n7 28\n3 7\n",
        expectedOutput: "40\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "strict-rising-chain",
    title: "Strict Rising Chain",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Optimize Longest Strictly Increasing Subsequence from O(n^2) to O(n log n) via patience sorting.",
      "Use lower_bound binary search so equal values never extend a strictly increasing chain.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given a sequence of `n` integers `a[0], a[1], ..., a[n - 1]`, find the length of the longest strictly increasing subsequence (not necessarily contiguous).",
      "",
      "A subsequence `a[i1], a[i2], ..., a[ik]` is strictly increasing if `i1 < i2 < ... < ik` and `a[i1] < a[i2] < ... < a[ik]`.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Print a single integer: the maximum length.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `-10^9 <= a[i] <= 10^9`"].join("\n"),
    starterCode: hardStarters("Maintain minimal tail values with lower_bound binary search"),
    testCases: [
      { input: "8\n10 9 2 5 3 7 101 18\n", expectedOutput: "4\n", isHidden: false },
      { input: "5\n7 7 7 7 7\n", expectedOutput: "1\n", isHidden: false },
      { input: "1\n-1000000000\n", expectedOutput: "1\n", isHidden: true },
      { input: "6\n6 5 4 3 2 1\n", expectedOutput: "1\n", isHidden: true },
      { input: "6\n-5 -2 -3 0 2 1\n", expectedOutput: "4\n", isHidden: true },
      { input: "7\n0 1 0 3 2 3 4\n", expectedOutput: "5\n", isHidden: true },
      { input: "9\n3 1 2 1 8 5 6 7 2\n", expectedOutput: "5\n", isHidden: true },
      {
        input: "10\n-1000000000 0 1000000000 -500 1 2 3 4 5 6\n",
        expectedOutput: "8\n",
        isHidden: true,
      },
    ],
  },

  // =========================================================================
  // Greedy Algorithms (2)
  // =========================================================================
  {
    slug: "deadline-profit-slots",
    title: "Deadline Profit Slots",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Combine deadline sorting with a min-heap (regret greedy) to solve unit-time job scheduling in O(n log n).",
      "Prevent 32-bit overflow when accumulating high-value job profits.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "You have `n` freelance tasks. Each task takes exactly `1` hour, has an integer deadline `d` (`1 <= d <= n`, meaning it must be completed during one of the discrete hourly slots `1, 2, ..., d`), and pays `p` credits.",
      "",
      "At most one task can be completed in each hourly slot. Compute the maximum total profit you can earn.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Next `n` lines: two integers `d p`.",
      "",
      "### Output",
      "- Print a single integer: the maximum total profit.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `1 <= d <= n`", "- `1 <= p <= 10^9`"].join("\n"),
    starterCode: hardStarters(
      "Sort by deadline ascending and retain top-d profits using a min-heap",
    ),
    testCases: [
      { input: "4\n2 100\n1 19\n2 27\n1 25\n", expectedOutput: "127\n", isHidden: false },
      { input: "3\n1 50\n1 60\n1 40\n", expectedOutput: "60\n", isHidden: false },
      { input: "1\n1 1000000000\n", expectedOutput: "1000000000\n", isHidden: true },
      {
        input: "5\n2 20\n2 15\n1 10\n3 5\n3 1\n",
        expectedOutput: "40\n",
        isHidden: true,
      },
      {
        input: "4\n3 1000000000\n3 1000000000\n3 1000000000\n1 500000000\n",
        expectedOutput: "3000000000\n",
        isHidden: true,
      },
      {
        input: "5\n1 5\n2 10\n3 100\n3 90\n3 80\n",
        expectedOutput: "270\n",
        isHidden: true,
      },
      {
        input: "6\n4 20\n1 10\n1 40\n1 30\n2 50\n2 60\n",
        expectedOutput: "130\n",
        isHidden: true,
      },
      {
        input: "4\n4 1\n4 2\n4 3\n4 4\n",
        expectedOutput: "10\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "fuel-stop-minimizer",
    title: "Fuel Stop Minimizer",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Apply retroactive greedy selection with a max-heap to minimize refueling stops in O(n log n).",
      "Handle zero stations, stations beyond reach, and unsorted station input safely.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "An electric rover must travel from position `0` to `target` along a straight road, starting with `startFuel` units of fuel (`1` unit of fuel moves the rover `1` unit forward).",
      "",
      "There are `n` charging stations along the road; station `i` is located at position `pos[i]` (`0 < pos[i] < target`) and provides `fuel[i]` units of fuel (each station can be used at most once, and the tank has unlimited capacity).",
      "",
      "Compute the minimum number of stops needed to reach `target`, or print `-1` if `target` cannot be reached.",
      "",
      "### Input",
      "- Line 1: three integers `n target startFuel`.",
      "- Next `n` lines: two integers `pos[i] fuel[i]` (stations may appear in any order).",
      "",
      "### Output",
      "- Print the minimum number of stops, or `-1`.",
    ].join("\n"),
    constraintsMd: [
      "- `0 <= n <= 100,000`",
      "- `1 <= target <= 10^9`",
      "- `0 <= startFuel <= 10^9`",
      "- `0 < pos[i] < target`, `1 <= fuel[i] <= 10^9`",
    ].join("\n"),
    starterCode: hardStarters("Sort stations by position and greedily refuel from a max-heap"),
    testCases: [
      {
        input: "4 100 10\n10 60\n20 30\n30 30\n60 40\n",
        expectedOutput: "2\n",
        isHidden: false,
      },
      { input: "1 100 1\n10 100\n", expectedOutput: "-1\n", isHidden: false },
      { input: "0 50 50\n", expectedOutput: "0\n", isHidden: true },
      { input: "0 50 49\n", expectedOutput: "-1\n", isHidden: true },
      {
        input: "3 100 25\n50 25\n25 25\n75 25\n",
        expectedOutput: "3\n",
        isHidden: true,
      },
      {
        input: "4 100 50\n25 25\n50 50\n25 30\n75 10\n",
        expectedOutput: "1\n",
        isHidden: true,
      },
      {
        input:
          "3 1000000000 300000000\n200000000 400000000\n500000000 400000000\n800000000 100000000\n",
        expectedOutput: "2\n",
        isHidden: true,
      },
      {
        input: "3 100 10\n10 10\n20 10\n30 10\n",
        expectedOutput: "-1\n",
        isHidden: true,
      },
    ],
  },

  // =========================================================================
  // Trees and Heaps (2)
  // =========================================================================
  {
    slug: "tree-diameter-span",
    title: "Tree Diameter Span",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Compute the diameter of a positive-weighted tree in O(n) using two iterative BFS/DFS traversals.",
      "Avoid recursion-depth crashes on deep path trees up to 100,000 nodes.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "You are given an undirected weighted tree of `n` nodes (labeled `1` to `n`) and `n - 1` edges, each with positive weight `w`.",
      "",
      "Compute the diameter of the tree: the maximum total edge weight along the unique simple path between any two nodes in the tree.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Next `n - 1` lines: three integers `u v w`.",
      "",
      "### Output",
      "- Print a single integer: the weighted tree diameter.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `1 <= u, v <= n`", "- `1 <= w <= 1,000,000`"].join(
      "\n",
    ),
    starterCode: hardStarters("Run two iterative BFS/DFS passes to compute weighted tree diameter"),
    testCases: [
      {
        input: "5\n1 2 3\n2 3 4\n2 4 5\n4 5 2\n",
        expectedOutput: "11\n",
        isHidden: false,
      },
      { input: "1\n", expectedOutput: "0\n", isHidden: false },
      { input: "2\n1 2 1000000\n", expectedOutput: "1000000\n", isHidden: true },
      {
        input: "5\n1 2 10\n1 3 20\n1 4 30\n1 5 40\n",
        expectedOutput: "70\n",
        isHidden: true,
      },
      {
        input: "6\n1 2 1\n2 3 2\n3 4 3\n4 5 4\n5 6 5\n",
        expectedOutput: "15\n",
        isHidden: true,
      },
      {
        input: "7\n1 2 5\n1 3 1\n2 4 6\n2 5 8\n5 6 2\n3 7 10\n",
        expectedOutput: "26\n",
        isHidden: true,
      },
      {
        input: "4\n1 2 1000000\n2 3 1000000\n3 4 1000000\n",
        expectedOutput: "3000000\n",
        isHidden: true,
      },
      {
        input: "6\n3 1 4\n3 2 7\n2 4 2\n4 5 9\n2 6 8\n",
        expectedOutput: "22\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "running-median-stream",
    title: "Running Median Stream",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Balance a lower-half max-heap and upper-half min-heap to answer online median queries in O(n log n).",
      "Maintain exact heap-size invariants for both odd and even prefix lengths.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "You receive a stream of `n` integers `a[1], a[2], ..., a[n]`. After reading each prefix `a[1..i]`, output its lower median: the element at 0-based index `floor((i - 1) / 2)` if the prefix were sorted in non-decreasing order.",
      "",
      "For example, for `[5, 2]`, the sorted prefix is `[2, 5]` and index `floor(1 / 2) = 0` gives `2`.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Print `n` space-separated integers: the lower median after each element.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `-10^9 <= a[i] <= 10^9`"].join("\n"),
    starterCode: hardStarters("Maintain a balanced max-heap and min-heap for each incoming value"),
    testCases: [
      { input: "5\n5 2 8 1 9\n", expectedOutput: "5 2 5 2 5\n", isHidden: false },
      { input: "4\n10 20 30 40\n", expectedOutput: "10 10 20 20\n", isHidden: false },
      { input: "1\n-7\n", expectedOutput: "-7\n", isHidden: true },
      { input: "5\n9 7 5 3 1\n", expectedOutput: "9 7 7 5 5\n", isHidden: true },
      { input: "6\n4 4 4 4 4 4\n", expectedOutput: "4 4 4 4 4 4\n", isHidden: true },
      {
        input: "5\n-1000000000 1000000000 0 -500 500\n",
        expectedOutput: "-1000000000 -1000000000 0 -500 0\n",
        isHidden: true,
      },
      { input: "6\n3 1 4 1 5 9\n", expectedOutput: "3 1 3 1 3 3\n", isHidden: true },
      { input: "7\n10 1 9 2 8 3 7\n", expectedOutput: "10 1 9 2 8 3 7\n", isHidden: true },
    ],
  },

  // =========================================================================
  // Backtracking (2)
  // =========================================================================
  {
    slug: "blocked-queens-placement",
    title: "Blocked Queens Placement",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Prune recursive search states in O(1) per row using column and diagonal occupancy bitmasks.",
      "Integrate obstacle constraints cleanly into classic N-Queens backtracking.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "You are given an `N x N` chessboard where `.` represents an open square and `*` represents a blocked square.",
      "",
      "Count the number of valid ways to place `N` queens on open squares so that no two queens attack each other (no two queens share the same row, column, or either diagonal). Note that blocked squares only prevent placing a queen on that square—they do not block a queen's line of sight.",
      "",
      "### Input",
      "- Line 1: integer `N` (`1 <= N <= 12`).",
      "- Next `N` lines: a string of length `N` consisting of `.` and `*`.",
      "",
      "### Output",
      "- Print a single integer: the total number of valid placements.",
    ].join("\n"),
    constraintsMd: ["- `1 <= N <= 12`", "- Board characters are strictly `.` or `*`."].join("\n"),
    starterCode: hardStarters("Count valid N-queens placements on open cells using backtracking"),
    testCases: [
      { input: "4\n....\n....\n....\n....\n", expectedOutput: "2\n", isHidden: false },
      { input: "4\n.*..\n....\n....\n....\n", expectedOutput: "1\n", isHidden: false },
      { input: "1\n.\n", expectedOutput: "1\n", isHidden: true },
      { input: "1\n*\n", expectedOutput: "0\n", isHidden: true },
      { input: "3\n...\n...\n...\n", expectedOutput: "0\n", isHidden: true },
      {
        input:
          "8\n........\n........\n........\n........\n........\n........\n........\n........\n",
        expectedOutput: "92\n",
        isHidden: true,
      },
      {
        input:
          "8\n*.......\n.*......\n..*.....\n...*....\n....*...\n.....*..\n......*.\n.......*\n",
        expectedOutput: "28\n",
        isHidden: true,
      },
      {
        input: "6\n..*...\n......\n...*..\n......\n.*....\n......\n",
        expectedOutput: "3\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "target-sum-combos",
    title: "Target Sum Combos",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Implement sorted backtracking with duplicate-branch skipping to count unique multiset combinations.",
      "Prune search branches early once remaining target falls below the next candidate.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given `n` positive integer candidates (duplicates allowed) and a target sum `T`, count the number of unique value combinations (multisets) whose sum equals `T`.",
      "",
      "Each candidate entry at a given index may be used at most once, and two combinations are considered identical if they contain the exact same multiset of values (order does not matter).",
      "",
      "### Input",
      "- Line 1: two integers `n T`.",
      "- Line 2: `n` space-separated positive integers.",
      "",
      "### Output",
      "- Print a single integer: the number of distinct combinations summing to `T`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 22`", "- `1 <= T <= 500`", "- `1 <= a[i] <= 500`"].join("\n"),
    starterCode: hardStarters("Sort candidates and backtrack with duplicate-value skipping"),
    testCases: [
      { input: "7 8\n10 1 2 7 6 1 5\n", expectedOutput: "4\n", isHidden: false },
      { input: "5 5\n2 5 2 1 2\n", expectedOutput: "2\n", isHidden: false },
      { input: "4 3\n1 1 1 1\n", expectedOutput: "1\n", isHidden: true },
      { input: "3 10\n1 2 3\n", expectedOutput: "0\n", isHidden: true },
      { input: "6 6\n1 1 2 2 3 3\n", expectedOutput: "3\n", isHidden: true },
      { input: "1 5\n5\n", expectedOutput: "1\n", isHidden: true },
      {
        input: "10 15\n1 2 3 4 5 6 7 8 9 10\n",
        expectedOutput: "20\n",
        isHidden: true,
      },
      {
        input: "12 12\n1 1 2 2 3 3 4 4 5 5 6 6\n",
        expectedOutput: "21\n",
        isHidden: true,
      },
    ],
  },

  // =========================================================================
  // Advanced Arrays and Strings (2)
  // =========================================================================
  {
    slug: "exact-pattern-positions",
    title: "Exact Pattern Positions",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Build the Knuth-Morris-Pratt (KMP) prefix function to find all overlapping pattern matches in O(|S| + |P|).",
      "Avoid quadratic naive matching on repetitive worst-case strings like `aaaa...a`.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given a text string `S` and a pattern string `P` (both consisting of lowercase English letters), find all 0-based starting indices where `P` occurs as a contiguous substring of `S`. Overlapping occurrences must all be reported.",
      "",
      "### Input",
      "- Line 1: string `S`.",
      "- Line 2: string `P`.",
      "",
      "### Output",
      "- Line 1: integer `k`, the number of occurrences.",
      "- If `k > 0`, Line 2: `k` space-separated 0-based starting indices in ascending order.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= |S|, |P| <= 200,000`",
      "- `S` and `P` contain only lowercase letters `a`–`z`.",
    ].join("\n"),
    starterCode: hardStarters("Use KMP prefix function to locate all 0-based match indices"),
    testCases: [
      { input: "ababa\naba\n", expectedOutput: "2\n0 2\n", isHidden: false },
      { input: "abcdef\nxyz\n", expectedOutput: "0\n", isHidden: false },
      { input: "aaaaa\naa\n", expectedOutput: "4\n0 1 2 3\n", isHidden: true },
      { input: "abc\nabcd\n", expectedOutput: "0\n", isHidden: true },
      { input: "z\nz\n", expectedOutput: "1\n0\n", isHidden: true },
      {
        input: "ababababab\nabab\n",
        expectedOutput: "4\n0 2 4 6\n",
        isHidden: true,
      },
      {
        input: "mississippi\nissi\n",
        expectedOutput: "2\n1 4\n",
        isHidden: true,
      },
      {
        input: "aabaacaadaabaaba\naaba\n",
        expectedOutput: "3\n0 9 12\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "min-cover-window",
    title: "Minimum Cover Window",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Track character-frequency deficits in a two-pointer sliding window in O(|S| + |T|).",
      "Handle repeated required characters, case sensitivity, and leftmost tie-breaking accurately.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given two strings `S` and `T` consisting of ASCII letters (`A`–`Z`, `a`–`z`, case-sensitive), find the shortest contiguous substring of `S` that contains every character of `T` with at least its multiplicity in `T`.",
      "",
      "If multiple substrings share the minimum length, output the leftmost one. If no valid substring exists, output `NONE`.",
      "",
      "### Input",
      "- Line 1: string `S`.",
      "- Line 2: string `T`.",
      "",
      "### Output",
      "- Print the minimum covering substring, or `NONE`.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= |S|, |T| <= 200,000`",
      "- Both strings consist strictly of ASCII letters `A`–`Z` and `a`–`z`.",
    ].join("\n"),
    starterCode: hardStarters("Use a sliding window with character deficit tracking"),
    testCases: [
      { input: "ADOBECODEBANC\nABC\n", expectedOutput: "BANC\n", isHidden: false },
      { input: "a\naa\n", expectedOutput: "NONE\n", isHidden: false },
      { input: "a\na\n", expectedOutput: "a\n", isHidden: true },
      { input: "AABBCC\nabc\n", expectedOutput: "NONE\n", isHidden: true },
      { input: "cabwefgewcwaefgcf\ncae\n", expectedOutput: "cwae\n", isHidden: true },
      { input: "abcbba\nabb\n", expectedOutput: "bba\n", isHidden: true },
      { input: "xyzabcxyzabc\nabc\n", expectedOutput: "abc\n", isHidden: true },
      { input: "AAABBCAB\nAABC\n", expectedOutput: "AABBC\n", isHidden: true },
    ],
  },
];

// =========================================================================
// Independent TypeScript Reference Solvers (verified against every test case)
// =========================================================================

class MinHeap<T> {
  private readonly items: T[] = [];
  private readonly cmp: (a: T, b: T) => number;
  constructor(cmp: (a: T, b: T) => number) {
    this.cmp = cmp;
  }
  get size(): number {
    return this.items.length;
  }
  peek(): T | undefined {
    return this.items[0];
  }
  push(value: T): void {
    this.items.push(value);
    let idx = this.items.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.cmp(this.items[idx], this.items[parent]) >= 0) break;
      [this.items[idx], this.items[parent]] = [this.items[parent], this.items[idx]];
      idx = parent;
    }
  }
  pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let idx = 0;
      const n = this.items.length;
      while (true) {
        const left = idx * 2 + 1;
        const right = left + 1;
        let best = idx;
        if (left < n && this.cmp(this.items[left], this.items[best]) < 0) best = left;
        if (right < n && this.cmp(this.items[right], this.items[best]) < 0) best = right;
        if (best === idx) break;
        [this.items[idx], this.items[best]] = [this.items[best], this.items[idx]];
        idx = best;
      }
    }
    return top;
  }
}

export const COMPETITIVE_HARD_SOLVERS: Record<string, ReferenceSolver> = {
  "bipartite-shift-split"(input) {
    const t = input.trim().split(/\s+/).map(Number);
    const n = t[0];
    const m = t[1];
    const adj: number[][] = Array.from({ length: n + 1 }, () => []);
    let ptr = 2;
    for (let i = 0; i < m; i++) {
      const u = t[ptr++];
      const v = t[ptr++];
      if (u === v) return "-1";
      adj[u].push(v);
      adj[v].push(u);
    }
    const color = new Int8Array(n + 1).fill(-1);
    let ans = 0;
    const q = new Int32Array(n + 1);
    for (let start = 1; start <= n; start++) {
      if (color[start] !== -1) continue;
      let head = 0;
      let tail = 0;
      color[start] = 0;
      q[tail++] = start;
      let c0 = 0;
      let c1 = 0;
      while (head < tail) {
        const u = q[head++];
        if (color[u] === 0) c0++;
        else c1++;
        for (const v of adj[u]) {
          if (color[v] === -1) {
            color[v] = color[u] ^ 1;
            q[tail++] = v;
          } else if (color[v] === color[u]) {
            return "-1";
          }
        }
      }
      ans += Math.max(c0, c1);
    }
    return String(ans);
  },

  "critical-relay-bridges"(input) {
    const t = input.trim().split(/\s+/).map(Number);
    const n = t[0];
    const m = t[1];
    const adj: Array<Array<[number, number]>> = Array.from({ length: n + 1 }, () => []);
    let ptr = 2;
    for (let id = 0; id < m; id++) {
      const u = t[ptr++];
      const v = t[ptr++];
      if (u === v) continue;
      adj[u].push([v, id]);
      adj[v].push([u, id]);
    }
    const tin = new Int32Array(n + 1);
    const low = new Int32Array(n + 1);
    let timer = 0;
    const bridges: Array<[number, number]> = [];

    function dfs(u: number, parentEdgeId: number) {
      tin[u] = low[u] = ++timer;
      for (const [v, edgeId] of adj[u]) {
        if (edgeId === parentEdgeId) continue;
        if (tin[v] !== 0) {
          if (tin[v] < low[u]) low[u] = tin[v];
        } else {
          dfs(v, edgeId);
          if (low[v] < low[u]) low[u] = low[v];
          if (low[v] > tin[u]) {
            bridges.push(u < v ? [u, v] : [v, u]);
          }
        }
      }
    }

    for (let i = 1; i <= n; i++) {
      if (tin[i] === 0) dfs(i, -1);
    }
    bridges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (bridges.length === 0) return "0";
    return [String(bridges.length), ...bridges.map(([u, v]) => `${u} ${v}`)].join("\n");
  },

  "weighted-fiber-route"(input) {
    const t = input.trim().split(/\s+/).map(Number);
    const n = t[0];
    const m = t[1];
    const adj: Array<Array<[number, number]>> = Array.from({ length: n + 1 }, () => []);
    let ptr = 2;
    for (let i = 0; i < m; i++) {
      const u = t[ptr++];
      const v = t[ptr++];
      const w = t[ptr++];
      adj[u].push([v, w]);
    }
    const INF = Number.MAX_SAFE_INTEGER;
    const dist = new Array<number>(n + 1).fill(INF);
    dist[1] = 0;
    const pq = new MinHeap<[number, number]>((a, b) => a[0] - b[0]);
    pq.push([0, 1]);
    while (pq.size > 0) {
      const [d, u] = pq.pop()!;
      if (d !== dist[u]) continue;
      if (u === n) break;
      for (const [v, w] of adj[u]) {
        const nd = d + w;
        if (nd < dist[v]) {
          dist[v] = nd;
          pq.push([nd, v]);
        }
      }
    }
    return dist[n] === INF ? "-1" : String(dist[n]);
  },

  "zero-one-toll-grid"(input) {
    const lines = input.trim().split(/\r?\n/);
    const [R, C] = lines[0].trim().split(/\s+/).map(Number);
    const grid = lines.slice(1, 1 + R);
    const total = R * C;
    const INF = 1e9;
    const dist = new Int32Array(total).fill(INF);
    dist[0] = 0;
    // Circular deque of size 2 * total + 2
    const cap = total * 2 + 4;
    const dq = new Int32Array(cap);
    let head = total + 1;
    let tail = head;
    dq[tail++] = 0;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    while (head < tail) {
      const cell = dq[head++];
      const r = Math.floor(cell / C);
      const c = cell % C;
      const d = dist[cell];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= R || nc < 0 || nc >= C) continue;
        const ch = grid[nr][nc];
        if (ch === "#") continue;
        const w = ch === "T" ? 1 : 0;
        const nextCell = nr * C + nc;
        if (d + w < dist[nextCell]) {
          dist[nextCell] = d + w;
          if (w === 0) dq[--head] = nextCell;
          else dq[tail++] = nextCell;
        }
      }
    }
    const ans = dist[total - 1];
    return ans >= INF ? "-1" : String(ans);
  },

  "knapsack-budget-load"(input) {
    const t = input.trim().split(/\s+/).map(Number);
    const n = t[0];
    const W = t[1];
    const dp = new Array<number>(W + 1).fill(0);
    let ptr = 2;
    for (let i = 0; i < n; i++) {
      const cost = t[ptr++];
      const val = t[ptr++];
      for (let w = W; w >= cost; w--) {
        const cand = dp[w - cost] + val;
        if (cand > dp[w]) dp[w] = cand;
      }
    }
    return String(dp[W]);
  },

  "strict-rising-chain"(input) {
    const t = input.trim().split(/\s+/).map(Number);
    const n = t[0];
    const tails: number[] = [];
    for (let i = 1; i <= n; i++) {
      const x = t[i];
      let lo = 0;
      let hi = tails.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (tails[mid] < x) lo = mid + 1;
        else hi = mid;
      }
      tails[lo] = x;
    }
    return String(tails.length);
  },

  "deadline-profit-slots"(input) {
    const t = input.trim().split(/\s+/).map(Number);
    const n = t[0];
    const jobs: Array<[number, number]> = [];
    let ptr = 2 - 1;
    for (let i = 0; i < n; i++) {
      jobs.push([t[ptr++], t[ptr++]]);
    }
    jobs.sort((a, b) => a[0] - b[0]);
    const pq = new MinHeap<number>((a, b) => a - b);
    let total = 0;
    for (const [deadline, profit] of jobs) {
      pq.push(profit);
      total += profit;
      if (pq.size > deadline) {
        total -= pq.pop()!;
      }
    }
    return String(total);
  },

  "fuel-stop-minimizer"(input) {
    const t = input.trim().split(/\s+/).map(Number);
    const n = t[0];
    const target = t[1];
    let reach = t[2];
    const stations: Array<[number, number]> = [];
    let ptr = 3;
    for (let i = 0; i < n; i++) {
      stations.push([t[ptr++], t[ptr++]]);
    }
    stations.sort((a, b) => a[0] - b[0]);
    const maxHeap = new MinHeap<number>((a, b) => b - a);
    let idx = 0;
    let stops = 0;
    while (reach < target) {
      while (idx < n && stations[idx][0] <= reach) {
        maxHeap.push(stations[idx][1]);
        idx++;
      }
      if (maxHeap.size === 0) return "-1";
      reach += maxHeap.pop()!;
      stops++;
    }
    return String(stops);
  },

  "tree-diameter-span"(input) {
    const t = input.trim().split(/\s+/).map(Number);
    const n = t[0];
    if (n <= 1) return "0";
    const adj: Array<Array<[number, number]>> = Array.from({ length: n + 1 }, () => []);
    let ptr = 1;
    for (let i = 0; i < n - 1; i++) {
      const u = t[ptr++];
      const v = t[ptr++];
      const w = t[ptr++];
      adj[u].push([v, w]);
      adj[v].push([u, w]);
    }
    function farthest(start: number): [number, number] {
      const dist = new Array<number>(n + 1).fill(-1);
      dist[start] = 0;
      const stack = [start];
      let bestNode = start;
      let bestDist = 0;
      while (stack.length > 0) {
        const u = stack.pop()!;
        const d = dist[u];
        if (d > bestDist) {
          bestDist = d;
          bestNode = u;
        }
        for (const [v, w] of adj[u]) {
          if (dist[v] === -1) {
            dist[v] = d + w;
            stack.push(v);
          }
        }
      }
      return [bestNode, bestDist];
    }
    const [u] = farthest(1);
    const [, diameter] = farthest(u);
    return String(diameter);
  },

  "running-median-stream"(input) {
    const t = input.trim().split(/\s+/).map(Number);
    const n = t[0];
    const lo = new MinHeap<number>((a, b) => b - a); // max-heap for lower half
    const hi = new MinHeap<number>((a, b) => a - b); // min-heap for upper half
    const out: number[] = [];
    for (let i = 1; i <= n; i++) {
      const x = t[i];
      if (lo.size === 0 || x <= lo.peek()!) {
        lo.push(x);
      } else {
        hi.push(x);
      }
      if (lo.size > hi.size + 1) {
        hi.push(lo.pop()!);
      } else if (hi.size > lo.size) {
        lo.push(hi.pop()!);
      }
      out.push(lo.peek()!);
    }
    return out.join(" ");
  },

  "blocked-queens-placement"(input) {
    const lines = input.trim().split(/\r?\n/);
    const n = Number(lines[0].trim());
    const board = lines.slice(1, 1 + n);
    const blockedMask = new Int32Array(n);
    for (let r = 0; r < n; r++) {
      let mask = 0;
      for (let c = 0; c < n; c++) {
        if (board[r][c] === "*") mask |= 1 << c;
      }
      blockedMask[r] = mask;
    }
    const allCols = (1 << n) - 1;
    let count = 0;
    function dfs(row: number, cols: number, d1: number, d2: number) {
      if (row === n) {
        count++;
        return;
      }
      let avail = allCols & ~(cols | d1 | d2 | blockedMask[row]);
      while (avail !== 0) {
        const bit = avail & -avail;
        avail ^= bit;
        dfs(row + 1, cols | bit, ((d1 | bit) << 1) & allCols, (d2 | bit) >> 1);
      }
    }
    dfs(0, 0, 0, 0);
    return String(count);
  },

  "target-sum-combos"(input) {
    const t = input.trim().split(/\s+/).map(Number);
    const n = t[0];
    const target = t[1];
    const nums = t.slice(2, 2 + n).sort((a, b) => a - b);
    let count = 0;
    function dfs(start: number, rem: number) {
      if (rem === 0) {
        count++;
        return;
      }
      for (let i = start; i < n; i++) {
        if (i > start && nums[i] === nums[i - 1]) continue;
        if (nums[i] > rem) break;
        dfs(i + 1, rem - nums[i]);
      }
    }
    dfs(0, target);
    return String(count);
  },

  "exact-pattern-positions"(input) {
    const lines = input.trim().split(/\r?\n/);
    const s = lines[0].trim();
    const p = lines[1].trim();
    const m = p.length;
    const pi = new Int32Array(m);
    for (let i = 1, j = 0; i < m; i++) {
      while (j > 0 && p[i] !== p[j]) j = pi[j - 1];
      if (p[i] === p[j]) j++;
      pi[i] = j;
    }
    const matches: number[] = [];
    for (let i = 0, j = 0; i < s.length; i++) {
      while (j > 0 && s[i] !== p[j]) j = pi[j - 1];
      if (s[i] === p[j]) j++;
      if (j === m) {
        matches.push(i - m + 1);
        j = pi[j - 1];
      }
    }
    if (matches.length === 0) return "0";
    return `${matches.length}\n${matches.join(" ")}`;
  },

  "min-cover-window"(input) {
    const lines = input.trim().split(/\r?\n/);
    const s = lines[0].trim();
    const t = lines[1].trim();
    const need = new Int32Array(128);
    let required = 0;
    for (let i = 0; i < t.length; i++) {
      const code = t.charCodeAt(i);
      if (need[code] === 0) required++;
      need[code]++;
    }
    const have = new Int32Array(128);
    let formed = 0;
    let bestLen = Infinity;
    let bestStart = 0;
    let left = 0;
    for (let right = 0; right < s.length; right++) {
      const rc = s.charCodeAt(right);
      have[rc]++;
      if (need[rc] > 0 && have[rc] === need[rc]) formed++;
      while (formed === required) {
        const len = right - left + 1;
        if (len < bestLen) {
          bestLen = len;
          bestStart = left;
        }
        const lc = s.charCodeAt(left);
        have[lc]--;
        if (need[lc] > 0 && have[lc] < need[lc]) formed--;
        left++;
      }
    }
    return bestLen === Infinity ? "NONE" : s.slice(bestStart, bestStart + bestLen);
  },
};
