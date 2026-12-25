import type { CuratedProblemDefinition, ProblemCurriculumMapping, ReferenceSolver } from "../types";
import { CC101_LANGS, cc101Starters } from "./helpers";

/**
 * CC101 Lesson 5 — Built-in Libraries (9 problems)
 * Coverage: Pre-defined Character Functions (<cctype>), Pre-defined String Functions/Methods
 * (<string>), and Pre-defined Math Functions (<cmath>).
 * Solvable strictly using Lessons 1-5 — NO conditionals (if/else), NO loops, NO arrays.
 */
export const CC101_LESSON_5_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "char-case-flipper",
    title: "Char Case Flipper",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Use `<cctype>` functions `toupper` and `tolower` on individual characters.",
      "Cast the `int` return value of `toupper`/`tolower` back to `char` before printing.",
    ],
    conceptPracticeNote:
      "Concept practice: use `static_cast<char>(toupper(ch))` and `static_cast<char>(tolower(ch))` from `<cctype>`. Standard I/O judging checks outputs only.",
    statementMd: [
      "Read three space-separated characters `c1`, `c2`, and `c3`.",
      "",
      "Using `<cctype>` case-conversion functions, print:",
      "- Line 1: all three characters converted to uppercase with no spaces between them",
      "- Line 2: all three characters converted to lowercase with no spaces between them",
      "",
      "Non-letter characters remain unchanged.",
      "",
      "### Input",
      "- Line 1: three space-separated printable ASCII characters `c1 c2 c3`.",
      "",
      "### Output",
      "- Line 1: 3-character uppercase string.",
      "- Line 2: 3-character lowercase string.",
      "",
      "### Example Explanation",
      "- For `c S 1`: uppercase is `CS1`, lowercase is `cs1`.",
    ].join("\n"),
    constraintsMd: ["- `c1, c2, c3` are printable non-whitespace ASCII characters."].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "cctype"],
      hint: "Use toupper and tolower from <cctype> on c1, c2, c3",
      defaultOutput: "ABC\nabc",
    }),
    testCases: [
      { input: "c S 1\n", expectedOutput: "CS1\ncs1\n", isHidden: false },
      { input: "a B z\n", expectedOutput: "ABZ\nabz\n", isHidden: false },
      { input: "X Y Z\n", expectedOutput: "XYZ\nxyz\n", isHidden: true },
      { input: "m n o\n", expectedOutput: "MNO\nmno\n", isHidden: true },
      { input: "9 # !\n", expectedOutput: "9#!\n9#!\n", isHidden: true },
      { input: "p 0 Q\n", expectedOutput: "P0Q\np0q\n", isHidden: true },
      { input: "b S u\n", expectedOutput: "BSU\nbsu\n", isHidden: true },
    ],
  },
  {
    slug: "char-type-flags",
    title: "Char Type Flags",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Classify a character using `<cctype>` predicates `isalpha`, `isdigit`, `isupper`, and `islower`.",
      "Normalize non-zero C++ predicate return values to `0` or `1` using `static_cast<bool>(...)`.",
    ],
    conceptPracticeNote:
      "Concept practice: in C++, `isalpha(ch)` returns a non-zero `int` (not always `1`). Cast with `static_cast<bool>(isalpha(static_cast<unsigned char>(ch)))` to print `0` or `1` cleanly without needing `if`.",
    statementMd: [
      "Given a single printable non-whitespace ASCII character `ch`, report four `0`/`1` flags using `<cctype>` classification functions:",
      "- `alpha`: `1` if `ch` is an alphabetic letter, else `0`",
      "- `digit`: `1` if `ch` is a decimal digit (`0-9`), else `0`",
      "- `upper`: `1` if `ch` is an uppercase letter (`A-Z`), else `0`",
      "- `lower`: `1` if `ch` is a lowercase letter (`a-z`), else `0`",
      "",
      "### Input",
      "- Line 1: a single non-whitespace ASCII character `ch`.",
      "",
      "### Output",
      "- Print four space-separated integers (`0` or `1`): `alpha digit upper lower`.",
      "",
      "### Example Explanation",
      "- `'G'` is alphabetic and uppercase -> `1 0 1 0`; `'7'` is a digit -> `0 1 0 0`.",
    ].join("\n"),
    constraintsMd: ["- `ch` is a printable non-whitespace ASCII character (`33..126`)."].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "cctype"],
      hint: "Print static_cast<bool> flags for isalpha, isdigit, isupper, islower",
      defaultOutput: "0 0 0 0",
    }),
    testCases: [
      { input: "G\n", expectedOutput: "1 0 1 0\n", isHidden: false },
      { input: "7\n", expectedOutput: "0 1 0 0\n", isHidden: false },
      { input: "q\n", expectedOutput: "1 0 0 1\n", isHidden: false },
      { input: "#\n", expectedOutput: "0 0 0 0\n", isHidden: true },
      { input: "A\n", expectedOutput: "1 0 1 0\n", isHidden: true },
      { input: "z\n", expectedOutput: "1 0 0 1\n", isHidden: true },
      { input: "0\n", expectedOutput: "0 1 0 0\n", isHidden: true },
      { input: "@\n", expectedOutput: "0 0 0 0\n", isHidden: true },
    ],
  },
  {
    slug: "word-title-pair",
    title: "Word Title Pair",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Combine string indexing with `<cctype>` `toupper` and `tolower` on fixed-length words.",
      "Normalize mixed-case 3-letter codes into Title Case without loops.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A lab scheduler receives two 3-letter day abbreviations `d1` and `d2` in arbitrary casing (for example `mOn` and `fRI`).",
      "",
      "Format each 3-letter word so index `0` is uppercase and indices `1` and `2` are lowercase.",
      "",
      "### Input",
      "- Line 1: two space-separated 3-letter words `d1 d2`.",
      "",
      "### Output",
      "- Print the two Title-Cased 3-letter words separated by a single space.",
      "",
      "### Example Explanation",
      "- `mOn fRI` becomes `Mon Fri`.",
    ].join("\n"),
    constraintsMd: ["- `d1` and `d2` each contain exactly 3 English letters (`A-Z`, `a-z`)."].join(
      "\n",
    ),
    starterCode: cc101Starters({
      headers: ["iostream", "string", "cctype"],
      hint: "Format both 3-letter words to Title Case using toupper/tolower",
      defaultOutput: "Mon Fri",
    }),
    testCases: [
      { input: "mOn fRI\n", expectedOutput: "Mon Fri\n", isHidden: false },
      { input: "TUE thu\n", expectedOutput: "Tue Thu\n", isHidden: false },
      { input: "sun SAT\n", expectedOutput: "Sun Sat\n", isHidden: true },
      { input: "wEd mOn\n", expectedOutput: "Wed Mon\n", isHidden: true },
      { input: "abc XYZ\n", expectedOutput: "Abc Xyz\n", isHidden: true },
      { input: "AAA bbb\n", expectedOutput: "Aaa Bbb\n", isHidden: true },
      { input: "zAz QwE\n", expectedOutput: "Zaz Qwe\n", isHidden: true },
    ],
  },
  {
    slug: "substring-slice-extractor",
    title: "Substring Slice Extractor",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Extract a portion of a string using `s.substr(pos, len)`.",
      "Use 0-based start positions and explicit slice lengths accurately.",
    ],
    conceptPracticeNote:
      "Concept practice: extract the slice with `s.substr(pos, len)`. Standard I/O judging checks outputs only.",
    statementMd: [
      "Given a single word `s` and two integers `pos` and `len`, extract and print the substring of length `len` starting at 0-based index `pos`.",
      "",
      "### Input",
      "- Line 1: single word `s` (no spaces).",
      "- Line 2: two space-separated integers `pos len`.",
      "",
      "### Output",
      "- Print the extracted substring.",
      "",
      "### Example Explanation",
      "- In `BatStateU`, starting at index `3` for `5` characters yields `State`.",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= |s| <= 100`",
      "- `0 <= pos < |s|`, `1 <= len`, and `pos + len <= |s|`",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Read s, pos, len and print s.substr(pos, len)",
      defaultOutput: "slice",
    }),
    testCases: [
      { input: "BatStateU\n3 5\n", expectedOutput: "State\n", isHidden: false },
      { input: "programming\n0 7\n", expectedOutput: "program\n", isHidden: false },
      { input: "outcode\n3 4\n", expectedOutput: "code\n", isHidden: true },
      { input: "abcdef\n5 1\n", expectedOutput: "f\n", isHidden: true },
      { input: "CC101\n0 5\n", expectedOutput: "CC101\n", isHidden: true },
      { input: "HelloWorld\n2 3\n", expectedOutput: "llo\n", isHidden: true },
      { input: "z\n0 1\n", expectedOutput: "z\n", isHidden: true },
    ],
  },
  {
    slug: "keyword-first-index",
    title: "Keyword First Index",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Search for a substring inside a string using `s.find(target)`.",
      "Convert `string::npos` cleanly to `-1` using `static_cast<int>(s.find(target))` without requiring `if`.",
    ],
    conceptPracticeNote:
      "Concept practice: in C++, `static_cast<int>(s.find(target))` prints the 0-based index when found and `-1` when `s.find(target)` returns `string::npos`. Standard I/O judging checks outputs only.",
    statementMd: [
      "Given a text token `text` and a search token `needle`, find the 0-based index of the first occurrence of `needle` inside `text`.",
      "",
      "If `needle` does not appear in `text`, print `-1`.",
      "",
      "### Input",
      "- Line 1: two space-separated single-word strings `text needle`.",
      "",
      "### Output",
      "- Print a single integer: the 0-based first index, or `-1`.",
      "",
      "### Example Explanation",
      "- `code` starts at index `3` in `outcode`, whereas `cpp` is absent (`-1`).",
    ].join("\n"),
    constraintsMd: ["- `1 <= |text|, |needle| <= 100`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Print static_cast<int>(text.find(needle))",
      defaultOutput: "-1",
    }),
    testCases: [
      { input: "outcode code\n", expectedOutput: "3\n", isHidden: false },
      { input: "outcode cpp\n", expectedOutput: "-1\n", isHidden: false },
      { input: "banana ana\n", expectedOutput: "1\n", isHidden: true },
      { input: "hello hello\n", expectedOutput: "0\n", isHidden: true },
      { input: "abc abcd\n", expectedOutput: "-1\n", isHidden: true },
      { input: "CC101_LAB1 1\n", expectedOutput: "2\n", isHidden: true },
      { input: "CaseCheck case\n", expectedOutput: "-1\n", isHidden: true },
    ],
  },
  {
    slug: "string-patch-editor",
    title: "String Patch Editor",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Modify strings in place with `s.replace(pos, len, replacement)`.",
      "Report both the updated string and its new length after replacement.",
    ],
    conceptPracticeNote:
      "Concept practice: use `s.replace(pos, len, rep)` from `<string>`. Standard I/O judging checks outputs only.",
    statementMd: [
      "Given a single word `s`, integers `pos` and `len`, and a replacement word `rep`, replace `len` characters of `s` starting at 0-based index `pos` with `rep`.",
      "",
      "Print the patched string on line 1 and its new character length on line 2.",
      "",
      "### Input",
      "- Line 1: single word `s`.",
      "- Line 2: `pos len rep` separated by spaces.",
      "",
      "### Output",
      "- Line 1: the updated string.",
      "- Line 2: integer length of the updated string.",
      "",
      "### Example Explanation",
      "- Replacing 3 chars at index `2` of `CC101` with `102` produces `CC102` (length `5`).",
    ].join("\n"),
    constraintsMd: [
      "- `1 <= |s|, |rep| <= 100`",
      "- `0 <= pos <= |s|`, `0 <= len`, and `pos + len <= |s|`",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Replace len characters at pos in s with rep, then print s and s.length()",
      defaultOutput: "CC102\n5",
    }),
    testCases: [
      { input: "CC101\n2 3 102\n", expectedOutput: "CC102\n5\n", isHidden: false },
      { input: "hello_world\n6 5 cpp\n", expectedOutput: "hello_cpp\n9\n", isHidden: false },
      { input: "code\n0 0 out\n", expectedOutput: "outcode\n7\n", isHidden: true },
      { input: "abcdef\n2 2 XYZ123\n", expectedOutput: "abXYZ123ef\n10\n", isHidden: true },
      { input: "test\n4 0 _ok\n", expectedOutput: "test_ok\n7\n", isHidden: true },
      { input: "old\n0 3 new\n", expectedOutput: "new\n3\n", isHidden: true },
      { input: "a\n0 1 bcdef\n", expectedOutput: "bcdef\n5\n", isHidden: true },
    ],
  },
  {
    slug: "crate-pack-bounds",
    title: "Crate Pack Bounds",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Use `<cmath>` functions `floor` and `ceil` together with floating-point typecasting.",
      "Distinguish full crates (`floor`) from total crates needed (`ceil`).",
    ],
    conceptPracticeNote:
      "Concept practice: compute `floor(static_cast<double>(items) / cap)` and `ceil(static_cast<double>(items) / cap)` using `<cmath>`. Standard I/O judging checks outputs only.",
    statementMd: [
      "A bookstore packs `items` textbooks into crates that hold at most `capacity` books each.",
      "",
      "Compute:",
      "- `fullCrates`: number of completely filled crates (`floor(items / capacity)`)",
      "- `neededCrates`: minimum crates required to hold all books (`ceil(items / capacity)`)",
      "",
      "### Input",
      "- Line 1: two space-separated integers `items capacity`.",
      "",
      "### Output",
      "- Print `fullCrates neededCrates` separated by a single space.",
      "",
      "### Example Explanation",
      "- `25` books at `6` per crate fill `4` full crates and require `5` crates total -> `4 5`.",
    ].join("\n"),
    constraintsMd: ["- `0 <= items <= 100,000`", "- `1 <= capacity <= 1,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "cmath"],
      hint: "Use floor and ceil from <cmath> to print fullCrates and neededCrates",
      defaultOutput: "0 0",
    }),
    testCases: [
      { input: "25 6\n", expectedOutput: "4 5\n", isHidden: false },
      { input: "24 6\n", expectedOutput: "4 4\n", isHidden: false },
      { input: "0 10\n", expectedOutput: "0 0\n", isHidden: true },
      { input: "1 10\n", expectedOutput: "0 1\n", isHidden: true },
      { input: "100 1\n", expectedOutput: "100 100\n", isHidden: true },
      { input: "99999 1000\n", expectedOutput: "99 100\n", isHidden: true },
      { input: "100000 1000\n", expectedOutput: "100 100\n", isHidden: true },
    ],
  },
  {
    slug: "grid-diagonal-distance",
    title: "Grid Diagonal Distance",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Use `<cmath>` functions `abs`, `pow`, and `sqrt` to compute distances between 2D points.",
      "Format Euclidean distance to 2 decimal places with `<iomanip>`.",
    ],
    conceptPracticeNote:
      "Concept practice: use `abs`, `pow`, and `sqrt` from `<cmath>`. Standard I/O judging checks outputs only.",
    statementMd: [
      "Given two integer map coordinates `(x1, y1)` and `(x2, y2)`, compute:",
      "- `manhattan = abs(x2 - x1) + abs(y2 - y1)`",
      "- `euclidean = sqrt(pow(x2 - x1, 2) + pow(y2 - y1, 2))` formatted to 2 decimal places.",
      "",
      "### Input",
      "- Line 1: four space-separated integers `x1 y1 x2 y2`.",
      "",
      "### Output",
      "- Print `manhattan euclidean` separated by a single space.",
      "",
      "### Example Explanation",
      "- From `(0, 0)` to `(3, 4)`: Manhattan is `7`, Euclidean is `5.00`.",
    ].join("\n"),
    constraintsMd: ["- `-1000 <= x1, y1, x2, y2 <= 1000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "cmath", "iomanip"],
      hint: "Compute Manhattan distance and 2-decimal Euclidean distance using <cmath>",
      defaultOutput: "0 0.00",
    }),
    testCases: [
      { input: "0 0 3 4\n", expectedOutput: "7 5.00\n", isHidden: false },
      { input: "1 2 4 6\n", expectedOutput: "7 5.00\n", isHidden: false },
      { input: "-2 -3 -2 -3\n", expectedOutput: "0 0.00\n", isHidden: true },
      { input: "0 0 5 12\n", expectedOutput: "17 13.00\n", isHidden: true },
      { input: "10 5 2 20\n", expectedOutput: "23 17.00\n", isHidden: true },
      { input: "0 0 1 1\n", expectedOutput: "2 1.41\n", isHidden: true },
      { input: "-3 4 4 -20\n", expectedOutput: "31 25.00\n", isHidden: true },
    ],
  },
  {
    slug: "power-and-root-meter",
    title: "Power and Root Meter",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Apply `<cmath>` `abs`, `pow`, `round`, `sqrt`, and `floor` cleanly with integer outputs.",
      "Convert `double` math results safely back to integer types.",
    ],
    conceptPracticeNote:
      "Concept practice: use `abs`, `pow`, `round`, `sqrt`, and `floor` from `<cmath>`. Standard I/O judging checks outputs only.",
    statementMd: [
      "Given three integers `base`, `exp`, and `area` (`area >= 0`), compute:",
      "- `mag = abs(base)`",
      "- `power = round(pow(base, exp))` (as an integer)",
      "- `side = floor(sqrt(area))` (largest integer whose square is `<= area`)",
      "",
      "### Input",
      "- Line 1: three space-separated integers `base exp area`.",
      "",
      "### Output",
      "- Print three space-separated integers: `mag power side`.",
      "",
      "### Example Explanation",
      "- For `-3 3 20`: `abs(-3) = 3`, `(-3)^3 = -27`, and `floor(sqrt(20)) = 4` -> `3 -27 4`.",
    ].join("\n"),
    constraintsMd: ["- `-10 <= base <= 10`", "- `0 <= exp <= 5`", "- `0 <= area <= 100,000`"].join(
      "\n",
    ),
    starterCode: cc101Starters({
      headers: ["iostream", "cmath"],
      hint: "Print abs(base), rounded pow(base, exp), and floor(sqrt(area))",
      defaultOutput: "0 1 0",
    }),
    testCases: [
      { input: "-3 3 20\n", expectedOutput: "3 -27 4\n", isHidden: false },
      { input: "2 5 49\n", expectedOutput: "2 32 7\n", isHidden: false },
      { input: "0 0 0\n", expectedOutput: "0 1 0\n", isHidden: true },
      { input: "-10 4 100000\n", expectedOutput: "10 10000 316\n", isHidden: true },
      { input: "-5 1 1\n", expectedOutput: "5 -5 1\n", isHidden: true },
      { input: "7 0 99\n", expectedOutput: "7 1 9\n", isHidden: true },
      { input: "-2 5 64\n", expectedOutput: "2 -32 8\n", isHidden: true },
    ],
  },
];

