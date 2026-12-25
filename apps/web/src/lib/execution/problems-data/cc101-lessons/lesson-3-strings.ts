import type { CuratedProblemDefinition, ProblemCurriculumMapping, ReferenceSolver } from "../types";
import { CC101_LANGS, cc101Starters } from "./helpers";

/**
 * CC101 Lesson 3 — Strings (6 problems)
 * Coverage: String Handling (string variables, cin, getline, cin.ignore, concatenation +,
 * basic length/size, fixed indexing s[0] / s[len - 1]).
 * Strictly solvable without conditionals, loops, arrays, or advanced string library methods.
 */
export const CC101_LESSON_3_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "full-name-greeting",
    title: "Full Name Greeting",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Read entire lines containing spaces using `getline(cin, str)`.",
      "Concatenate string variables with `+` and measure character length.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Read a student's full name (which may contain spaces) on line 1 and their program name on line 2.",
      "",
      "Print:",
      "- Line 1: `Hello, <fullName>! Welcome to <program>.`",
      "- Line 2: `Characters: <length of fullName>`",
      "",
      "### Input",
      "- Line 1: non-empty string `fullName` (may include spaces).",
      "- Line 2: non-empty string `program` (may include spaces).",
      "",
      "### Output",
      "- Print the two formatted lines.",
      "",
      "### Example Explanation",
      "- `Juan Dela Cruz` has 14 characters (including the two spaces), so line 2 prints `Characters: 14`.",
    ].join("\n"),
    constraintsMd: [
      "- Each line has `1..80` printable ASCII characters with no leading/trailing spaces.",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Read fullName and program with getline and print greeting + length",
      defaultOutput: "Hello, Student! Welcome to BSCS.\nCharacters: 7",
    }),
    testCases: [
      {
        input: "Juan Dela Cruz\nBS Computer Science\n",
        expectedOutput: "Hello, Juan Dela Cruz! Welcome to BS Computer Science.\nCharacters: 14\n",
        isHidden: false,
      },
      {
        input: "Lia Santos\nBSCS\n",
        expectedOutput: "Hello, Lia Santos! Welcome to BSCS.\nCharacters: 10\n",
        isHidden: false,
      },
      {
        input: "Kai\nComputing\n",
        expectedOutput: "Hello, Kai! Welcome to Computing.\nCharacters: 3\n",
        isHidden: true,
      },
      {
        input: "Maria Clara Reyes\nInformation Technology\n",
        expectedOutput:
          "Hello, Maria Clara Reyes! Welcome to Information Technology.\nCharacters: 17\n",
        isHidden: true,
      },
      {
        input: "A B\nC D\n",
        expectedOutput: "Hello, A B! Welcome to C D.\nCharacters: 3\n",
        isHidden: true,
      },
      {
        input: "Red Spartan\nCC101 C++ Lab\n",
        expectedOutput: "Hello, Red Spartan! Welcome to CC101 C++ Lab.\nCharacters: 11\n",
        isHidden: true,
      },
      {
        input: "Jose Rizal\nData Science\n",
        expectedOutput: "Hello, Jose Rizal! Welcome to Data Science.\nCharacters: 10\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "course-tag-combiner",
    title: "Course Tag Combiner",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Mix `cin >>` numeric input with `getline(cin, ...)` cleanly by consuming the leftover newline (`cin.ignore()`).",
      "Format a combined header string and report its character count.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "In C++, reading an integer with `cin >>` leaves the trailing newline in the input buffer before a subsequent `getline`.",
      "",
      "Given an integer `termYear` on line 1 and a multi-word `courseTitle` on line 2, output:",
      "- Line 1: `[<termYear>] <courseTitle>`",
      "- Line 2: `<length of courseTitle>`",
      "",
      "### Input",
      "- Line 1: integer `termYear`.",
      "- Line 2: non-empty string `courseTitle` (may contain spaces).",
      "",
      "### Output",
      "- Print the tagged title and the character count of `courseTitle`.",
      "",
      "### Example Explanation",
      "- For `2026` and `Computer Programming`, print `[2026] Computer Programming` and `20`.",
    ].join("\n"),
    constraintsMd: [
      "- `2000 <= termYear <= 2100`",
      "- `courseTitle` has `1..80` printable ASCII characters.",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Read termYear, discard newline with cin.ignore(), then getline courseTitle",
      defaultOutput: "[2026] Course\n6",
    }),
    testCases: [
      {
        input: "2026\nComputer Programming\n",
        expectedOutput: "[2026] Computer Programming\n20\n",
        isHidden: false,
      },
      {
        input: "2025\nIntro to Computing\n",
        expectedOutput: "[2025] Intro to Computing\n18\n",
        isHidden: false,
      },
      {
        input: "2024\nC++\n",
        expectedOutput: "[2024] C++\n3\n",
        isHidden: true,
      },
      {
        input: "2027\nData Structures and Algorithms\n",
        expectedOutput: "[2027] Data Structures and Algorithms\n30\n",
        isHidden: true,
      },
      {
        input: "2000\nA\n",
        expectedOutput: "[2000] A\n1\n",
        isHidden: true,
      },
      {
        input: "2026\nAdvanced Programming Lab 1\n",
        expectedOutput: "[2026] Advanced Programming Lab 1\n26\n",
        isHidden: true,
      },
      {
        input: "2100\nDiscrete Math\n",
        expectedOutput: "[2100] Discrete Math\n13\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "word-endpoints-badge",
    title: "Word Endpoints Badge",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Access the first (`s[0]`) and last (`s[s.length() - 1]`) characters of a string.",
      "Combine string length and indexed characters in formatted output.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given a single word `s` of length at least `2`, inspect its endpoints:",
      "- `len`: number of characters in `s`",
      "- `first`: first character `s[0]`",
      "- `last`: last character `s[len - 1]`",
      "- `code`: the two-character pair `<first><last>`",
      "",
      "### Input",
      "- Line 1: a single word `s` without spaces.",
      "",
      "### Output",
      "- Print `len first last code` separated by single spaces.",
      "",
      "### Example Explanation",
      "- For `outcode`, length is `7`, first is `o`, last is `e`, and the pair is `oe` -> `7 o e oe`.",
    ].join("\n"),
    constraintsMd: [
      "- `2 <= |s| <= 100`",
      "- `s` contains printable non-whitespace characters.",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Print length, s[0], s[len - 1], and the 2-character code",
      defaultOutput: "2 a b ab",
    }),
    testCases: [
      { input: "outcode\n", expectedOutput: "7 o e oe\n", isHidden: false },
      { input: "C++\n", expectedOutput: "3 C + C+\n", isHidden: false },
      { input: "ab\n", expectedOutput: "2 a b ab\n", isHidden: true },
      { input: "BatStateU\n", expectedOutput: "9 B U BU\n", isHidden: true },
      { input: "zz\n", expectedOutput: "2 z z zz\n", isHidden: true },
      { input: "Programming101\n", expectedOutput: "14 P 1 P1\n", isHidden: true },
      { input: "HelloWorld\n", expectedOutput: "10 H d Hd\n", isHidden: true },
    ],
  },
  {
    slug: "initials-monogram-builder",
    title: "Initials Monogram Builder",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Extract leading characters from multiple string variables using index `0`.",
      "Assemble formatted citation and monogram strings using concatenation.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given three single-word name parts `first`, `middle`, and `last`, print:",
      "- Line 1: `<first[0]>.<middle[0]>.<last[0]>.`",
      "- Line 2: `<last>, <first> <middle[0]>.`",
      "",
      "### Input",
      "- Line 1: three space-separated words `first middle last`.",
      "",
      "### Output",
      "- Print the two formatted lines.",
      "",
      "### Example Explanation",
      "- For `Ada Byron Lovelace`, line 1 is `A.B.L.` and line 2 is `Lovelace, Ada B.`.",
    ].join("\n"),
    constraintsMd: ["- Each name part has `1..30` uppercase/lowercase letters."].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Read first, middle, last and print initials monogram + directory name",
      defaultOutput: "A.B.C.\nLast, First B.",
    }),
    testCases: [
      {
        input: "Ada Byron Lovelace\n",
        expectedOutput: "A.B.L.\nLovelace, Ada B.\n",
        isHidden: false,
      },
      {
        input: "Alan Mathison Turing\n",
        expectedOutput: "A.M.T.\nTuring, Alan M.\n",
        isHidden: false,
      },
      {
        input: "Grace Brewster Hopper\n",
        expectedOutput: "G.B.H.\nHopper, Grace B.\n",
        isHidden: true,
      },
      {
        input: "A B C\n",
        expectedOutput: "A.B.C.\nC, A B.\n",
        isHidden: true,
      },
      {
        input: "Juan Luna Reyes\n",
        expectedOutput: "J.L.R.\nReyes, Juan L.\n",
        isHidden: true,
      },
      {
        input: "Linus Benedict Torvalds\n",
        expectedOutput: "L.B.T.\nTorvalds, Linus B.\n",
        isHidden: true,
      },
      {
        input: "Margaret Heafield Hamilton\n",
        expectedOutput: "M.H.H.\nHamilton, Margaret H.\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "fixed-slot-char-swap",
    title: "Fixed-Slot Char Swap",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Modify individual characters in a C++ `string` via index assignment (`s[0] = ...`).",
      "Swap the first and last characters of a string cleanly using a `char` temporary variable.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given a single word `s` (length `>= 2`) and a single character `ch`:",
      "- First, swap the first character `s[0]` and the last character `s[s.length() - 1]`, and print the swapped string on line 1.",
      "- Next, replace the new first character `s[0]` with `ch`, and print the modified string on line 2.",
      "",
      "### Input",
      "- Line 1: word `s` and single character `ch` separated by a space.",
      "",
      "### Output",
      "- Line 1: `s` after swapping its first and last characters.",
      "- Line 2: the updated string after setting index `0` to `ch`.",
      "",
      "### Example Explanation",
      "- For `code X`: swapping `c` and `e` produces `eodc`; replacing index `0` with `X` produces `Xodc`.",
    ].join("\n"),
    constraintsMd: [
      "- `2 <= |s| <= 100`",
      "- `s` and `ch` contain printable non-whitespace ASCII characters.",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Swap s[0] and s[len - 1], print, then set s[0] = ch and print",
      defaultOutput: "ba\nXa",
    }),
    testCases: [
      { input: "code X\n", expectedOutput: "eodc\nXodc\n", isHidden: false },
      { input: "ab Z\n", expectedOutput: "ba\nZa\n", isHidden: false },
      { input: "level A\n", expectedOutput: "level\nAevel\n", isHidden: true },
      { input: "cc101 #\n", expectedOutput: "1c10c\n#c10c\n", isHidden: true },
      { input: "hello !\n", expectedOutput: "oellh\n!ellh\n", isHidden: true },
      { input: "xy x\n", expectedOutput: "yx\nxx\n", isHidden: true },
      { input: "spartan R\n", expectedOutput: "npartas\nRpartas\n", isHidden: true },
    ],
  },
  {
    slug: "email-handle-composer",
    title: "Email Handle Composer",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Build composite strings by concatenating multiple string variables and separator literals.",
      "Compute the total length of a newly concatenated string.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "An onboarding tool generates a student's campus email address from three single-word tokens: `first`, `last`, and `domain`.",
      "",
      'Form the string `email = first + "." + last + "@" + domain`, then print `email` on line 1 and its total character length on line 2.',
      "",
      "### Input",
      "- Line 1: three space-separated tokens `first last domain`.",
      "",
      "### Output",
      "- Line 1: `<first>.<last>@<domain>`",
      "- Line 2: integer length of the resulting email string.",
      "",
      "### Example Explanation",
      "- `ana`, `reyes`, `campus.edu` combine to `ana.reyes@campus.edu` (length `20`).",
    ].join("\n"),
    constraintsMd: ["- Each token has `1..30` non-whitespace ASCII characters."].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Concatenate first.last@domain and print it with its length",
      defaultOutput: "a.b@c\n5",
    }),
    testCases: [
      {
        input: "ana reyes campus.edu\n",
        expectedOutput: "ana.reyes@campus.edu\n20\n",
        isHidden: false,
      },
      {
        input: "kai cruz outcode.dev\n",
        expectedOutput: "kai.cruz@outcode.dev\n20\n",
        isHidden: false,
      },
      {
        input: "a b c\n",
        expectedOutput: "a.b@c\n5\n",
        isHidden: true,
      },
      {
        input: "juan delacruz bsu.edu.ph\n",
        expectedOutput: "juan.delacruz@bsu.edu.ph\n24\n",
        isHidden: true,
      },
      {
        input: "dev 101 local.test\n",
        expectedOutput: "dev.101@local.test\n18\n",
        isHidden: true,
      },
      {
        input: "maria santos cs.org\n",
        expectedOutput: "maria.santos@cs.org\n19\n",
        isHidden: true,
      },
      {
        input: "leo tan lab.net\n",
        expectedOutput: "leo.tan@lab.net\n15\n",
        isHidden: true,
      },
    ],
  },
];

