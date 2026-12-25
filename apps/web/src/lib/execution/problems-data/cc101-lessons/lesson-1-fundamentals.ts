import type { CuratedProblemDefinition, ProblemCurriculumMapping, ReferenceSolver } from "../types";
import { CC101_LANGS, cc101Starters } from "./helpers";

/**
 * CC101 Lesson 1 — Programming Fundamentals (8 problems)
 * Coverage: Programming Language Overview, Output Operations, Basic Escape Sequences, Input Operations.
 * Solvable using ONLY basic I/O (cin/cout), basic variables, and escape sequences (\n, \t, \", \\).
 * No conditionals, no loops, no arrays, no built-in math/string functions, no user-defined functions.
 */
export const CC101_LESSON_1_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "lab-welcome-banner",
    title: "Lab Welcome Banner",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Write a complete C++ program with `#include <iostream>` and `int main()`.",
      "Read a basic integer input and format multi-line output using `cout` and `\\n`.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Every first-semester lab session prints a standard 3-line status header before exercises begin.",
      "",
      "Given an integer `labNumber`, print the exact three lines:",
      "- Line 1: `=== OUTCODE LAB <labNumber> ===`",
      "- Line 2: `Course: CC101`",
      "- Line 3: `Status: READY`",
      "",
      "### Input",
      "- Line 1: a single integer `labNumber`.",
      "",
      "### Output",
      "- Print the 3-line banner with exact spacing and capitalization.",
      "",
      "### Example Explanation",
      "- For `labNumber = 1`, substitute `1` into the first line and print the two fixed status lines below it.",
    ].join("\n"),
    constraintsMd: ["- `1 <= labNumber <= 999`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Read labNumber and print the 3-line welcome banner",
      defaultOutput: "=== OUTCODE LAB 1 ===\nCourse: CC101\nStatus: READY",
    }),
    testCases: [
      {
        input: "1\n",
        expectedOutput: "=== OUTCODE LAB 1 ===\nCourse: CC101\nStatus: READY\n",
        isHidden: false,
      },
      {
        input: "12\n",
        expectedOutput: "=== OUTCODE LAB 12 ===\nCourse: CC101\nStatus: READY\n",
        isHidden: false,
      },
      {
        input: "2\n",
        expectedOutput: "=== OUTCODE LAB 2 ===\nCourse: CC101\nStatus: READY\n",
        isHidden: true,
      },
      {
        input: "7\n",
        expectedOutput: "=== OUTCODE LAB 7 ===\nCourse: CC101\nStatus: READY\n",
        isHidden: true,
      },
      {
        input: "42\n",
        expectedOutput: "=== OUTCODE LAB 42 ===\nCourse: CC101\nStatus: READY\n",
        isHidden: true,
      },
      {
        input: "101\n",
        expectedOutput: "=== OUTCODE LAB 101 ===\nCourse: CC101\nStatus: READY\n",
        isHidden: true,
      },
      {
        input: "999\n",
        expectedOutput: "=== OUTCODE LAB 999 ===\nCourse: CC101\nStatus: READY\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "quoted-motto-card",
    title: "Quoted Motto Card",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      'Use basic escape sequences (`\\"`, `\\\\`, and `\\n`) inside string literals.',
      "Combine literal text and input variables in `cout` statements cleanly.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A lab workstation prints a two-line profile card showing a student's quoted handle and local project folder path.",
      "",
      "Given a single-word `handle` and an integer `year`, output:",
      '- Line 1: `Student: "<handle>"`',
      "- Line 2: `Folder: C:\\cc101\\<year>\\<handle>`",
      "",
      "### Input",
      "- Line 1: a single-word `handle` (letters/digits, no spaces) and an integer `year` separated by a space.",
      "",
      "### Output",
      "- Print the two formatted lines including literal double quotes and backslashes.",
      "",
      "### Example Explanation",
      '- For `ana 2026`, escape quotes with `\\"` and backslashes with `\\\\` to emit `Student: "ana"` and `Folder: C:\\cc101\\2026\\ana`.',
    ].join("\n"),
    constraintsMd: [
      "- `handle` has `1..20` alphanumeric characters.",
      "- `2000 <= year <= 2100`",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: 'Print Student: "<handle>" and Folder: C:\\cc101\\<year>\\<handle>',
      defaultOutput: 'Student: "ana"\nFolder: C:\\cc101\\2026\\ana',
    }),
    testCases: [
      {
        input: "ana 2026\n",
        expectedOutput: 'Student: "ana"\nFolder: C:\\cc101\\2026\\ana\n',
        isHidden: false,
      },
      {
        input: "marco 2025\n",
        expectedOutput: 'Student: "marco"\nFolder: C:\\cc101\\2025\\marco\n',
        isHidden: false,
      },
      {
        input: "cs01 2024\n",
        expectedOutput: 'Student: "cs01"\nFolder: C:\\cc101\\2024\\cs01\n',
        isHidden: true,
      },
      {
        input: "lea 2030\n",
        expectedOutput: 'Student: "lea"\nFolder: C:\\cc101\\2030\\lea\n',
        isHidden: true,
      },
      {
        input: "redspartan 2026\n",
        expectedOutput: 'Student: "redspartan"\nFolder: C:\\cc101\\2026\\redspartan\n',
        isHidden: true,
      },
      {
        input: "x 2000\n",
        expectedOutput: 'Student: "x"\nFolder: C:\\cc101\\2000\\x\n',
        isHidden: true,
      },
      {
        input: "dev99 2100\n",
        expectedOutput: 'Student: "dev99"\nFolder: C:\\cc101\\2100\\dev99\n',
        isHidden: true,
      },
    ],
  },
  {
    slug: "tabular-schedule-row",
    title: "Tabular Schedule Row",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Format structured column output using the horizontal tab escape sequence `\\t`.",
      "Read multiple whitespace-separated tokens from standard input.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "The department bulletin prints a compact two-line tab-separated class schedule.",
      "",
      "Given three single-word tokens `subject`, `room`, and `day`, print a header line followed by the data line, with columns separated by a single tab (`\\t`) character:",
      "- Line 1: `SUBJECT\\tROOM\\tDAY`",
      "- Line 2: `<subject>\\t<room>\\t<day>`",
      "",
      "### Input",
      "- Line 1: three space-separated tokens `subject room day`.",
      "",
      "### Output",
      "- Print the two tab-separated lines.",
      "",
      "### Example Explanation",
      "- For `CC101 LAB2 MON`, line 1 is `SUBJECT\tROOM\tDAY` and line 2 is `CC101\tLAB2\tMON`.",
    ].join("\n"),
    constraintsMd: ["- Each token has `1..16` non-whitespace ASCII characters."].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Print tab-separated header and schedule row",
      defaultOutput: "SUBJECT\tROOM\tDAY\nCC101\tLAB2\tMON",
    }),
    testCases: [
      {
        input: "CC101 LAB2 MON\n",
        expectedOutput: "SUBJECT\tROOM\tDAY\nCC101\tLAB2\tMON\n",
        isHidden: false,
      },
      {
        input: "CC100 RM104 TUE\n",
        expectedOutput: "SUBJECT\tROOM\tDAY\nCC100\tRM104\tTUE\n",
        isHidden: false,
      },
      {
        input: "MATH1 A201 WED\n",
        expectedOutput: "SUBJECT\tROOM\tDAY\nMATH1\tA201\tWED\n",
        isHidden: true,
      },
      {
        input: "CC102 CL3 THU\n",
        expectedOutput: "SUBJECT\tROOM\tDAY\nCC102\tCL3\tTHU\n",
        isHidden: true,
      },
      {
        input: "CC103 B12 FRI\n",
        expectedOutput: "SUBJECT\tROOM\tDAY\nCC103\tB12\tFRI\n",
        isHidden: true,
      },
      {
        input: "PE1 GYM SAT\n",
        expectedOutput: "SUBJECT\tROOM\tDAY\nPE1\tGYM\tSAT\n",
        isHidden: true,
      },
      {
        input: "NSTP FIELD SUN\n",
        expectedOutput: "SUBJECT\tROOM\tDAY\nNSTP\tFIELD\tSUN\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "echo-integer-triplet",
    title: "Echo Integer Triplet",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Declare integer variables and read multiple numbers with `cin`.",
      "Output stored variable values in a custom order with clear labels.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Read three integers `a`, `b`, and `c` from standard input.",
      "",
      "Print each value on its own labeled line, followed by a fourth line displaying them in reverse order:",
      "- Line 1: `First: <a>`",
      "- Line 2: `Second: <b>`",
      "- Line 3: `Third: <c>`",
      "- Line 4: `Reverse: <c> <b> <a>`",
      "",
      "### Input",
      "- Line 1: three space-separated integers `a b c`.",
      "",
      "### Output",
      "- Print the four lines formatted exactly as specified.",
      "",
      "### Example Explanation",
      "- For `4 9 -2`, the fourth line prints `Reverse: -2 9 4`.",
    ].join("\n"),
    constraintsMd: ["- `-1,000,000 <= a, b, c <= 1,000,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Read a, b, c and print labeled lines plus reverse order",
      defaultOutput: "First: 0\nSecond: 0\nThird: 0\nReverse: 0 0 0",
    }),
    testCases: [
      {
        input: "4 9 -2\n",
        expectedOutput: "First: 4\nSecond: 9\nThird: -2\nReverse: -2 9 4\n",
        isHidden: false,
      },
      {
        input: "10 20 30\n",
        expectedOutput: "First: 10\nSecond: 20\nThird: 30\nReverse: 30 20 10\n",
        isHidden: false,
      },
      {
        input: "0 0 0\n",
        expectedOutput: "First: 0\nSecond: 0\nThird: 0\nReverse: 0 0 0\n",
        isHidden: true,
      },
      {
        input: "-5 0 5\n",
        expectedOutput: "First: -5\nSecond: 0\nThird: 5\nReverse: 5 0 -5\n",
        isHidden: true,
      },
      {
        input: "1000000 -1000000 42\n",
        expectedOutput:
          "First: 1000000\nSecond: -1000000\nThird: 42\nReverse: 42 -1000000 1000000\n",
        isHidden: true,
      },
      {
        input: "7 7 1\n",
        expectedOutput: "First: 7\nSecond: 7\nThird: 1\nReverse: 1 7 7\n",
        isHidden: true,
      },
      {
        input: "-99 -88 -77\n",
        expectedOutput: "First: -99\nSecond: -88\nThird: -77\nReverse: -77 -88 -99\n",
        isHidden: true,
      },
    ],
  },
  {
    slug: "student-id-badge",
    title: "Student ID Badge",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Read mixed primitive types (`char`, `int`, and single-word text) from standard input.",
      "Compose multi-field output lines cleanly without extra trailing spaces.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A registrar script prints a compact two-line ID tag from a student's section letter, seat number, and single-word nickname.",
      "",
      "Given a single character `section`, an integer `seat`, and a single word `nickname`, print:",
      "- Line 1: `ID: BSCS-<section>-<seat>`",
      "- Line 2: `Name: <nickname>`",
      "",
      "### Input",
      "- Line 1: `section seat nickname` separated by spaces.",
      "",
      "### Output",
      "- Print the two badge lines.",
      "",
      "### Example Explanation",
      "- For `A 14 Kai`, print `ID: BSCS-A-14` and `Name: Kai`.",
    ].join("\n"),
    constraintsMd: [
      "- `section` is a single uppercase letter `A-Z`.",
      "- `1 <= seat <= 999`",
      "- `nickname` has `1..20` letters.",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Read section, seat, nickname and print the two ID badge lines",
      defaultOutput: "ID: BSCS-A-1\nName: Student",
    }),
    testCases: [
      { input: "A 14 Kai\n", expectedOutput: "ID: BSCS-A-14\nName: Kai\n", isHidden: false },
      { input: "C 7 Mara\n", expectedOutput: "ID: BSCS-C-7\nName: Mara\n", isHidden: false },
      { input: "B 100 Nico\n", expectedOutput: "ID: BSCS-B-100\nName: Nico\n", isHidden: true },
      { input: "Z 1 Jo\n", expectedOutput: "ID: BSCS-Z-1\nName: Jo\n", isHidden: true },
      { input: "D 45 Bianca\n", expectedOutput: "ID: BSCS-D-45\nName: Bianca\n", isHidden: true },
      { input: "M 999 Paolo\n", expectedOutput: "ID: BSCS-M-999\nName: Paolo\n", isHidden: true },
      { input: "E 22 Tala\n", expectedOutput: "ID: BSCS-E-22\nName: Tala\n", isHidden: true },
    ],
  },
  {
    slug: "pair-swap-preview",
    title: "Pair Swap Preview",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Store values in variables and swap two variables using a temporary variable.",
      "Display variable state before and after reassignment.",
    ],
    conceptPracticeNote:
      "Concept practice: try swapping `x` and `y` with a temporary variable (`int temp = x; x = y; y = temp;`). Standard I/O judging checks printed output only.",
    statementMd: [
      "Read two integers `x` and `y`. Print their initial order, swap the values stored in the two variables using a temporary variable, and print their swapped order:",
      "- Line 1: `Before: <x> <y>`",
      "- Line 2: `After: <y> <x>`",
      "",
      "### Input",
      "- Line 1: two space-separated integers `x y`.",
      "",
      "### Output",
      "- Print the `Before` and `After` lines.",
      "",
      "### Example Explanation",
      "- For `12 35`, print `Before: 12 35` then `After: 35 12`.",
    ].join("\n"),
    constraintsMd: ["- `-10^9 <= x, y <= 10^9`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Read x and y, print Before, swap using a temp variable, print After",
      defaultOutput: "Before: 0 0\nAfter: 0 0",
    }),
    testCases: [
      { input: "12 35\n", expectedOutput: "Before: 12 35\nAfter: 35 12\n", isHidden: false },
      { input: "-4 9\n", expectedOutput: "Before: -4 9\nAfter: 9 -4\n", isHidden: false },
      { input: "0 0\n", expectedOutput: "Before: 0 0\nAfter: 0 0\n", isHidden: true },
      { input: "7 7\n", expectedOutput: "Before: 7 7\nAfter: 7 7\n", isHidden: true },
      {
        input: "1000000000 -1000000000\n",
        expectedOutput: "Before: 1000000000 -1000000000\nAfter: -1000000000 1000000000\n",
        isHidden: true,
      },
      { input: "1 2\n", expectedOutput: "Before: 1 2\nAfter: 2 1\n", isHidden: true },
      { input: "-50 -10\n", expectedOutput: "Before: -50 -10\nAfter: -10 -50\n", isHidden: true },
    ],
  },
  {
    slug: "framed-tag-sign",
    title: "Framed Tag Sign",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Read a single character and a fixed-width word from standard input.",
      "Construct a fixed 3-line ASCII frame using `cout` without needing loops.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given a single border character `b` and a 3-character tag `tag`, print a fixed 3-line rectangular sign of width 7:",
      "- Line 1: seven copies of `b` (`bbbbbbb`)",
      "- Line 2: `b <tag> b`",
      "- Line 3: seven copies of `b` (`bbbbbbb`)",
      "",
      "### Input",
      "- Line 1: a single character `b` and a 3-character word `tag` separated by a space.",
      "",
      "### Output",
      "- Print the 3-line framed sign.",
      "",
      "### Example Explanation",
      "- For `* CPP`, print `*******`, `* CPP *`, and `*******`.",
    ].join("\n"),
    constraintsMd: [
      "- `b` is a single printable non-whitespace character.",
      "- `tag` has exactly 3 non-whitespace characters.",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: "Read border char b and 3-char tag, then print the 3-line sign",
      defaultOutput: "*******\n* CPP *\n*******",
    }),
    testCases: [
      { input: "* CPP\n", expectedOutput: "*******\n* CPP *\n*******\n", isHidden: false },
      { input: "# LAB\n", expectedOutput: "#######\n# LAB #\n#######\n", isHidden: false },
      { input: "+ 101\n", expectedOutput: "+++++++\n+ 101 +\n+++++++\n", isHidden: true },
      { input: "= BSU\n", expectedOutput: "=======\n= BSU =\n=======\n", isHidden: true },
      { input: "@ DEV\n", expectedOutput: "@@@@@@@\n@ DEV @\n@@@@@@@\n", isHidden: true },
      { input: "- ACE\n", expectedOutput: "-------\n- ACE -\n-------\n", isHidden: true },
      { input: "! WIN\n", expectedOutput: "!!!!!!!\n! WIN !\n!!!!!!!\n", isHidden: true },
    ],
  },
  {
    slug: "canteen-menu-preview",
    title: "Canteen Menu Preview",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Read multiple pairs of string and integer inputs cleanly.",
      'Combine `\\t`, `\\"`, and `\\n` escape sequences in one structured output block.',
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Print a formatted two-item canteen menu board from input.",
      "",
      "Given two items (`item1 price1` on line 1, `item2 price2` on line 2), output three lines:",
      '- Line 1: `"MENU"\\tPHP`',
      "- Line 2: `<item1>\\t<price1>`",
      "- Line 3: `<item2>\\t<price2>`",
      "",
      "### Input",
      "- Line 1: single-word `item1` and integer `price1`.",
      "- Line 2: single-word `item2` and integer `price2`.",
      "",
      "### Output",
      "- Print the 3 tab-separated lines exactly as shown.",
      "",
      "### Example Explanation",
      "- Line 1 contains literal double quotes around `MENU`, followed by a tab `\\t` and `PHP`.",
    ].join("\n"),
    constraintsMd: [
      "- Each item name has `1..20` letters.",
      "- `1 <= price1, price2 <= 5000`",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "string"],
      hint: 'Print "MENU"\\tPHP followed by the two item rows',
      defaultOutput: '"MENU"\tPHP\nRice\t20\nWater\t15',
    }),
    testCases: [
      {
        input: "Rice 20\nWater 15\n",
        expectedOutput: '"MENU"\tPHP\nRice\t20\nWater\t15\n',
        isHidden: false,
      },
      {
        input: "Siomai 35\nJuice 25\n",
        expectedOutput: '"MENU"\tPHP\nSiomai\t35\nJuice\t25\n',
        isHidden: false,
      },
      {
        input: "Bread 10\nCoffee 40\n",
        expectedOutput: '"MENU"\tPHP\nBread\t10\nCoffee\t40\n',
        isHidden: true,
      },
      {
        input: "Tapsilog 95\nIcedTea 30\n",
        expectedOutput: '"MENU"\tPHP\nTapsilog\t95\nIcedTea\t30\n',
        isHidden: true,
      },
      {
        input: "Banana 12\nMilk 55\n",
        expectedOutput: '"MENU"\tPHP\nBanana\t12\nMilk\t55\n',
        isHidden: true,
      },
      {
        input: "Turon 18\nSago 22\n",
        expectedOutput: '"MENU"\tPHP\nTuron\t18\nSago\t22\n',
        isHidden: true,
      },
      {
        input: "Lomi 120\nSoda 45\n",
        expectedOutput: '"MENU"\tPHP\nLomi\t120\nSoda\t45\n',
        isHidden: true,
      },
    ],
  },
];