export const CC101_LESSON_5_SOLVERS: Record<string, ReferenceSolver> = {
  "char-case-flipper"(input) {
    const chars = input.trim().split(/\s+/);
    const joined = chars.join("");
    return `${joined.toUpperCase()}\n${joined.toLowerCase()}`;
  },
  "char-type-flags"(input) {
    const ch = input.trim()[0];
    const isAlpha = /^[A-Za-z]$/.test(ch) ? 1 : 0;
    const isDigit = /^[0-9]$/.test(ch) ? 1 : 0;
    const isUpper = /^[A-Z]$/.test(ch) ? 1 : 0;
    const isLower = /^[a-z]$/.test(ch) ? 1 : 0;
    return `${isAlpha} ${isDigit} ${isUpper} ${isLower}`;
  },
  "word-title-pair"(input) {
    const [a, b] = input.trim().split(/\s+/);
    const fmt = (w: string) => w[0].toUpperCase() + w.slice(1).toLowerCase();
    return `${fmt(a)} ${fmt(b)}`;
  },
  "substring-slice-extractor"(input) {
    const lines = input.trim().split(/\r?\n/);
    const s = lines[0].trim();
    const [pos, len] = lines[1].trim().split(/\s+/).map(Number);
    return s.slice(pos, pos + len);
  },
  "keyword-first-index"(input) {
    const [text, needle] = input.trim().split(/\s+/);
    return String(text.indexOf(needle));
  },
  "string-patch-editor"(input) {
    const lines = input.trim().split(/\r?\n/);
    const s = lines[0].trim();
    const [posStr, lenStr, rep] = lines[1].trim().split(/\s+/);
    const pos = Number(posStr);
    const len = Number(lenStr);
    const out = s.slice(0, pos) + rep + s.slice(pos + len);
    return `${out}\n${out.length}`;
  },
  "crate-pack-bounds"(input) {
    const [items, cap] = input.trim().split(/\s+/).map(Number);
    return `${Math.floor(items / cap)} ${Math.ceil(items / cap)}`;
  },
  "grid-diagonal-distance"(input) {
    const [x1, y1, x2, y2] = input.trim().split(/\s+/).map(Number);
    const man = Math.abs(x2 - x1) + Math.abs(y2 - y1);
    const euc = Math.hypot(x2 - x1, y2 - y1).toFixed(2);
    return `${man} ${euc}`;
  },
  "power-and-root-meter"(input) {
    const [base, exp, area] = input.trim().split(/\s+/).map(Number);
    return `${Math.abs(base)} ${Math.round(Math.pow(base, exp))} ${Math.floor(Math.sqrt(area))}`;
  },
};

