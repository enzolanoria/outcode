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
      "#include <string>",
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

export const CC103_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "first-threshold-index",
    title: "First Threshold Index",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Implement O(log n) lower-bound binary search on a sorted array with duplicates.",
      "Analyze why O(n * q) linear search exceeds time limits on large inputs.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given a non-decreasing sorted array `a[0..n-1]` and `q` threshold queries `x`, print for each query the smallest 0-based index `i` such that `a[i] >= x`, or `-1` if no such index exists.",
      "",
      "### Input",
      "- Line 1: two integers `n q`.",
      "- Line 2: `n` sorted integers `a[0] <= a[1] <= ... <= a[n - 1]`.",
      "- Line 3: `q` query integers.",
      "",
      "### Output",
      "- Print `q` lines, each with the lower-bound index or `-1`.",
      "",
      "### Example Explanation",
      "- In `[2, 4, 4, 7, 10]`, first index `>= 4` is `1`, `>= 5` is `3`, and `>= 11` is `-1`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n, q <= 100,000`", "- `-10^9 <= a[i], x <= 10^9`"].join("\n"),
    starterCode: starters("Answer q lower-bound binary search queries", "-1"),
    testCases: [
      { input: "5 3\n2 4 4 7 10\n4 5 11\n", expectedOutput: "1\n3\n-1\n", isHidden: false },
      { input: "3 2\n1 1 1\n1 0\n", expectedOutput: "0\n0\n", isHidden: false },
      { input: "1 3\n5\n4 5 6\n", expectedOutput: "0\n0\n-1\n", isHidden: true },
      {
        input: "5 4\n-10 -5 -5 0 10\n-10 -5 -4 10\n",
        expectedOutput: "0\n1\n3\n4\n",
        isHidden: true,
      },
      { input: "4 2\n10 20 30 40\n25 40\n", expectedOutput: "2\n3\n", isHidden: true },
      { input: "6 3\n0 0 2 2 2 9\n2 3 10\n", expectedOutput: "2\n5\n-1\n", isHidden: true },
      {
        input: "2 2\n-1000000000 1000000000\n0 1000000000\n",
        expectedOutput: "1\n1\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "cable-cut-planner",
    title: "Cable Cut Planner",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Apply binary search over a monotonic answer space.",
      "Write an O(n) feasibility predicate avoiding division-by-zero and integer overflow.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A networking lab has `n` ethernet cables of integer lengths `L[0..n-1]`. You need at least `k` equal-length integer pieces of length `d >= 1` (each cable of length `L[i]` yields `floor(L[i] / d)` pieces; leftover scraps cannot be joined).",
      "",
      "Find the maximum possible integer piece length `d`, or print `0` if even `d = 1` cannot produce `k` pieces.",
      "",
      "### Input",
      "- Line 1: two integers `n k`.",
      "- Line 2: `n` positive integers `L[0] ... L[n - 1]`.",
      "",
      "### Output",
      "- Print the maximum integer piece length `d`, or `0`.",
      "",
      "### Example Explanation",
      "- With `[8, 5, 7]` and `k = 4`, length `4` yields `2 + 1 + 1 = 4` pieces, while length `5` yields only `3` -> `4`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `1 <= k <= 10^9`", "- `1 <= L[i] <= 10^9`"].join(
      "\n",
    ),
    starterCode: starters("Binary search maximum equal cable length d", "0"),
    testCases: [
      { input: "3 4\n8 5 7\n", expectedOutput: "4\n", isHidden: false },
      { input: "2 10\n3 4\n", expectedOutput: "0\n", isHidden: false },
      { input: "1 1\n1000000000\n", expectedOutput: "1000000000\n", isHidden: true },
      { input: "3 7\n1 2 4\n", expectedOutput: "1\n", isHidden: true },
      { input: "4 11\n802 743 457 539\n", expectedOutput: "200\n", isHidden: true },
      { input: "3 3\n10 10 10\n", expectedOutput: "10\n", isHidden: true },
      { input: "3 5\n100 1 1\n", expectedOutput: "20\n", isHidden: true },
    ],
  },
  {
    slug: "subarray-window-cap",
    title: "Subarray Window Cap",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Maintain a two-pointer sliding window in O(n) time over non-negative arrays.",
      "Reason about pointer monotonicity when expanding and shrinking the window.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an array of `n` positive integers `a[0..n-1]` and an integer budget `B`, find the maximum length of a contiguous subarray whose sum is at most `B` (or `0` if every single element exceeds `B`).",
      "",
      "### Input",
      "- Line 1: two integers `n B`.",
      "- Line 2: `n` positive integers `a[0] ... a[n - 1]`.",
      "",
      "### Output",
      "- Print the maximum valid contiguous subarray length.",
      "",
      "### Example Explanation",
      "- In `[3, 1, 2, 1, 5]` with `B = 4`, `[1, 2, 1]` sums to `4` with length `3`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `0 <= B <= 10^14`", "- `1 <= a[i] <= 10^9`"].join(
      "\n",
    ),
    starterCode: starters("Find longest contiguous subarray with sum <= B", "0"),
    testCases: [
      { input: "5 4\n3 1 2 1 5\n", expectedOutput: "3\n", isHidden: false },
      { input: "3 2\n5 6 7\n", expectedOutput: "0\n", isHidden: false },
      { input: "4 100\n10 20 30 40\n", expectedOutput: "4\n", isHidden: true },
      { input: "1 5\n5\n", expectedOutput: "1\n", isHidden: true },
      { input: "6 7\n2 3 1 2 4 3\n", expectedOutput: "3\n", isHidden: true },
      { input: "5 0\n1 1 1 1 1\n", expectedOutput: "0\n", isHidden: true },
      {
        input: "5 10000000000\n1000000000 1000000000 1000000000 1000000000 1000000000\n",
        expectedOutput: "5\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "playlist-cursor-sim",
    title: "Playlist Cursor Sim",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Simulate O(1) cursor insertions, deletions, and movements using a doubly linked list or two-stack/deque representation.",
      "Handle boundary cursor moves and empty-list deletions gracefully.",
    ],
    conceptPracticeNote:
      "Concept practice: doubly linked lists or two stacks (left/right of cursor) both achieve O(1) per command; input/output judging verifies the resulting sequence and performance rather than internal node classes.",
    statementMd: [
      "Maintain an initially empty sequence of integer track IDs with a cursor positioned **between** elements (initially at position `0`). Process `q` commands:",
      "- `ADD x`: insert `x` immediately to the **left** of the cursor (cursor remains immediately after `x`)",
      "- `LEFT`: move cursor one element left if possible (no-op at start)",
      "- `RIGHT`: move cursor one element right if possible (no-op at end)",
      "- `DEL`: delete the element immediately to the **left** of the cursor if one exists (no-op at start)",
      "",
      "After all commands, print the final sequence space-separated, or `EMPTY` if no elements remain.",
      "",
      "### Input",
      "- Line 1: integer `q`.",
      "- Next `q` lines: one command each.",
      "",
      "### Output",
      "- Print the final space-separated sequence, or `EMPTY`.",
      "",
      "### Example Explanation",
      "- `ADD 10`, `ADD 20`, `LEFT`, `ADD 15`, `RIGHT`, `DEL` yields `[10, 15]`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= q <= 100,000`", "- `1 <= x <= 10^9`"].join("\n"),
    starterCode: starters("Simulate cursor sequence operations", "EMPTY"),
    testCases: [
      {
        input: "6\nADD 10\nADD 20\nLEFT\nADD 15\nRIGHT\nDEL\n",
        expectedOutput: "10 15\n",
        isHidden: false,
      },
      {
        input: "3\nDEL\nLEFT\nRIGHT\n",
        expectedOutput: "EMPTY\n",
        isHidden: false,
      },
      {
        input: "5\nADD 1\nADD 2\nADD 3\nLEFT\nDEL\n",
        expectedOutput: "1 3\n",
        isHidden: true,
      },
      {
        input: "6\nADD 5\nLEFT\nADD 4\nLEFT\nADD 3\nLEFT\n",
        expectedOutput: "3 4 5\n",
        isHidden: true,
      },
      {
        input: "4\nADD 7\nDEL\nADD 8\nDEL\n",
        expectedOutput: "EMPTY\n",
        isHidden: true,
      },
      {
        input: "7\nADD 1\nADD 2\nLEFT\nLEFT\nDEL\nRIGHT\nADD 9\n",
        expectedOutput: "1 9 2\n",
        isHidden: true,
      },
      {
        input: "5\nADD 100\nRIGHT\nRIGHT\nADD 200\nLEFT\n",
        expectedOutput: "100 200\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "next-warmer-reading",
    title: "Next Warmer Reading",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Apply a monotonic decreasing stack of indices to compute next greater distances in O(n) time.",
      "Avoid O(n^2) nested scanning on monotonic sequences.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given `n` hourly integer temperature readings `t[0..n-1]`, compute for each hour `i` how many hours you must wait until a **strictly warmer** reading (`t[j] > t[i]` with smallest `j > i`), or `0` if no warmer hour follows.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` space-separated integers `t[0] ... t[n - 1]`.",
      "",
      "### Output",
      "- Print `n` space-separated wait counts.",
      "",
      "### Example Explanation",
      "- For `[28, 29, 27, 31, 30]`: waits are `[1, 2, 1, 0, 0]`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `-50 <= t[i] <= 100`"].join("\n"),
    starterCode: starters("Compute distance to next strictly warmer reading", "0"),
    testCases: [
      { input: "5\n28 29 27 31 30\n", expectedOutput: "1 2 1 0 0\n", isHidden: false },
      { input: "4\n30 30 30 30\n", expectedOutput: "0 0 0 0\n", isHidden: false },
      { input: "1\n25\n", expectedOutput: "0\n", isHidden: true },
      { input: "5\n10 20 30 40 50\n", expectedOutput: "1 1 1 1 0\n", isHidden: true },
      { input: "5\n50 40 30 20 10\n", expectedOutput: "0 0 0 0 0\n", isHidden: true },
      { input: "6\n30 25 26 24 29 31\n", expectedOutput: "5 1 2 1 1 0\n", isHidden: true },
      { input: "4\n-10 -20 -15 -5\n", expectedOutput: "3 1 1 0\n", isHidden: true },
    ],
  },
  {
    slug: "sliding-peak-monitor",
    title: "Sliding Peak Monitor",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Use a monotonic double-ended queue (deque) to maintain sliding window maxima in O(n) time.",
      "Evict out-of-window front indices and dominated back indices cleanly.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given `n` server load integers `a[0..n-1]` and window width `k` (`1 <= k <= n`), output the maximum value inside every contiguous window `[i, i + k - 1]` for `i = 0 .. n - k`.",
      "",
      "### Input",
      "- Line 1: two integers `n k`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Print `n - k + 1` space-separated window maxima.",
      "",
      "### Example Explanation",
      "- For `[1, 3, -1, -3, 5, 3]` with `k = 3`: windows have maxima `3, 3, 5, 5`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= k <= n <= 100,000`", "- `-10^9 <= a[i] <= 10^9`"].join("\n"),
    starterCode: starters("Print maximum in every sliding window of size k", "0"),
    testCases: [
      { input: "6 3\n1 3 -1 -3 5 3\n", expectedOutput: "3 3 5 5\n", isHidden: false },
      { input: "4 1\n5 -2 8 1\n", expectedOutput: "5 -2 8 1\n", isHidden: false },
      { input: "4 4\n-5 -2 -9 -3\n", expectedOutput: "-2\n", isHidden: true },
      { input: "5 2\n1 2 3 4 5\n", expectedOutput: "2 3 4 5\n", isHidden: true },
      { input: "5 2\n5 4 3 2 1\n", expectedOutput: "5 4 3 2\n", isHidden: true },
      { input: "5 3\n7 7 7 7 7\n", expectedOutput: "7 7 7\n", isHidden: true },
      { input: "7 3\n9 1 2 8 3 4 7\n", expectedOutput: "9 8 8 8 7\n", isHidden: true },
    ],
  },
  {
    slug: "inversion-audit-count",
    title: "Inversion Audit Count",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Apply divide-and-conquer merge sort to count out-of-order pairs in O(n log n).",
      "Use 64-bit integers since inversion counts can reach n*(n-1)/2.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an array `a[0..n-1]`, count the number of inversion pairs `(i, j)` with `0 <= i < j < n` and `a[i] > a[j]`.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` space-separated integers.",
      "",
      "### Output",
      "- Print a single 64-bit integer: the total inversion count.",
      "",
      "### Example Explanation",
      "- In `[2, 4, 1, 3, 5]`, inversions are `(2, 1)`, `(4, 1)`, and `(4, 3)` -> `3`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `-10^9 <= a[i] <= 10^9`"].join("\n"),
    starterCode: starters("Count inversions in O(n log n) using merge sort", "0"),
    testCases: [
      { input: "5\n2 4 1 3 5\n", expectedOutput: "3\n", isHidden: false },
      { input: "4\n1 2 3 4\n", expectedOutput: "0\n", isHidden: false },
      { input: "4\n4 3 2 1\n", expectedOutput: "6\n", isHidden: false },
      { input: "1\n10\n", expectedOutput: "0\n", isHidden: true },
      { input: "5\n3 3 3 3 3\n", expectedOutput: "0\n", isHidden: true },
      { input: "6\n5 2 6 1 5 2\n", expectedOutput: "8\n", isHidden: true },
      { input: "5\n-1 -2 -3 -4 -5\n", expectedOutput: "10\n", isHidden: true },
      { input: "7\n7 5 6 4 1 2 3\n", expectedOutput: "17\n", isHidden: true },
    ],
  },
  {
    slug: "top-k-frequent-tags",
    title: "Top-K Frequent Tags",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Combine hash maps with custom sorting or heaps to rank frequent items.",
      "Enforce deterministic alphabetical tie-breaking among equal frequencies.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given `n` lowercase topic tags and an integer `k`, print the `k` most frequent distinct tags sorted by:",
      "- Frequency descending",
      "- Tag name lexicographically ascending on ties",
      "",
      "### Input",
      "- Line 1: two integers `n k`.",
      "- Line 2: `n` space-separated lowercase tags.",
      "",
      "### Output",
      "- Print `k` lines formatted as `tag count`.",
      "",
      "### Example Explanation",
      "- From `cpp py cpp js py py` with `k = 2`: `py` appears `3` times and `cpp` appears `2` times.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `1 <= k <=` number of distinct tags"].join("\n"),
    starterCode: starters("Print top k frequent tags with alphabetical tie-breaking", "tag 1"),
    testCases: [
      { input: "6 2\ncpp py cpp js py py\n", expectedOutput: "py 3\ncpp 2\n", isHidden: false },
      {
        input: "4 2\nbeta alpha beta alpha\n",
        expectedOutput: "alpha 2\nbeta 2\n",
        isHidden: false,
      },
      { input: "1 1\ngraph\n", expectedOutput: "graph 1\n", isHidden: true },
      { input: "5 3\nd c b a e\n", expectedOutput: "a 1\nb 1\nc 1\n", isHidden: true },
      {
        input: "7 3\ndp bfs dp dfs bfs dp bfs\n",
        expectedOutput: "bfs 3\ndp 3\ndfs 1\n",
        isHidden: true,
      },
      { input: "4 1\nheap heap heap heap\n", expectedOutput: "heap 4\n", isHidden: true },
      { input: "6 2\nz a z b b a\n", expectedOutput: "a 2\nb 2\n", isHidden: true },
    ],
  },
  {
    slug: "bst-level-order-audit",
    title: "BST Level Order Audit",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Insert keys into a standard Binary Search Tree (left `< node`, right `> node`).",
      "Compute tree height (in edges) and perform breadth-first level-order traversal with a queue.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Insert `n` distinct integers into an initially empty Binary Search Tree in the exact order given (values strictly smaller go left; values strictly larger go right).",
      "",
      "Print:",
      "- Line 1: the tree height in edges (`0` for a single-node tree)",
      "- Line 2: the level-order (top-to-bottom, left-to-right BFS) traversal of all `n` values",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Line 2: `n` distinct space-separated integers.",
      "",
      "### Output",
      "- Line 1: integer height.",
      "- Line 2: `n` space-separated integers in level order.",
      "",
      "### Example Explanation",
      "- Inserting `[5, 2, 8, 1, 3]` puts `5` at root, `2` and `8` at depth 1, and `1` and `3` at depth 2 -> height `2`, BFS `5 2 8 1 3`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 2,000`", "- All `n` integers are distinct (`-10^9..10^9`)."].join(
      "\n",
    ),
    starterCode: starters(
      "Build BST in input order and print height + level-order traversal",
      "0\n0",
    ),
    testCases: [
      { input: "5\n5 2 8 1 3\n", expectedOutput: "2\n5 2 8 1 3\n", isHidden: false },
      { input: "1\n42\n", expectedOutput: "0\n42\n", isHidden: false },
      { input: "4\n1 2 3 4\n", expectedOutput: "3\n1 2 3 4\n", isHidden: true },
      { input: "4\n4 3 2 1\n", expectedOutput: "3\n4 3 2 1\n", isHidden: true },
      { input: "7\n4 2 6 1 3 5 7\n", expectedOutput: "2\n4 2 6 1 3 5 7\n", isHidden: true },
      { input: "6\n10 5 15 12 20 7\n", expectedOutput: "2\n10 5 15 7 12 20\n", isHidden: true },
      { input: "5\n0 -10 10 -5 5\n", expectedOutput: "2\n0 -10 10 -5 5\n", isHidden: true },
    ],
  },
  {
    slug: "task-priority-dispatcher",
    title: "Task Priority Dispatcher",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Implement or use a binary max-heap / priority queue with FIFO tie-breaking.",
      "Process interleaved push and pop operations in O(q log q) time.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A print-job dispatcher processes `q` commands using a max-priority queue:",
      "- `PUSH name priority`: enqueue task `name` with integer `priority`",
      "- `POP`: remove and print the name of the task with the **highest** `priority` (breaking ties by **earliest** `PUSH` order), or print `EMPTY` if the queue has no tasks",
      "",
      "### Input",
      "- Line 1: integer `q`.",
      "- Next `q` lines: one command (`PUSH name priority` or `POP`).",
      "",
      "### Output",
      "- Print one line per `POP` command.",
      "",
      "### Example Explanation",
      "- `PUSH lab 5`, `PUSH quiz 10`, `PUSH exam 10`, `POP`, `POP` pops `quiz` (pushed earlier at priority 10), then `exam`.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= q <= 100,000`",
      "- `-10^9 <= priority <= 10^9`",
      "- At least one `POP` command is present.",
    ].join("\n"),
    starterCode: starters("Dispatch tasks with max-priority queue and FIFO tie-breaking", "EMPTY"),
    testCases: [
      {
        input: "5\nPUSH lab 5\nPUSH quiz 10\nPUSH exam 10\nPOP\nPOP\n",
        expectedOutput: "quiz\nexam\n",
        isHidden: false,
      },
      {
        input: "4\nPOP\nPUSH a 1\nPOP\nPOP\n",
        expectedOutput: "EMPTY\na\nEMPTY\n",
        isHidden: false,
      },
      {
        input: "6\nPUSH t1 -5\nPUSH t2 -1\nPUSH t3 -10\nPOP\nPOP\nPOP\n",
        expectedOutput: "t2\nt1\nt3\n",
        isHidden: true,
      },
      {
        input: "7\nPUSH a 3\nPUSH b 3\nPOP\nPUSH c 3\nPOP\nPOP\nPOP\n",
        expectedOutput: "a\nb\nc\nEMPTY\n",
        isHidden: true,
      },
      {
        input: "6\nPUSH low 1\nPUSH high 100\nPOP\nPUSH mid 50\nPOP\nPOP\n",
        expectedOutput: "high\nmid\nlow\n",
        isHidden: true,
      },
      {
        input: "5\nPUSH first 0\nPUSH second 0\nPUSH third 0\nPOP\nPOP\n",
        expectedOutput: "first\nsecond\n",
        isHidden: true,
      },
      {
        input: "4\nPUSH alpha 1000000000\nPUSH beta -1000000000\nPOP\nPOP\n",
        expectedOutput: "alpha\nbeta\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "campus-network-clusters",
    title: "Campus Network Clusters",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Represent an undirected graph using adjacency lists.",
      "Find connected components and component sizes using BFS or iterative DFS in O(n + m).",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A campus LAN consists of `n` workstations numbered `0..n-1` connected by `m` undirected ethernet cables `(u, v)`.",
      "",
      "Compute:",
      "- `components`: total number of connected components (including isolated workstations)",
      "- `largest`: number of workstations in the largest connected component",
      "",
      "### Input",
      "- Line 1: two integers `n m`.",
      "- Next `m` lines: two integers `u v` (`0 <= u, v < n`).",
      "",
      "### Output",
      "- Print `components largest`.",
      "",
      "### Example Explanation",
      "- For `n = 5` with edges `(0,1)`, `(1,2)`, `(3,4)`: components are `{0,1,2}` (size 3) and `{3,4}` (size 2) -> `2 3`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 100,000`", "- `0 <= m <= 200,000`"].join("\n"),
    starterCode: starters("Count connected components and largest component size", "1 1"),
    testCases: [
      { input: "5 3\n0 1\n1 2\n3 4\n", expectedOutput: "2 3\n", isHidden: false },
      { input: "4 0\n", expectedOutput: "4 1\n", isHidden: false },
      { input: "1 0\n", expectedOutput: "1 1\n", isHidden: true },
      { input: "4 4\n0 1\n1 2\n2 3\n3 0\n", expectedOutput: "1 4\n", isHidden: true },
      { input: "6 3\n0 0\n1 2\n1 2\n", expectedOutput: "5 2\n", isHidden: true },
      { input: "7 4\n0 1\n2 3\n3 4\n4 5\n", expectedOutput: "3 4\n", isHidden: true },
      { input: "5 4\n0 1\n0 2\n0 3\n0 4\n", expectedOutput: "1 5\n", isHidden: true },
    ],
  },
  {
    slug: "course-prereq-order",
    title: "Course Prerequisite Order",
    difficulty: "hard",
    version: 1,
    baseTimeLimitMs: 2_000,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Detect directed graph cycles and construct a valid topological ordering with Kahn's algorithm.",
      "Combine in-degree tracking with a min-heap to produce the lexicographically smallest valid order.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A degree checklist has `n` courses numbered `0..n-1` and `m` prerequisite constraints `u v`, meaning course `u` must be completed before course `v`.",
      "",
      "Print the **lexicographically smallest** valid order of all `n` courses satisfying every prerequisite, or print `CYCLE` if no valid ordering exists.",
      "",
      "### Input",
      "- Line 1: two integers `n m`.",
      "- Next `m` lines: two integers `u v` (`0 <= u, v < n`).",
      "",
      "### Output",
      "- Print `n` space-separated course IDs, or `CYCLE`.",
      "",
      "### Example Explanation",
      "- With `n = 4` and edges `2->0`, `2->1`, `0->3`, `1->3`: course `2` must come first, then both `0` and `1` are unlocked (pick smaller `0` before `1`), then `3` -> `2 0 1 3`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 50,000`", "- `0 <= m <= 100,000`"].join("\n"),
    starterCode: starters("Compute lexicographically smallest topological sort or CYCLE", "CYCLE"),
    testCases: [
      { input: "4 4\n2 0\n2 1\n0 3\n1 3\n", expectedOutput: "2 0 1 3\n", isHidden: false },
      { input: "2 2\n0 1\n1 0\n", expectedOutput: "CYCLE\n", isHidden: false },
      { input: "3 0\n", expectedOutput: "0 1 2\n", isHidden: true },
      { input: "1 1\n0 0\n", expectedOutput: "CYCLE\n", isHidden: true },
      { input: "4 3\n3 2\n2 1\n1 0\n", expectedOutput: "3 2 1 0\n", isHidden: true },
      { input: "5 4\n4 2\n4 0\n2 1\n0 3\n", expectedOutput: "4 0 2 1 3\n", isHidden: true },
      { input: "4 4\n0 1\n1 2\n2 3\n3 1\n", expectedOutput: "CYCLE\n", isHidden: true },
    ],
  },
];