export const CC101_LESSON_1_SOLVERS: Record<string, ReferenceSolver> = {
  "lab-welcome-banner"(input) {
    const n = input.trim();
    return `=== OUTCODE LAB ${n} ===\nCourse: CC101\nStatus: READY`;
  },
  "quoted-motto-card"(input) {
    const [handle, year] = input.trim().split(/\s+/);
    return `Student: "${handle}"\nFolder: C:\\cc101\\${year}\\${handle}`;
  },
  "tabular-schedule-row"(input) {
    const [subject, room, day] = input.trim().split(/\s+/);
    return `SUBJECT\tROOM\tDAY\n${subject}\t${room}\t${day}`;
  },
  "echo-integer-triplet"(input) {
    const [a, b, c] = input.trim().split(/\s+/);
    return `First: ${a}\nSecond: ${b}\nThird: ${c}\nReverse: ${c} ${b} ${a}`;
  },
  "student-id-badge"(input) {
    const [section, seat, nickname] = input.trim().split(/\s+/);
    return `ID: BSCS-${section}-${seat}\nName: ${nickname}`;
  },
  "pair-swap-preview"(input) {
    const [x, y] = input.trim().split(/\s+/);
    return `Before: ${x} ${y}\nAfter: ${y} ${x}`;
  },
  "framed-tag-sign"(input) {
    const [b, tag] = input.trim().split(/\s+/);
    const bar = b.repeat(7);
    return `${bar}\n${b} ${tag} ${b}\n${bar}`;
  },
  "canteen-menu-preview"(input) {
    const tokens = input.trim().split(/\s+/);
    return `"MENU"\tPHP\n${tokens[0]}\t${tokens[1]}\n${tokens[2]}\t${tokens[3]}`;
  },
};