export const CC101_LESSON_3_SOLVERS: Record<string, ReferenceSolver> = {
  "full-name-greeting"(input) {
    const lines = input.replace(/\r\n?/g, "\n").split("\n");
    const fullName = lines[0];
    const program = lines[1];
    return `Hello, ${fullName}! Welcome to ${program}.\nCharacters: ${fullName.length}`;
  },
  "course-tag-combiner"(input) {
    const lines = input.replace(/\r\n?/g, "\n").split("\n");
    const year = lines[0].trim();
    const title = lines[1];
    return `[${year}] ${title}\n${title.length}`;
  },
  "word-endpoints-badge"(input) {
    const s = input.trim();
    const first = s[0];
    const last = s[s.length - 1];
    return `${s.length} ${first} ${last} ${first}${last}`;
  },
  "initials-monogram-builder"(input) {
    const [first, middle, last] = input.trim().split(/\s+/);
    return `${first[0]}.${middle[0]}.${last[0]}.\n${last}, ${first} ${middle[0]}.`;
  },
  "fixed-slot-char-swap"(input) {
    const [s, ch] = input.trim().split(/\s+/);
    const chars = s.split("");
    const tmp = chars[0];
    chars[0] = chars[chars.length - 1];
    chars[chars.length - 1] = tmp;
    const swapped = chars.join("");
    chars[0] = ch;
    const replaced = chars.join("");
    return `${swapped}\n${replaced}`;
  },
  "email-handle-composer"(input) {
    const [first, last, domain] = input.trim().split(/\s+/);
    const email = `${first}.${last}@${domain}`;
    return `${email}\n${email.length}`;
  },
};