export const CC103_SOLVERS: Record<string, ReferenceSolver> = {
  "first-threshold-index"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const q = tokens[1];
    const arr = tokens.slice(2, 2 + n);
    const out = [];
    for (let i = 0; i < q; i++) {
      const target = tokens[2 + n + i];
      let lo = 0;
      let hi = n;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (arr[mid] < target) lo = mid + 1;
        else hi = mid;
      }
      out.push(lo < n ? String(lo) : "-1");
    }
    return out.join("\n");
  },
  "cable-cut-planner"(input) {
    const tokens = input.trim().split(/\s+/).map(BigInt);
    const n = Number(tokens[0]);
    const k = tokens[1];
    const arr = tokens.slice(2, 2 + n);
    let maxL = 0n;
    for (const v of arr) if (v > maxL) maxL = v;
    let lo = 0n;
    let hi = maxL;
    while (lo < hi) {
      const mid = (lo + hi + 1n) / 2n;
      let pieces = 0n;
      for (const v of arr) pieces += v / mid;
      if (pieces >= k) lo = mid;
      else hi = mid - 1n;
    }
    return lo.toString();
  },
  "subarray-window-cap"(input) {
    const tokens = input.trim().split(/\s+/).map(BigInt);
    const n = Number(tokens[0]);
    const B = tokens[1];
    const arr = tokens.slice(2, 2 + n);
    let left = 0;
    let sum = 0n;
    let best = 0;
    for (let right = 0; right < n; right++) {
      sum += arr[right];
      while (sum > B && left <= right) {
        sum -= arr[left++];
      }
      if (right - left + 1 > best) best = right - left + 1;
    }
    return String(best);
  },
  "playlist-cursor-sim"(input) {
    const lines = input.trim().split(/\r?\n/);
    const q = Number(lines[0].trim());
    const left: string[] = [];
    const right: string[] = [];
    for (let i = 1; i <= q; i++) {
      const parts = lines[i].trim().split(/\s+/);
      const cmd = parts[0];
      if (cmd === "ADD") left.push(parts[1]);
      else if (cmd === "LEFT") {
        const popped = left.pop();
        if (popped !== undefined) right.push(popped);
      } else if (cmd === "RIGHT") {
        const popped = right.pop();
        if (popped !== undefined) left.push(popped);
      } else if (cmd === "DEL") {
        if (left.length > 0) left.pop();
      }
    }
    const finalSeq = [...left, ...right.reverse()];
    return finalSeq.length ? finalSeq.join(" ") : "EMPTY";
  },
  "next-warmer-reading"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const temps = tokens.slice(1, 1 + n);
    const ans = new Array<number>(n).fill(0);
    const stack: number[] = [];
    for (let i = 0; i < n; i++) {
      while (stack.length > 0 && temps[i] > temps[stack[stack.length - 1]]) {
        const prev = stack.pop();
        if (prev !== undefined) ans[prev] = i - prev;
      }
      stack.push(i);
    }
    return ans.join(" ");
  },
  "sliding-peak-monitor"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const k = tokens[1];
    const arr = tokens.slice(2, 2 + n);
    const dq: number[] = [];
    const out: number[] = [];
    let head = 0;
    for (let i = 0; i < n; i++) {
      while (head < dq.length && dq[head] <= i - k) head += 1;
      while (head < dq.length && arr[dq[dq.length - 1]] <= arr[i]) dq.pop();
      dq.push(i);
      if (i >= k - 1) out.push(arr[dq[head]]);
    }
    return out.join(" ");
  },
  "inversion-audit-count"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const arr = tokens.slice(1, 1 + n);
    let inversions = 0n;
    function sort(a: number[]): number[] {
      if (a.length <= 1) return a;
      const mid = a.length >> 1;
      const left: number[] = sort(a.slice(0, mid));
      const right: number[] = sort(a.slice(mid));
      const merged: number[] = [];
      let i = 0;
      let j = 0;
      while (i < left.length && j < right.length) {
        if (left[i] <= right[j]) {
          merged.push(left[i++]);
        } else {
          inversions += BigInt(left.length - i);
          merged.push(right[j++]);
        }
      }
      while (i < left.length) merged.push(left[i++]);
      while (j < right.length) merged.push(right[j++]);
      return merged;
    }
    sort(arr);
    return inversions.toString();
  },
  "top-k-frequent-tags"(input) {
    const tokens = input.trim().split(/\s+/);
    const n = Number(tokens[0]);
    const k = Number(tokens[1]);
    const freq = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const tag = tokens[2 + i];
      freq.set(tag, (freq.get(tag) ?? 0) + 1);
    }
    const sorted = [...freq.entries()].sort((a, b) =>
      b[1] !== a[1] ? b[1] - a[1] : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
    );
    return sorted
      .slice(0, k)
      .map(([tag, cnt]) => `${tag} ${cnt}`)
      .join("\n");
  },
  "bst-level-order-audit"(input) {
    type BstNode = { v: number; l: BstNode | null; r: BstNode | null };
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const vals = tokens.slice(1, 1 + n);
    let root: BstNode | null = null;
    for (const v of vals) {
      if (!root) {
        root = { v, l: null, r: null };
        continue;
      }
      let cur: BstNode = root;
      for (;;) {
        if (v < cur.v) {
          if (!cur.l) {
            cur.l = { v, l: null, r: null };
            break;
          }
          cur = cur.l;
        } else {
          if (!cur.r) {
            cur.r = { v, l: null, r: null };
            break;
          }
          cur = cur.r;
        }
      }
    }
    const bfs: number[] = [];
    let maxDepth = 0;
    const queue: Array<{ node: BstNode | null; depth: number }> = [{ node: root, depth: 0 }];
    for (let i = 0; i < queue.length; i++) {
      const { node, depth } = queue[i];
      if (!node) continue;
      bfs.push(node.v);
      if (depth > maxDepth) maxDepth = depth;
      if (node.l) queue.push({ node: node.l, depth: depth + 1 });
      if (node.r) queue.push({ node: node.r, depth: depth + 1 });
    }
    return `${maxDepth}\n${bfs.join(" ")}`;
  },
  "task-priority-dispatcher"(input) {
    type TaskItem = { name: string; p: number; seq: number };
    const lines = input.trim().split(/\r?\n/);
    const q = Number(lines[0].trim());
    const heap: TaskItem[] = [];
    let seq = 0;
    const better = (a: TaskItem, b: TaskItem) => (a.p !== b.p ? a.p > b.p : a.seq < b.seq);
    function push(item: TaskItem) {
      heap.push(item);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (!better(heap[i], heap[p])) break;
        [heap[i], heap[p]] = [heap[p], heap[i]];
        i = p;
      }
    }
    function pop(): TaskItem | null {
      if (heap.length === 0) return null;
      const top = heap[0];
      const last = heap.pop();
      if (heap.length > 0 && last !== undefined) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let best = i;
          const l = 2 * i + 1;
          const r = 2 * i + 2;
          if (l < heap.length && better(heap[l], heap[best])) best = l;
          if (r < heap.length && better(heap[r], heap[best])) best = r;
          if (best === i) break;
          [heap[i], heap[best]] = [heap[best], heap[i]];
          i = best;
        }
      }
      return top;
    }
    const out: string[] = [];
    for (let i = 1; i <= q; i++) {
      const parts = lines[i].trim().split(/\s+/);
      if (parts[0] === "PUSH") {
        push({ name: parts[1], p: Number(parts[2]), seq: seq++ });
      } else {
        const top = pop();
        out.push(top ? top.name : "EMPTY");
      }
    }
    return out.join("\n");
  },
  "campus-network-clusters"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const m = tokens[1];
    const adj: number[][] = Array.from({ length: n }, () => []);
    for (let i = 0; i < m; i++) {
      const u = tokens[2 + 2 * i];
      const v = tokens[3 + 2 * i];
      if (u !== v) {
        adj[u].push(v);
        adj[v].push(u);
      }
    }
    const seen = new Uint8Array(n);
    let components = 0;
    let largest = 0;
    for (let s = 0; s < n; s++) {
      if (seen[s]) continue;
      components += 1;
      seen[s] = 1;
      const q = [s];
      for (let head = 0; head < q.length; head++) {
        const u = q[head];
        for (const v of adj[u]) {
          if (!seen[v]) {
            seen[v] = 1;
            q.push(v);
          }
        }
      }
      if (q.length > largest) largest = q.length;
    }
    return `${components} ${largest}`;
  },
  "course-prereq-order"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const m = tokens[1];
    const adj: number[][] = Array.from({ length: n }, () => []);
    const indeg = new Int32Array(n);
    for (let i = 0; i < m; i++) {
      const u = tokens[2 + 2 * i];
      const v = tokens[3 + 2 * i];
      adj[u].push(v);
      indeg[v] += 1;
    }
    // Min-heap for lexicographically smallest order.
    const heap: number[] = [];
    const push = (val: number) => {
      heap.push(val);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[i] >= heap[p]) break;
        [heap[i], heap[p]] = [heap[p], heap[i]];
        i = p;
      }
    };
    const pop = (): number => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length > 0 && last !== undefined) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let s = i;
          const l = 2 * i + 1;
          const r = 2 * i + 2;
          if (l < heap.length && heap[l] < heap[s]) s = l;
          if (r < heap.length && heap[r] < heap[s]) s = r;
          if (s === i) break;
          [heap[i], heap[s]] = [heap[s], heap[i]];
          i = s;
        }
      }
      return top;
    };
    for (let i = 0; i < n; i++) if (indeg[i] === 0) push(i);
    const order: number[] = [];
    while (heap.length > 0) {
      const u = pop();
      order.push(u);
      for (const v of adj[u]) {
        indeg[v] -= 1;
        if (indeg[v] === 0) push(v);
      }
    }
    return order.length === n ? order.join(" ") : "CYCLE";
  },
};