export const CC101_LESSON_1_MAPPINGS: readonly ProblemCurriculumMapping[] = [
  {
    slug: "lab-welcome-banner",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-fundamentals", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["cc101-output-ops"],
    prerequisiteSlugs: [],
  },
  {
    slug: "quoted-motto-card",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-fundamentals", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["cc101-escape-sequences", "cc101-output-ops"],
    prerequisiteSlugs: ["lab-welcome-banner"],
  },
  {
    slug: "tabular-schedule-row",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-fundamentals", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["cc101-escape-sequences", "cc101-input-ops"],
    prerequisiteSlugs: ["quoted-motto-card"],
  },
  {
    slug: "echo-integer-triplet",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-fundamentals", orderIndex: 3, isPrimary: true },
    ],
    topicSlugs: ["cc101-input-ops", "cc101-output-ops"],
    prerequisiteSlugs: ["lab-welcome-banner"],
  },
  {
    slug: "student-id-badge",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-fundamentals", orderIndex: 4, isPrimary: true },
    ],
    topicSlugs: ["cc101-input-ops", "cc101-output-ops"],
    prerequisiteSlugs: ["echo-integer-triplet"],
  },
  {
    slug: "pair-swap-preview",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-fundamentals", orderIndex: 5, isPrimary: true },
    ],
    topicSlugs: ["cc101-input-ops"],
    prerequisiteSlugs: ["echo-integer-triplet"],
  },
  {
    slug: "framed-tag-sign",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-fundamentals", orderIndex: 6, isPrimary: true },
    ],
    topicSlugs: ["cc101-output-ops", "cc101-input-ops"],
    prerequisiteSlugs: ["student-id-badge"],
  },
  {
    slug: "canteen-menu-preview",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-fundamentals", orderIndex: 7, isPrimary: true },
    ],
    topicSlugs: ["cc101-escape-sequences", "cc101-input-ops"],
    prerequisiteSlugs: ["tabular-schedule-row"],
  },
];
