import { CC101_PROBLEMS, CC101_SOLVERS } from "./problems-data/cc101";
import { CC102_PROBLEMS, CC102_SOLVERS } from "./problems-data/cc102";
import { CC103_PROBLEMS, CC103_SOLVERS } from "./problems-data/cc103";
import {
  COMPETITIVE_HARD_PROBLEMS,
  COMPETITIVE_HARD_SOLVERS,
} from "./problems-data/competitive-hard";
import { EXPLORE_PROBLEMS, EXPLORE_SOLVERS } from "./problems-data/explore";
import type { CuratedProblemDefinition, ReferenceSolver } from "./problems-data/types";

export type {
  CuratedProblemDefinition,
  CuratedTestCase,
  ReferenceSolver,
} from "./problems-data/types";

const ALL_LANGS = ["python", "cpp", "javascript"] as const;

/**
 * The original four Phase 06A starter problems — preserved verbatim so existing revisions,
 * test cases, and historical submissions remain intact.
 */
export const FOUNDATIONAL_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "pair-signal",
    title: "Pair Signal",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Replace an O(n^2) nested pair search with an O(n) hash-map complement lookup.",
      "Return exact 0-based indices while handling negative numbers and duplicate values.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "You are given an array of `n` integers and a target integer `target`.",
      "",
      "Find the unique pair of distinct 0-based indices `(i, j)` with `i < j` such that `nums[i] + nums[j] == target`.",
      "",
      "### Input",
      "- Line 1: two integers `n` and `target`.",
      "- Line 2: `n` space-separated integers `nums[0] ... nums[n - 1]`.",
      "",
      "### Output",
      "- Print two space-separated integers `i j` (`0 <= i < j < n`).",
    ].join("\n"),
    constraintsMd: [
      "- `2 <= n <= 100,000`",
      "- `-10^9 <= nums[i], target <= 10^9`",
      "- Exactly one valid pair exists for every test case.",
    ].join("\n"),
    starterCode: {
      python: [
        "import sys",
        "",
        "def solve() -> None:",
        "    data = sys.stdin.read().split()",
        "    if not data:",
        "        return",
        "    n = int(data[0])",
        "    target = int(data[1])",
        "    nums = [int(x) for x in data[2 : 2 + n]]",
        "    # Print two 0-based indices i j (i < j) with nums[i] + nums[j] == target",
        "    print('0 1')",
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
        "    int n;",
        "    long long target;",
        "    if (!(std::cin >> n >> target)) return 0;",
        "    std::vector<long long> nums(n);",
        "    for (int i = 0; i < n; ++i) std::cin >> nums[i];",
        "",
        "    // Print two 0-based indices i j (i < j) with nums[i] + nums[j] == target",
        '    std::cout << "0 1\\n";',
        "    return 0;",
        "}",
      ].join("\n"),
      javascript: [
        'const fs = require("fs");',
        'const tokens = fs.readFileSync(0, "utf8").trim().split(/\\s+/);',
        "if (tokens.length >= 2) {",
        "  const n = Number(tokens[0]);",
        "  const target = Number(tokens[1]);",
        "  const nums = tokens.slice(2, 2 + n).map(Number);",
        "  // Print two 0-based indices i j (i < j) with nums[i] + nums[j] == target",
        '  console.log("0 1");',
        "}",
      ].join("\n"),
    },
    testCases: [
      { input: "4 9\n2 7 11 15\n", expectedOutput: "0 1\n", isHidden: false },
      { input: "3 6\n3 2 4\n", expectedOutput: "1 2\n", isHidden: false },
      { input: "2 6\n3 3\n", expectedOutput: "0 1\n", isHidden: false },
      { input: "5 -8\n-1 -2 -3 -4 -5\n", expectedOutput: "2 4\n", isHidden: true },
      { input: "6 0\n-10 4 7 10 2 -3\n", expectedOutput: "0 3\n", isHidden: true },
      {
        input: "5 1000000000\n500000000 1 2 500000000 9\n",
        expectedOutput: "0 3\n",
        isHidden: true,
      },
      { input: "7 13\n1 20 40 12 80 60 50\n", expectedOutput: "0 3\n", isHidden: true },
      { input: "6 -1\n10 20 -5 4 30 15\n", expectedOutput: "2 3\n", isHidden: true },
    ],
  },
  {
    slug: "bracket-audit",
    title: "Bracket Audit",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Use a LIFO stack to match nested opening and closing delimiter types.",
      "Detect early underflow and leftover unmatched opening brackets cleanly.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given a string `s` consisting solely of bracket characters `(`, `)`, `[`, `]`, `{`, and `}`, determine whether `s` is properly balanced.",
      "",
      "A string is balanced if every opening bracket is closed by the same type of bracket in the correct reverse order.",
      "",
      "### Input",
      "- Line 1: a non-empty string `s` of bracket characters.",
      "",
      "### Output",
      "- Print `YES` if `s` is balanced, or `NO` otherwise.",
    ].join("\n"),
    constraintsMd: ["- `1 <= |s| <= 100,000`", "- Every character of `s` is one of `()[]{}`."].join(
      "\n",
    ),
    starterCode: {
      python: [
        "import sys",
        "",
        "def solve() -> None:",
        "    s = sys.stdin.read().strip()",
        "    if not s:",
        "        return",
        "    # Print YES if s is balanced, otherwise NO",
        "    print('NO')",
        "",
        "if __name__ == '__main__':",
        "    solve()",
      ].join("\n"),
      cpp: [
        "#include <iostream>",
        "#include <string>",
        "",
        "int main() {",
        "    std::ios::sync_with_stdio(false);",
        "    std::cin.tie(nullptr);",
        "",
        "    std::string s;",
        "    if (!(std::cin >> s)) return 0;",
        "    // Print YES if s is balanced, otherwise NO",
        '    std::cout << "NO\\n";',
        "    return 0;",
        "}",
      ].join("\n"),
      javascript: [
        'const fs = require("fs");',
        'const s = fs.readFileSync(0, "utf8").trim();',
        "if (s.length > 0) {",
        "  // Print YES if s is balanced, otherwise NO",
        '  console.log("NO");',
        "}",
      ].join("\n"),
    },
    testCases: [
      { input: "()[]{}\n", expectedOutput: "YES\n", isHidden: false },
      { input: "([)]\n", expectedOutput: "NO\n", isHidden: false },
      { input: "{[()]}\n", expectedOutput: "YES\n", isHidden: false },
      { input: "(\n", expectedOutput: "NO\n", isHidden: true },
      { input: "]\n", expectedOutput: "NO\n", isHidden: true },
      { input: "(((())))\n", expectedOutput: "YES\n", isHidden: true },
      { input: "((())\n", expectedOutput: "NO\n", isHidden: true },
      { input: "{[()()]}[{}]\n", expectedOutput: "YES\n", isHidden: true },
      { input: "{[(])}\n", expectedOutput: "NO\n", isHidden: true },
    ],
  },
  {
    slug: "deploy-windows",
    title: "Deploy Windows",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Sort interval pairs by start coordinate and merge overlapping or touching ranges in one sweep.",
      "Handle nested intervals and negative coordinates cleanly.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A build pipeline schedules `n` maintenance windows, each represented as a closed integer interval `[l, r]`.",
      "",
      "Merge all overlapping or touching intervals (two intervals `[a, b]` and `[c, d]` merge when `c <= b`) and print the merged intervals in ascending order.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Next `n` lines: two integers `l r` (`l <= r`).",
      "",
      "### Output",
      "- Print one merged interval `l r` per line, sorted by `l` ascending.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `-10^9 <= l <= r <= 10^9`"].join("\n"),
    starterCode: {
      python: [
        "import sys",
        "",
        "def solve() -> None:",
        "    data = sys.stdin.read().split()",
        "    if not data:",
        "        return",
        "    n = int(data[0])",
        "    intervals = [(int(data[1 + 2 * i]), int(data[2 + 2 * i])) for i in range(n)]",
        "    # Merge overlapping intervals and print each merged 'l r' on its own line",
        "    for l, r in intervals:",
        "        print(l, r)",
        "",
        "if __name__ == '__main__':",
        "    solve()",
      ].join("\n"),
      cpp: [
        "#include <iostream>",
        "#include <utility>",
        "#include <vector>",
        "",
        "int main() {",
        "    std::ios::sync_with_stdio(false);",
        "    std::cin.tie(nullptr);",
        "",
        "    int n;",
        "    if (!(std::cin >> n)) return 0;",
        "    std::vector<std::pair<long long, long long>> intervals(n);",
        "    for (int i = 0; i < n; ++i) std::cin >> intervals[i].first >> intervals[i].second;",
        "",
        "    // Merge overlapping intervals and print each merged 'l r' on its own line",
        "    for (const auto& [l, r] : intervals) {",
        '        std::cout << l << " " << r << "\\n";',
        "    }",
        "    return 0;",
        "}",
      ].join("\n"),
      javascript: [
        'const fs = require("fs");',
        'const tokens = fs.readFileSync(0, "utf8").trim().split(/\\s+/);',
        "if (tokens.length >= 1) {",
        "  const n = Number(tokens[0]);",
        "  const intervals = [];",
        "  for (let i = 0; i < n; i++) {",
        "    intervals.push([Number(tokens[1 + 2 * i]), Number(tokens[2 + 2 * i])]);",
        "  }",
        "  // Merge overlapping intervals and print each merged 'l r' on its own line",
        "  for (const [l, r] of intervals) {",
        "    console.log(`${l} ${r}`);",
        "  }",
        "}",
      ].join("\n"),
    },
    testCases: [
      {
        input: "4\n1 3\n2 6\n8 10\n15 18\n",
        expectedOutput: "1 6\n8 10\n15 18\n",
        isHidden: false,
      },
      {
        input: "2\n1 4\n4 5\n",
        expectedOutput: "1 5\n",
        isHidden: false,
      },
      {
        input: "1\n7 7\n",
        expectedOutput: "7 7\n",
        isHidden: true,
      },
      {
        input: "3\n5 10\n1 3\n2 6\n",
        expectedOutput: "1 10\n",
        isHidden: true,
      },
      {
        input: "4\n1 10\n2 3\n4 8\n9 9\n",
        expectedOutput: "1 10\n",
        isHidden: true,
      },
      {
        input: "3\n-10 -5\n-6 -1\n0 2\n",
        expectedOutput: "-10 -1\n0 2\n",
        isHidden: true,
      },
      {
        input: "5\n10 12\n1 2\n3 4\n5 6\n11 15\n",
        expectedOutput: "1 2\n3 4\n5 6\n10 15\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "relay-grid",
    title: "Relay Grid",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Model a 2D grid as an unweighted graph with 4-directional neighbor transitions.",
      "Find shortest-path distance with Breadth-First Search (BFS) and detect unreachable targets.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "You are navigating a grid of `R` rows and `C` columns:",
      "- `.` is an open cell",
      "- `#` is a blocked wall",
      "- `S` is your starting cell",
      "- `E` is the target exit cell",
      "",
      "In one step you may move up, down, left, or right into an adjacent non-wall cell. Print the minimum number of steps required to reach `E` from `S`, or `-1` if `E` is unreachable.",
      "",
      "### Input",
      "- Line 1: two integers `R` and `C`.",
      "- Next `R` lines: a string of length `C` representing each grid row.",
      "",
      "### Output",
      "- Print a single integer: the shortest path length, or `-1`.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= R, C <= 500`",
      "- The grid contains exactly one `S` and exactly one `E`.",
    ].join("\n"),
    starterCode: {
      python: [
        "import sys",
        "",
        "def solve() -> None:",
        "    lines = [line.strip() for line in sys.stdin.read().splitlines() if line.strip()]",
        "    if not lines:",
        "        return",
        "    r, c = map(int, lines[0].split())",
        "    grid = lines[1 : 1 + r]",
        "    # Print minimum steps from S to E, or -1 if unreachable",
        "    print(-1)",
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
        "    int r, c;",
        "    if (!(std::cin >> r >> c)) return 0;",
        "    std::vector<std::string> grid(r);",
        "    for (int i = 0; i < r; ++i) std::cin >> grid[i];",
        "",
        "    // Print minimum steps from S to E, or -1 if unreachable",
        '    std::cout << "-1\\n";',
        "    return 0;",
        "}",
      ].join("\n"),
      javascript: [
        'const fs = require("fs");',
        'const lines = fs.readFileSync(0, "utf8").trim().split(/\\r?\\n/);',
        "if (lines.length >= 1) {",
        "  const [r, c] = lines[0].trim().split(/\\s+/).map(Number);",
        "  const grid = lines.slice(1, 1 + r);",
        "  // Print minimum steps from S to E, or -1 if unreachable",
        "  console.log(-1);",
        "}",
      ].join("\n"),
    },
    testCases: [
      {
        input: "3 4\nS..#\n.##.\n...E\n",
        expectedOutput: "5\n",
        isHidden: false,
      },
      {
        input: "2 3\nS#E\n.#.\n",
        expectedOutput: "-1\n",
        isHidden: false,
      },
      {
        input: "1 2\nSE\n",
        expectedOutput: "1\n",
        isHidden: false,
      },
      {
        input: "4 4\nS...\n###.\nE...\n....\n",
        expectedOutput: "8\n",
        isHidden: true,
      },
      {
        input: "5 5\nS.#..\n..#.#\n#.#..\n..#.#\n....E\n",
        expectedOutput: "8\n",
        isHidden: true,
      },
      {
        input: "3 3\nS#.\n###\n..E\n",
        expectedOutput: "-1\n",
        isHidden: true,
      },
      {
        input: "4 5\nS...#\n.##.#\n..#..\n#...E\n",
        expectedOutput: "7\n",
        isHidden: true,
      },
      {
        input: "1 5\nS...E\n",
        expectedOutput: "4\n",
        isHidden: true,
      },
    ],
  },
];