export const CC101_LESSON_3_MAPPINGS: readonly ProblemCurriculumMapping[] = [
  {
    slug: "full-name-greeting",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-strings", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["cc101-string-handling"],
    prerequisiteSlugs: ["student-id-badge"],
  },
  {
    slug: "course-tag-combiner",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-strings", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["cc101-string-handling"],
    prerequisiteSlugs: ["full-name-greeting"],
  },
  {
    slug: "word-endpoints-badge",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-strings", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["cc101-string-handling"],
    prerequisiteSlugs: ["full-name-greeting"],
  },
  {
    slug: "initials-monogram-builder",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-strings", orderIndex: 3, isPrimary: true },
    ],
    topicSlugs: ["cc101-string-handling"],
    prerequisiteSlugs: ["word-endpoints-badge"],
  },
  {
    slug: "fixed-slot-char-swap",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-strings", orderIndex: 4, isPrimary: true },
    ],
    topicSlugs: ["cc101-string-handling"],
    prerequisiteSlugs: ["word-endpoints-badge", "pair-swap-preview"],
  },
  {
    slug: "email-handle-composer",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-strings", orderIndex: 5, isPrimary: true },
    ],
    topicSlugs: ["cc101-string-handling"],
    prerequisiteSlugs: ["initials-monogram-builder"],
  },
];