export const CC101_LESSON_5_MAPPINGS: readonly ProblemCurriculumMapping[] = [
  {
    slug: "char-case-flipper",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-libraries", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["cc101-char-functions"],
    prerequisiteSlugs: ["ascii-code-bridge"],
  },
  {
    slug: "char-type-flags",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-libraries", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["cc101-char-functions", "cc101-typecasting"],
    prerequisiteSlugs: ["char-case-flipper"],
  },
  {
    slug: "word-title-pair",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-libraries", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["cc101-char-functions", "cc101-string-handling"],
    prerequisiteSlugs: ["char-case-flipper", "fixed-slot-char-swap"],
  },
  {
    slug: "substring-slice-extractor",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-libraries", orderIndex: 3, isPrimary: true },
    ],
    topicSlugs: ["cc101-string-functions"],
    prerequisiteSlugs: ["word-endpoints-badge"],
  },
  {
    slug: "keyword-first-index",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-libraries", orderIndex: 4, isPrimary: true },
    ],
    topicSlugs: ["cc101-string-functions", "cc101-typecasting"],
    prerequisiteSlugs: ["substring-slice-extractor"],
  },
  {
    slug: "string-patch-editor",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-libraries", orderIndex: 5, isPrimary: true },
    ],
    topicSlugs: ["cc101-string-functions"],
    prerequisiteSlugs: ["substring-slice-extractor"],
  },
  {
    slug: "crate-pack-bounds",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-libraries", orderIndex: 6, isPrimary: true },
    ],
    topicSlugs: ["cc101-math-functions", "cc101-typecasting"],
    prerequisiteSlugs: ["exact-quiz-average"],
  },
  {
    slug: "grid-diagonal-distance",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-libraries", orderIndex: 7, isPrimary: true },
    ],
    topicSlugs: ["cc101-math-functions"],
    prerequisiteSlugs: ["crate-pack-bounds"],
  },
  {
    slug: "power-and-root-meter",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-libraries", orderIndex: 8, isPrimary: true },
    ],
    topicSlugs: ["cc101-math-functions"],
    prerequisiteSlugs: ["crate-pack-bounds"],
  },
];