const FOUNDATIONAL_SOLVERS: Record<string, ReferenceSolver> = {
  "pair-signal"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const target = tokens[1];
    const nums = tokens.slice(2, 2 + n);
    const matches = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (nums[i] + nums[j] === target) matches.push(`${i} ${j}`);
      }
    }
    if (matches.length !== 1) {
      throw new Error(`Expected unique pair for pair-signal, found ${matches.length}`);
    }
    return matches[0];
  },
  "bracket-audit"(input) {
    const s = input.trim();
    const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
    const stack: string[] = [];
    for (const ch of s) {
      if (ch === "(" || ch === "[" || ch === "{") {
        stack.push(ch);
      } else if (stack.pop() !== pairs[ch]) {
        return "NO";
      }
    }
    return stack.length === 0 ? "YES" : "NO";
  },
  "deploy-windows"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const intervals: Array<[number, number]> = [];
    for (let i = 0; i < n; i++) {
      intervals.push([tokens[1 + 2 * i], tokens[2 + 2 * i]]);
    }
    intervals.sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
    const merged: Array<[number, number]> = [];
    for (const [l, r] of intervals) {
      if (merged.length === 0 || l > merged[merged.length - 1][1]) {
        merged.push([l, r]);
      } else {
        merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], r);
      }
    }
    return merged.map(([l, r]) => `${l} ${r}`).join("\n");
  },
  "relay-grid"(input) {
    const lines = input.trim().split(/\r?\n/);
    const [rows, cols] = lines[0].trim().split(/\s+/).map(Number);
    const grid = lines.slice(1, 1 + rows);
    let sr = -1;
    let sc = -1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] === "S") {
          sr = r;
          sc = c;
        }
      }
    }
    const dist = Array.from({ length: rows }, () => Array<number>(cols).fill(-1));
    dist[sr][sc] = 0;
    const queue: Array<[number, number]> = [[sr, sc]];
    const dirs: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let head = 0; head < queue.length; head++) {
      const [r, c] = queue[head];
      if (grid[r][c] === "E") return String(dist[r][c]);
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (
          nr >= 0 &&
          nr < rows &&
          nc >= 0 &&
          nc < cols &&
          grid[nr][nc] !== "#" &&
          dist[nr][nc] === -1
        ) {
          dist[nr][nc] = dist[r][c] + 1;
          queue.push([nr, nc]);
        }
      }
    }
    return "-1";
  },
};

export const CURATED_PROBLEMS: readonly CuratedProblemDefinition[] = [
  ...FOUNDATIONAL_PROBLEMS,
  ...CC101_PROBLEMS,
  ...CC102_PROBLEMS,
  ...CC103_PROBLEMS,
  ...EXPLORE_PROBLEMS,
  ...COMPETITIVE_HARD_PROBLEMS,
];

export const CURATED_REFERENCE_SOLVERS: Record<string, ReferenceSolver> = {
  ...FOUNDATIONAL_SOLVERS,
  ...CC101_SOLVERS,
  ...CC102_SOLVERS,
  ...CC103_SOLVERS,
  ...EXPLORE_SOLVERS,
  ...COMPETITIVE_HARD_SOLVERS,
};
