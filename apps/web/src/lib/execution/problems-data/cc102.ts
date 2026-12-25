import type { CuratedProblemDefinition, ReferenceSolver } from "./types";

const ALL_LANGS = ["python", "cpp", "javascript"] as const;

function starters(hint: string, fallback: string) {
  return {
    python: [
      "import sys",
      "",
      "def solve() -> None:",
      "    raw = sys.stdin.read()",
      "    if not raw.strip():",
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
      'const raw = fs.readFileSync(0, "utf8");',
      "if (raw.trim().length > 0) {",
      `  // ${hint}`,
      `  console.log(${JSON.stringify(fallback)});`,
      "}",
    ].join("\n"),
  };
}

export const CC102_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "slug-line-normalizer",
    title: "Slug Line Normalizer",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Decompose string transformation rules into small pure helper functions.",
      "Normalize ASCII characters and collapse delimiter runs cleanly.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given `q` title lines, convert each line into a URL-safe slug:",
      "- Convert uppercase ASCII letters `A-Z` to lowercase `a-z`.",
      "- Replace any contiguous sequence of non-alphanumeric characters (anything outside `a-z`, `0-9`) with a single hyphen `-`.",
      "- Strip any leading or trailing `-`.",
      "- If no alphanumeric characters remain, output `empty`.",
      "",
      "### Input",
      "- Line 1: integer `q`.",
      "- Next `q` lines: one title line each.",
      "",
      "### Output",
      "- Print `q` lines, each containing the normalized slug.",
      "",
      "### Example Explanation",
      "- `  CC102: Lab #01!! ` lowercases to `cc102`, `lab`, `01` joined by single hyphens -> `cc102-lab-01`.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= q <= 1,000`",
      "- Each line has length `1..200` ASCII characters.",
    ].join("\n"),
    starterCode: starters("Normalize each title line into a lowercase hyphenated slug", "empty"),
    testCases: [
      {
        input: "3\n  CC102: Lab #01!! \nHello---World\n!!!___\n",
        expectedOutput: "cc102-lab-01\nhello-world\nempty\n",
        isHidden: false,
      },
      {
        input: "2\nBatStateU BSCS 2026\nA+B=C\n",
        expectedOutput: "batstateu-bscs-2026\na-b-c\n",
        isHidden: false,
      },
      {
        input: "1\nAlreadyValid99\n",
        expectedOutput: "alreadyvalid99\n",
        isHidden: true,
      },
      {
        input: "3\n---lead\ntrail---\n  a   b   c  \n",
        expectedOutput: "lead\ntrail\na-b-c\n",
        isHidden: true,
      },
      {
        input: "2\n007\n   \t  \n",
        expectedOutput: "007\nempty\n",
        isHidden: true,
      },
      {
        input: "2\nC++ & Python 3.12\n---9--8--7---\n",
        expectedOutput: "c-python-3-12\n9-8-7\n",
        isHidden: true,
      },
      {
        input: "1\nZ\n",
        expectedOutput: "z\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "run-length-badge",
    title: "Run-Length Badge",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Group consecutive equal characters in a single linear pass.",
      "Build output strings without quadratic string concatenation.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Compress a non-empty uppercase ASCII string `s` by replacing each maximal run of `k` identical characters `c` with:",
      "- `c` alone if `k == 1`",
      "- `c` followed immediately by the decimal integer `k` if `k > 1`",
      "",
      "### Input",
      "- Line 1: a non-empty string `s` of uppercase letters `A-Z`.",
      "",
      "### Output",
      "- Print the compressed string.",
      "",
      "### Example Explanation",
      "- `AAABCC` has runs `AAA` (`A3`), `B` (`B`), `CC` (`C2`) -> `A3BC2`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= |s| <= 100,000`", "- `s` contains only `A-Z`."].join("\n"),
    starterCode: starters("Run-length compress uppercase string s", "A"),
    testCases: [
      { input: "AAABCC\n", expectedOutput: "A3BC2\n", isHidden: false },
      { input: "ABCD\n", expectedOutput: "ABCD\n", isHidden: false },
      { input: "ZZZZZ\n", expectedOutput: "Z5\n", isHidden: false },
      { input: "X\n", expectedOutput: "X\n", isHidden: true },
      { input: "AABBAA\n", expectedOutput: "A2B2A2\n", isHidden: true },
      { input: "AAAAAAAAAAAA\n", expectedOutput: "A12\n", isHidden: true },
      { input: "ABBBCCCCCD\n", expectedOutput: "AB3C5D\n", isHidden: true },
      { input: "QQWEEERR\n", expectedOutput: "Q2WE3R2\n", isHidden: true },
    ],
  },
  {
    slug: "anagram-pair-audit",
    title: "Anagram Pair Audit",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Use fixed-size 26-letter frequency arrays or character maps inside reusable functions.",
      "Short-circuit unequal-length string comparisons early.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given `q` pairs of lowercase ASCII words `(a, b)`, determine for each pair whether `b` is an exact permutation (anagram) of `a`.",
      "",
      "### Input",
      "- Line 1: integer `q`.",
      "- Next `q` lines: two space-separated lowercase words `a b`.",
      "",
      "### Output",
      "- Print `YES` or `NO` on each of the `q` lines.",
      "",
      "### Example Explanation",
      "- `listen` and `silent` share identical letter counts -> `YES`; `aab` and `abb` differ -> `NO`.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= q <= 5,000`",
      "- Total characters across all pairs `<= 200,000`.",
    ].join("\n"),
    starterCode: starters("Check whether each word pair is an anagram", "NO"),
    testCases: [
      {
        input: "3\nlisten silent\naab abb\ncode deco\n",
        expectedOutput: "YES\nNO\nYES\n",
        isHidden: false,
      },
      { input: "2\nab abc\na a\n", expectedOutput: "NO\nYES\n", isHidden: false },
      { input: "1\nzzzz zzzz\n", expectedOutput: "YES\n", isHidden: true },
      { input: "2\nrat tar\nrat car\n", expectedOutput: "YES\nNO\n", isHidden: true },
      { input: "2\nbanana nabana\nbanana bannaa\n", expectedOutput: "YES\nYES\n", isHidden: true },
      {
        input: "2\nabcdefg gfedcba\nabcdefg gfedcbb\n",
        expectedOutput: "YES\nNO\n",
        isHidden: true,
      },
      { input: "1\nx y\n", expectedOutput: "NO\n", isHidden: true },
    ],
  },
  {
    slug: "seating-grid-totals",
    title: "Seating Grid Totals",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Traverse 2D arrays by both row-major and column-major order.",
      "Apply deterministic tie-breaking (lowest index) and conditional square-matrix checks.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A lab room has an `R × C` grid of integer scores `grid[r][c]` (`0 <= r < R`, `0 <= c < C`).",
      "",
      "Compute three integers:",
      "- `bestRow`: 0-based index of the row with the largest sum (smallest index on tie)",
      "- `bestCol`: 0-based index of the column with the largest sum (smallest index on tie)",
      "- `diagSum`: sum of the main diagonal `grid[i][i]` if `R == C`, or `-1` if `R != C`",
      "",
      "### Input",
      "- Line 1: two integers `R C`.",
      "- Next `R` lines: `C` space-separated integers.",
      "",
      "### Output",
      "- Print `bestRow bestCol diagSum`.",
      "",
      "### Example Explanation",
      "- For `2 × 2` `[[1, 5], [4, 2]]`: row sums are `[6, 6]` (tie -> `0`), col sums are `[5, 7]` (`1`), diagonal is `1 + 2 = 3` -> `0 1 3`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= R, C <= 300`", "- `-10^6 <= grid[r][c] <= 10^6`"].join("\n"),
    starterCode: starters(
      "Find best row index, best column index, and main diagonal sum",
      "0 0 -1",
    ),
    testCases: [
      { input: "2 2\n1 5\n4 2\n", expectedOutput: "0 1 3\n", isHidden: false },
      { input: "2 3\n1 2 3\n4 5 6\n", expectedOutput: "1 2 -1\n", isHidden: false },
      { input: "1 1\n-7\n", expectedOutput: "0 0 -7\n", isHidden: true },
      { input: "3 3\n-5 -2 -9\n-1 -4 -3\n-8 -6 -7\n", expectedOutput: "1 1 -16\n", isHidden: true },
      { input: "3 2\n10 1\n10 1\n5 20\n", expectedOutput: "2 0 -1\n", isHidden: true },
      { input: "3 3\n0 0 0\n0 0 0\n0 0 0\n", expectedOutput: "0 0 0\n", isHidden: true },
      { input: "2 4\n5 5 5 5\n1 9 2 8\n", expectedOutput: "0 1 -1\n", isHidden: true },
    ],
  },
  {
    slug: "matrix-quarter-turn",
    title: "Matrix Quarter Turn",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Map 2D matrix coordinates under 90-degree clockwise rotation (`new[c][n - 1 - r] = old[r][c]`).",
      "Format multi-row matrix output cleanly without trailing spaces.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an `N × N` integer matrix, rotate it **90 degrees clockwise** and print the resulting `N × N` matrix.",
      "",
      "### Input",
      "- Line 1: integer `N`.",
      "- Next `N` lines: `N` space-separated integers.",
      "",
      "### Output",
      "- Print `N` lines of `N` space-separated integers representing the rotated matrix.",
      "",
      "### Example Explanation",
      "- Top row `[1, 2]` becomes the right column `[1, 2]`, and bottom row `[3, 4]` becomes the left column `[3, 4]`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= N <= 200`", "- `-10^9 <= cell <= 10^9`"].join("\n"),
    starterCode: starters("Rotate N x N matrix 90 degrees clockwise", "0"),
    testCases: [
      { input: "2\n1 2\n3 4\n", expectedOutput: "3 1\n4 2\n", isHidden: false },
      {
        input: "3\n1 2 3\n4 5 6\n7 8 9\n",
        expectedOutput: "7 4 1\n8 5 2\n9 6 3\n",
        isHidden: false,
      },
      { input: "1\n42\n", expectedOutput: "42\n", isHidden: true },
      { input: "2\n-1 0\n5 -9\n", expectedOutput: "5 -1\n-9 0\n", isHidden: true },
      {
        input: "3\n1 0 0\n0 1 0\n0 0 1\n",
        expectedOutput: "0 0 1\n0 1 0\n1 0 0\n",
        isHidden: true,
      },
      {
        input: "4\n1 2 3 4\n5 6 7 8\n9 10 11 12\n13 14 15 16\n",
        expectedOutput: "13 9 5 1\n14 10 6 2\n15 11 7 3\n16 12 8 4\n",
        isHidden: true,
      },
      { input: "2\n9 9\n9 9\n", expectedOutput: "9 9\n9 9\n", isHidden: true },
    ],
  },
  {
    slug: "roster-tag-reconciler",
    title: "Roster Set Reconciler",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ["python"],
    learningObjectives: [
      "Use Python sets (`&`, `-`) and sorted tuples/lists to reconcile two student rosters.",
      "Deduplicate repeated student handles cleanly before comparing sets.",
    ],
    conceptPracticeNote:
      "Python track focus: tailored for practicing Python sets, deduplication, and sorted collections.",
    statementMd: [
      "Two lab attendance lists contain student usernames (which may include duplicates within a list).",
      "",
      "Compute three sorted lists of unique usernames:",
      "- Line 1: usernames present in **both** List A and List B (intersection)",
      "- Line 2: usernames present **only** in List A (`A - B`)",
      "- Line 3: usernames present **only** in List B (`B - A`)",
      "",
      "Print space-separated sorted usernames on each line, or `NONE` if a list is empty.",
      "",
      "### Input",
      "- Line 1: integer `nA` followed by `nA` usernames on Line 2 (if `nA == 0`, Line 2 is empty).",
      "- Next line: integer `nB` followed by `nB` usernames on the following line (if `nB == 0`, that line is empty).",
      "",
      "### Output",
      "- Exactly 3 lines: intersection, only-in-A, and only-in-B.",
      "",
      "### Example Explanation",
      "- `A = {ana, ben, ana}` and `B = {ben, carl}` -> both: `ben`, only A: `ana`, only B: `carl`.",
    ].join("\n"),
    constraintsMd: [
      "- `0 <= nA, nB <= 10,000`",
      "- Usernames are lowercase ASCII tokens (`a-z`, `0-9`, `_`).",
    ].join("\n"),
    starterCode: {
      python: [
        "import sys",
        "",
        "def solve() -> None:",
        "    tokens = sys.stdin.read().split()",
        "    if not tokens:",
        "        return",
        "    n_a = int(tokens[0])",
        "    set_a = set(tokens[1 : 1 + n_a])",
        "    n_b = int(tokens[1 + n_a])",
        "    set_b = set(tokens[2 + n_a : 2 + n_a + n_b])",
        "    # Print sorted intersection, A - B, and B - A (or NONE when empty)",
        "    print('NONE')",
        "    print('NONE')",
        "    print('NONE')",
        "",
        "if __name__ == '__main__':",
        "    solve()",
      ].join("\n"),
    },
    testCases: [
      {
        input: "3\nana ben ana\n2\nben carl\n",
        expectedOutput: "ben\nana\ncarl\n",
        isHidden: false,
      },
      {
        input: "2\nalex sam\n2\nsam alex\n",
        expectedOutput: "alex sam\nNONE\nNONE\n",
        isHidden: false,
      },
      {
        input: "0\n\n2\nzoe mia\n",
        expectedOutput: "NONE\nNONE\nmia zoe\n",
        isHidden: true,
      },
      {
        input: "2\na b\n0\n\n",
        expectedOutput: "NONE\na b\nNONE\n",
        isHidden: true,
      },
      {
        input: "0\n\n0\n\n",
        expectedOutput: "NONE\nNONE\nNONE\n",
        isHidden: true,
      },
      {
        input: "4\nd c b a\n3\ne f g\n",
        expectedOutput: "NONE\na b c d\ne f g\n",
        isHidden: true,
      },
      {
        input: "5\nkai kai rio leo rio\n4\nrio nia kai kai\n",
        expectedOutput: "kai rio\nleo\nnia\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "inventory-ledger-tally",
    title: "Inventory Ledger Tally",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Aggregate keyed deltas using dictionaries/maps.",
      "Filter out non-positive balances and sort entries using a multi-key comparator.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A campus robotics lab records `n` inventory adjustments of the form `item delta`, where `delta` is a signed integer.",
      "",
      "Sum all adjustments per `item`. Keep only items with final quantity **strictly greater than 0**, sorted by:",
      "- Final quantity descending",
      "- Item name lexicographically ascending on ties",
      "",
      "If no item has positive quantity, print `EMPTY`.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Next `n` lines: `item delta`.",
      "",
      "### Output",
      "- One `item total` per line, or `EMPTY`.",
      "",
      "### Example Explanation",
      "- `wire +5`, `led +3`, `wire -2`, `servo +3` leaves `led 3`, `servo 3`, `wire 3` (all tied at `3` -> alphabetical order).",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 50,000`", "- `-10^6 <= delta <= 10^6`"].join("\n"),
    starterCode: starters("Tally inventory deltas and sort surviving items", "EMPTY"),
    testCases: [
      {
        input: "4\nwire 5\nled 3\nwire -2\nservo 3\n",
        expectedOutput: "led 3\nservo 3\nwire 3\n",
        isHidden: false,
      },
      {
        input: "3\nbolt 4\nbolt -4\nnut -1\n",
        expectedOutput: "EMPTY\n",
        isHidden: false,
      },
      {
        input: "4\nresistor 10\ncapacitor 20\nresistor 15\nsensor 20\n",
        expectedOutput: "resistor 25\ncapacitor 20\nsensor 20\n",
        isHidden: true,
      },
      {
        input: "1\nuno 1\n",
        expectedOutput: "uno 1\n",
        isHidden: true,
      },
      {
        input: "3\ncable -5\ncable 10\ncable -2\n",
        expectedOutput: "cable 3\n",
        isHidden: true,
      },
      {
        input: "5\nb 2\na 2\nc 5\na -1\nb 3\n",
        expectedOutput: "b 5\nc 5\na 1\n",
        isHidden: true,
      },
      {
        input: "2\nitem_a 1000000\nitem_a 1000000\n",
        expectedOutput: "item_a 2000000\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "student-rank-board",
    title: "Student Rank Board",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Model structured records (structs, classes, or named tuples) with derived fields.",
      "Sort records using deterministic multi-field tie-breakers.",
    ],
    conceptPracticeNote:
      "Concept practice: grouping fields into a struct, class, or dataclass/tuple is encouraged; stdin/stdout judging verifies output ordering rather than internal type definitions.",
    statementMd: [
      "Given `n` student score records `name quiz lab exam`, compute each student's `total = quiz + lab + exam` and sort students by:",
      "- `total` descending",
      "- `exam` descending",
      "- `name` lexicographically ascending",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Next `n` lines: `name quiz lab exam` (single-token ASCII name, three integers `0..100`).",
      "",
      "### Output",
      "- Print `n` lines formatted as `rank name total` (1-based sequential ranks `1..n`).",
      "",
      "### Example Explanation",
      "- Both `kai` (`20 30 40` -> `90`) and `ana` (`30 25 35` -> `90`) total `90`, so `kai` ranks #1 because `exam = 40 > 35`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 50,000`", "- `0 <= quiz, lab, exam <= 100`"].join("\n"),
    starterCode: starters("Sort student records and print 1-based rank, name, total", "1 name 0"),
    testCases: [
      {
        input: "3\nana 30 25 35\nkai 20 30 40\nben 15 20 30\n",
        expectedOutput: "1 kai 90\n2 ana 90\n3 ben 65\n",
        isHidden: false,
      },
      {
        input: "2\nzoe 10 20 30\namy 10 20 30\n",
        expectedOutput: "1 amy 60\n2 zoe 60\n",
        isHidden: false,
      },
      {
        input: "1\nsolo 0 0 0\n",
        expectedOutput: "1 solo 0\n",
        isHidden: true,
      },
      {
        input: "4\nd 50 50 50\nc 40 50 60\nb 60 50 40\na 40 50 60\n",
        expectedOutput: "1 a 150\n2 c 150\n3 d 150\n4 b 150\n",
        isHidden: true,
      },
      {
        input: "3\nmia 100 100 100\nleo 99 100 100\nria 100 99 100\n",
        expectedOutput: "1 mia 300\n2 leo 299\n3 ria 299\n",
        isHidden: true,
      },
      {
        input: "3\np3 10 10 10\np2 20 20 20\np1 30 30 30\n",
        expectedOutput: "1 p1 90\n2 p2 60\n3 p3 30\n",
        isHidden: true,
      },
      {
        input: "2\nAlpha 10 10 10\nalpha 10 10 10\n",
        expectedOutput: "1 Alpha 30\n2 alpha 30\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "range-reverse-ops",
    title: "Range Reverse Ops",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ["cpp"],
    learningObjectives: [
      "Write a C++ helper using pointers or references to reverse a subarray `[l, r]` in place.",
      "Apply sequential in-place mutations accurately across multiple operations.",
    ],
    conceptPracticeNote:
      "C++ pointer/reference concept practice: write a helper accepting pointers/references (`int* left, int* right` or `std::vector<int>&`). Input/output judging verifies the final array and does not syntactically enforce pointer syntax.",
    statementMd: [
      "Given an array of `n` integers and `q` reversal operations `[l, r]` (`0 <= l <= r < n`), reverse the contiguous subarray from index `l` through `r` inclusive in place for each operation in order.",
      "",
      "### Input",
      "- Line 1: two integers `n q`.",
      "- Line 2: `n` space-separated integers.",
      "- Next `q` lines: two integers `l r`.",
      "",
      "### Output",
      "- Print the final `n` space-separated integers.",
      "",
      "### Example Explanation",
      "- Start `[1, 2, 3, 4, 5]`. Reverse `[1, 3]` -> `[1, 4, 3, 2, 5]`. Reverse `[0, 4]` -> `[5, 2, 3, 4, 1]`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 5,000`", "- `0 <= q <= 2,000`", "- `0 <= l <= r < n`"].join("\n"),
    starterCode: {
      cpp: [
        "#include <iostream>",
        "#include <utility>",
        "#include <vector>",
        "",
        "void reverseRange(int* left, int* right) {",
        "    while (left < right) {",
        "        std::swap(*left, *right);",
        "        ++left;",
        "        --right;",
        "    }",
        "}",
        "",
        "int main() {",
        "    std::ios::sync_with_stdio(false);",
        "    std::cin.tie(nullptr);",
        "",
        "    int n, q;",
        "    if (!(std::cin >> n >> q)) return 0;",
        "    std::vector<int> a(n);",
        "    for (int i = 0; i < n; ++i) std::cin >> a[i];",
        "    // Read q pairs (l, r) and apply reverseRange(&a[l], &a[r])",
        "    for (int i = 0; i < n; ++i) {",
        '        std::cout << a[i] << (i + 1 == n ? "\\n" : " ");',
        "    }",
        "    return 0;",
        "}",
      ].join("\n"),
    },
    testCases: [
      { input: "5 2\n1 2 3 4 5\n1 3\n0 4\n", expectedOutput: "5 2 3 4 1\n", isHidden: false },
      { input: "4 0\n10 20 30 40\n", expectedOutput: "10 20 30 40\n", isHidden: false },
      { input: "1 2\n9\n0 0\n0 0\n", expectedOutput: "9\n", isHidden: true },
      { input: "4 2\n1 2 3 4\n0 3\n0 3\n", expectedOutput: "1 2 3 4\n", isHidden: true },
      {
        input: "6 3\n1 2 3 4 5 6\n0 2\n3 5\n1 4\n",
        expectedOutput: "3 5 6 1 2 4\n",
        isHidden: true,
      },
      { input: "3 1\n-5 0 5\n0 1\n", expectedOutput: "0 -5 5\n", isHidden: true },
      { input: "5 3\n9 8 7 6 5\n2 4\n0 2\n2 2\n", expectedOutput: "5 8 9 6 7\n", isHidden: true },
    ],
  },
  {
    slug: "collatz-step-depth",
    title: "Collatz Step Depth",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Express a recurrence with a clean base case (`x == 1`) and recursive/iterative transitions.",
      "Use 64-bit integers to prevent intermediate overflow during `3 * x + 1` steps.",
    ],
    conceptPracticeNote:
      "Concept practice: designed for practicing recursion (or tail recursion) with base case `x == 1`; iterative solutions produce identical output and are also accepted.",
    statementMd: [
      "Starting from a positive integer `x`, repeatedly apply the Collatz rule until `x == 1`:",
      "- If `x` is even, replace `x` with `x / 2`.",
      "- If `x` is odd, replace `x` with `3 * x + 1`.",
      "",
      "For each of `q` starting integers, print `steps peak`, where `steps` is the number of transitions to reach `1` and `peak` is the maximum value visited (including the initial `x`).",
      "",
      "### Input",
      "- Line 1: integer `q`.",
      "- Next `q` lines: one positive integer `x`.",
      "",
      "### Output",
      "- Print `q` lines formatted as `steps peak`.",
      "",
      "### Example Explanation",
      "- `6 -> 3 -> 10 -> 5 -> 16 -> 8 -> 4 -> 2 -> 1` takes `8` steps with peak `16`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= q <= 200`", "- `1 <= x <= 100,000`"].join("\n"),
    starterCode: starters("Compute Collatz steps to 1 and peak value visited", "0 1"),
    testCases: [
      { input: "3\n6\n1\n3\n", expectedOutput: "8 16\n0 1\n7 16\n", isHidden: false },
      { input: "2\n2\n7\n", expectedOutput: "1 2\n16 52\n", isHidden: false },
      { input: "1\n27\n", expectedOutput: "111 9232\n", isHidden: true },
      { input: "2\n16\n9\n", expectedOutput: "4 16\n19 52\n", isHidden: true },
      { input: "2\n97\n100\n", expectedOutput: "118 9232\n25 100\n", isHidden: true },
      { input: "1\n77031\n", expectedOutput: "350 21933016\n", isHidden: true },
      { input: "2\n4\n5\n", expectedOutput: "2 4\n5 16\n", isHidden: true },
    ],
  },
  {
    slug: "nested-folder-depth",
    title: "Nested Folder Weight",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Parse nested parenthesis-delimited structures recursively or with a depth counter.",
      "Accumulate multi-digit integer tokens weighted by nesting depth.",
    ],
    conceptPracticeNote:
      "Concept practice: recursive descent parsing is encouraged here, though iterative depth tracking produces identical output and is also accepted.",
    statementMd: [
      "A directory tree is encoded as a balanced string containing `(`, `)`, commas `,`, and positive integers representing file sizes.",
      "",
      "Every integer sits at a nesting depth equal to the number of enclosing `(` parentheses around it (top-level `(...)` has depth `1`). Compute the sum of `size * depth` across all integers in the string.",
      "",
      "### Input",
      "- Line 1: a single non-empty encoded string without spaces.",
      "",
      "### Output",
      "- Print a single integer: the total depth-weighted sum.",
      "",
      "### Example Explanation",
      "- In `(10,(5,2),3)`: `10` and `3` are at depth `1` (`13`), while `5` and `2` are at depth `2` (`14`), totaling `27`.",
    ].join("\n"),
    constraintsMd: [
      "- `2 <= |s| <= 100,000`",
      "- Every file size is an integer `1..10^6`, and total weighted sum fits in 64-bit signed integer.",
    ].join("\n"),
    starterCode: starters("Compute sum(fileSize * nestingDepth)", "0"),
    testCases: [
      { input: "(10,(5,2),3)\n", expectedOutput: "27\n", isHidden: false },
      { input: "(((4)))\n", expectedOutput: "12\n", isHidden: false },
      { input: "()\n", expectedOutput: "0\n", isHidden: false },
      { input: "(1,2,3,4)\n", expectedOutput: "10\n", isHidden: true },
      { input: "(1,(2,(3,(4))))\n", expectedOutput: "30\n", isHidden: true },
      { input: "((100),(),(50,(25)))\n", expectedOutput: "375\n", isHidden: true },
      { input: "(1000000,(1000000))\n", expectedOutput: "3000000\n", isHidden: true },
      { input: "((1,1),(2,2))\n", expectedOutput: "12\n", isHidden: true },
    ],
  },
  {
    slug: "log-record-sanitizer",
    title: "Log Record Sanitizer",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: ALL_LANGS,
    learningObjectives: [
      "Parse structured text streams defensively without crashing on malformed lines.",
      "Validate field counts, enumerated keywords, and integer bounds cleanly.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Parse `n` raw log lines formatted as `LEVEL;CODE;MESSAGE`.",
      "",
      "A line is **valid** if and only if:",
      "- Splitting on `;` produces **exact 3 fields**.",
      "- `LEVEL` is one of `INFO`, `WARN`, or `ERROR` (exact uppercase).",
      "- `CODE` consists solely of ASCII digits (`0-9`) and parses to an integer in `100..599`.",
      "- `MESSAGE` after trimming leading/trailing spaces is non-empty.",
      "",
      "Count valid `INFO`, `WARN`, `ERROR` records and total `REJECTED` malformed lines.",
      "",
      "### Input",
      "- Line 1: integer `n`.",
      "- Next `n` lines: raw log text.",
      "",
      "### Output",
      "- Print four space-separated integers: `infoCount warnCount errorCount rejectedCount`.",
      "",
      "### Example Explanation",
      "- `INFO;200;ok` and `ERROR;500;db fail` are valid; `WARN;99;low` (`< 100`) and `INFO;200` (2 fields) are rejected -> `1 0 1 2`.",
    ].join("\n"),
    constraintsMd: ["- `1 <= n <= 10,000`", "- Each line has at most `200` characters."].join("\n"),
    starterCode: starters(
      "Validate structured log lines and print level + rejected counts",
      "0 0 0 0",
    ),
    testCases: [
      {
        input: "4\nINFO;200;ok\nWARN;99;low\nERROR;500;db fail\nINFO;200\n",
        expectedOutput: "1 0 1 2\n",
        isHidden: false,
      },
      {
        input: "3\nWARN;404;missing\nINFO;100;init\nDEBUG;200;trace\n",
        expectedOutput: "1 1 0 1\n",
        isHidden: false,
      },
      {
        input: "3\nINFO;200;   \nERROR;600;too high\nWARN;abc;nan\n",
        expectedOutput: "0 0 0 3\n",
        isHidden: true,
      },
      {
        input: "2\nINFO;200;extra;semi\ninfo;200;lowercase\n",
        expectedOutput: "0 0 0 2\n",
        isHidden: true,
      },
      {
        input: "3\nINFO;599;max\nWARN;100;min\nERROR;0200;leading zero digits\n",
        expectedOutput: "1 1 1 0\n",
        isHidden: true,
      },
      {
        input: "2\nERROR;-200;negative\nWARN;+200;plus sign\n",
        expectedOutput: "0 0 0 2\n",
        isHidden: true,
      },
      {
        input: "1\nWARN;301; moved \n",
        expectedOutput: "0 1 0 0\n",
        isHidden: true,
      },
    ],
  },
];

export const CC102_SOLVERS: Record<string, ReferenceSolver> = {
  "slug-line-normalizer"(input) {
    const lines = input.replace(/\r\n?/g, "\n").split("\n");
    const q = Number(lines[0].trim());
    const out = [];
    for (let i = 1; i <= q; i++) {
      const slug = (lines[i] ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      out.push(slug || "empty");
    }
    return out.join("\n");
  },
  "run-length-badge"(input) {
    const s = input.trim();
    let res = "";
    let i = 0;
    while (i < s.length) {
      let j = i + 1;
      while (j < s.length && s[j] === s[i]) j += 1;
      const count = j - i;
      res += count > 1 ? `${s[i]}${count}` : s[i];
      i = j;
    }
    return res;
  },
  "anagram-pair-audit"(input) {
    const tokens = input.trim().split(/\s+/);
    const q = Number(tokens[0]);
    const out = [];
    for (let i = 0; i < q; i++) {
      const a = tokens[1 + 2 * i];
      const b = tokens[2 + 2 * i];
      if (a.length !== b.length) {
        out.push("NO");
        continue;
      }
      const counts = new Int32Array(26);
      for (let k = 0; k < a.length; k++) {
        counts[a.charCodeAt(k) - 97] += 1;
        counts[b.charCodeAt(k) - 97] -= 1;
      }
      out.push(counts.every((v) => v === 0) ? "YES" : "NO");
    }
    return out.join("\n");
  },
  "seating-grid-totals"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const R = tokens[0];
    const C = tokens[1];
    const rowSums = new Array(R).fill(0);
    const colSums = new Array(C).fill(0);
    let diag = 0;
    let idx = 2;
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const val = tokens[idx++];
        rowSums[r] += val;
        colSums[c] += val;
        if (R === C && r === c) diag += val;
      }
    }
    let bestRow = 0;
    for (let r = 1; r < R; r++) if (rowSums[r] > rowSums[bestRow]) bestRow = r;
    let bestCol = 0;
    for (let c = 1; c < C; c++) if (colSums[c] > colSums[bestCol]) bestCol = c;
    return `${bestRow} ${bestCol} ${R === C ? diag : -1}`;
  },
  "matrix-quarter-turn"(input) {
    const tokens = input.trim().split(/\s+/);
    const n = Number(tokens[0]);
    const grid = [];
    let idx = 1;
    for (let r = 0; r < n; r++) {
      grid.push(tokens.slice(idx, idx + n));
      idx += n;
    }
    const out = [];
    for (let r = 0; r < n; r++) {
      const row = [];
      for (let c = 0; c < n; c++) {
        row.push(grid[n - 1 - c][r]);
      }
      out.push(row.join(" "));
    }
    return out.join("\n");
  },
  "roster-tag-reconciler"(input) {
    const tokens = input.trim().split(/\s+/).filter(Boolean);
    const nA = Number(tokens[0]);
    const setA = new Set(tokens.slice(1, 1 + nA));
    const nB = Number(tokens[1 + nA]);
    const setB = new Set(tokens.slice(2 + nA, 2 + nA + nB));
    const both = [...setA].filter((x) => setB.has(x)).sort();
    const onlyA = [...setA].filter((x) => !setB.has(x)).sort();
    const onlyB = [...setB].filter((x) => !setA.has(x)).sort();
    return [both, onlyA, onlyB].map((arr) => (arr.length ? arr.join(" ") : "NONE")).join("\n");
  },
  "inventory-ledger-tally"(input) {
    const tokens = input.trim().split(/\s+/);
    const n = Number(tokens[0]);
    const map = new Map();
    for (let i = 0; i < n; i++) {
      const name = tokens[1 + 2 * i];
      const delta = Number(tokens[2 + 2 * i]);
      map.set(name, (map.get(name) ?? 0) + delta);
    }
    const items = [...map.entries()]
      .filter(([, total]) => total > 0)
      .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return items.length ? items.map(([k, v]) => `${k} ${v}`).join("\n") : "EMPTY";
  },
  "student-rank-board"(input) {
    const tokens = input.trim().split(/\s+/);
    const n = Number(tokens[0]);
    const rows = [];
    for (let i = 0; i < n; i++) {
      const name = tokens[1 + 4 * i];
      const quiz = Number(tokens[2 + 4 * i]);
      const lab = Number(tokens[3 + 4 * i]);
      const exam = Number(tokens[4 + 4 * i]);
      rows.push({ name, exam, total: quiz + lab + exam });
    }
    rows.sort((a, b) =>
      b.total !== a.total
        ? b.total - a.total
        : b.exam !== a.exam
          ? b.exam - a.exam
          : a.name < b.name
            ? -1
            : a.name > b.name
              ? 1
              : 0,
    );
    return rows.map((r, i) => `${i + 1} ${r.name} ${r.total}`).join("\n");
  },
  "range-reverse-ops"(input) {
    const tokens = input.trim().split(/\s+/).map(Number);
    const n = tokens[0];
    const q = tokens[1];
    const arr = tokens.slice(2, 2 + n);
    let idx = 2 + n;
    for (let i = 0; i < q; i++) {
      let l = tokens[idx++];
      let r = tokens[idx++];
      while (l < r) {
        const tmp = arr[l];
        arr[l] = arr[r];
        arr[r] = tmp;
        l += 1;
        r -= 1;
      }
    }
    return arr.join(" ");
  },
  "collatz-step-depth"(input) {
    const tokens = input.trim().split(/\s+/).map(BigInt);
    const q = Number(tokens[0]);
    const out = [];
    for (let i = 0; i < q; i++) {
      let x = tokens[1 + i];
      let steps = 0;
      let peak = x;
      while (x !== 1n) {
        x = x % 2n === 0n ? x / 2n : 3n * x + 1n;
        steps += 1;
        if (x > peak) peak = x;
      }
      out.push(`${steps} ${peak}`);
    }
    return out.join("\n");
  },
  "nested-folder-depth"(input) {
    const s = input.trim();
    let depth = 0;
    let total = 0n;
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (ch === "(") {
        depth += 1;
        i += 1;
      } else if (ch === ")") {
        depth -= 1;
        i += 1;
      } else if (ch >= "0" && ch <= "9") {
        let j = i;
        while (j < s.length && s[j] >= "0" && s[j] <= "9") j += 1;
        total += BigInt(s.slice(i, j)) * BigInt(depth);
        i = j;
      } else {
        i += 1;
      }
    }
    return total.toString();
  },
  "log-record-sanitizer"(input) {
    const lines = input.replace(/\r\n?/g, "\n").split("\n");
    const n = Number(lines[0].trim());
    let info = 0;
    let warn = 0;
    let err = 0;
    let rejected = 0;
    for (let i = 1; i <= n; i++) {
      const parts = (lines[i] ?? "").split(";");
      if (parts.length !== 3) {
        rejected += 1;
        continue;
      }
      const [level, codeRaw, msg] = parts;
      if (!["INFO", "WARN", "ERROR"].includes(level)) {
        rejected += 1;
        continue;
      }
      if (!/^[0-9]+$/.test(codeRaw)) {
        rejected += 1;
        continue;
      }
      const code = Number(codeRaw);
      if (code < 100 || code > 599 || msg.trim().length === 0) {
        rejected += 1;
        continue;
      }
      if (level === "INFO") info += 1;
      else if (level === "WARN") warn += 1;
      else err += 1;
    }
    return `${info} ${warn} ${err} ${rejected}`;
  },
};
