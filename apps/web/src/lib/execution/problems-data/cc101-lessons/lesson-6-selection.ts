import type { CuratedProblemDefinition, ProblemCurriculumMapping, ReferenceSolver } from "../types";
import { CC101_LANGS, cc101Starters } from "./helpers";

/**
 * CC101 Lesson 6 — Selection Structures (12 problems: 4 audited existing + 8 new)
 * Coverage: Selection Structure, Relational Operators, Boolean Operators,
 * if, if...else, if...else if...else, switch, Nested Decision.
 * Note: temperature-band-converter was reclassified here from the old Module 1 because
 * comfort-band classification requires if...else if...else selection structures.
 */
export const CC101_LESSON_6_PROBLEMS: readonly CuratedProblemDefinition[] = [
  {
    slug: "passing-cutoff-checker",
    title: "Passing Cutoff Checker",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Compare values using relational operators (`>=`, `<`) inside an `if...else` branch.",
      "Compute and display the surplus or deficit cleanly per branch.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given a student's integer `score` and the required integer `cutoff`:",
      "- If `score >= cutoff`, print `PASS <surplus>` where `surplus = score - cutoff`.",
      "- Otherwise, print `FAIL <needed>` where `needed = cutoff - score`.",
      "",
      "### Input",
      "- Line 1: two space-separated integers `score cutoff`.",
      "",
      "### Output",
      "- Print `PASS <surplus>` or `FAIL <needed>`.",
      "",
      "### Example Explanation",
      "- Score `82` against cutoff `75` passes with `7` extra points -> `PASS 7`.",
    ].join("\n"),
    constraintsMd: ["- `0 <= score, cutoff <= 1000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Use if...else to print PASS surplus or FAIL needed",
      defaultOutput: "FAIL 0",
    }),
    testCases: [
      { input: "82 75\n", expectedOutput: "PASS 7\n", isHidden: false },
      { input: "68 75\n", expectedOutput: "FAIL 7\n", isHidden: false },
      { input: "75 75\n", expectedOutput: "PASS 0\n", isHidden: true },
      { input: "0 1\n", expectedOutput: "FAIL 1\n", isHidden: true },
      { input: "0 0\n", expectedOutput: "PASS 0\n", isHidden: true },
      { input: "1000 500\n", expectedOutput: "PASS 500\n", isHidden: true },
      { input: "12 1000\n", expectedOutput: "FAIL 988\n", isHidden: true },
    ],
  },
  {
    slug: "parity-and-sign-tag",
    title: "Parity and Sign Tag",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Combine `if...else` sign checks with modulo parity checks (`n % 2 == 0`).",
      "Handle zero and negative odd numbers accurately.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Classify a given integer `n` by both its sign and its parity:",
      "- If `n == 0`, print `ZERO`.",
      "- Otherwise, print `POSITIVE` if `n > 0` or `NEGATIVE` if `n < 0`, followed by a space and `EVEN` if `n` is divisible by `2` or `ODD` otherwise.",
      "",
      "### Input",
      "- Line 1: a single integer `n`.",
      "",
      "### Output",
      "- Print `ZERO`, `POSITIVE EVEN`, `POSITIVE ODD`, `NEGATIVE EVEN`, or `NEGATIVE ODD`.",
      "",
      "### Example Explanation",
      "- `-7` is negative and odd -> `NEGATIVE ODD`.",
    ].join("\n"),
    constraintsMd: ["- `-10^9 <= n <= 10^9`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Classify n as ZERO, POSITIVE/NEGATIVE + EVEN/ODD",
      defaultOutput: "ZERO",
    }),
    testCases: [
      { input: "-7\n", expectedOutput: "NEGATIVE ODD\n", isHidden: false },
      { input: "14\n", expectedOutput: "POSITIVE EVEN\n", isHidden: false },
      { input: "0\n", expectedOutput: "ZERO\n", isHidden: false },
      { input: "1\n", expectedOutput: "POSITIVE ODD\n", isHidden: true },
      { input: "-2\n", expectedOutput: "NEGATIVE EVEN\n", isHidden: true },
      { input: "1000000000\n", expectedOutput: "POSITIVE EVEN\n", isHidden: true },
      { input: "-999999999\n", expectedOutput: "NEGATIVE ODD\n", isHidden: true },
      { input: "-1000000000\n", expectedOutput: "NEGATIVE EVEN\n", isHidden: true },
    ],
  },
  {
    slug: "temperature-band-converter",
    title: "Temperature Band Converter",
    difficulty: "easy",
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Combine integer arithmetic with an `if...else if...else` threshold ladder.",
      "Classify numeric readings cleanly across boundary values without off-by-one errors.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A campus weather station reports an integer temperature `C` in degrees Celsius. To avoid floating-point drift, compute `F10 = C * 18 + 320` (Fahrenheit multiplied by 10) and classify `C` into a comfort band:",
      "- `COLD` if `C < 18`",
      "- `MILD` if `18 <= C <= 26`",
      "- `WARM` if `27 <= C <= 33`",
      "- `HOT` if `C >= 34`",
      "",
      "### Input",
      "- Line 1: a single integer `C`.",
      "",
      "### Output",
      "- Print `F10 BAND` separated by a single space.",
      "",
      "### Example Explanation",
      "- For `C = 25`: `25 * 18 + 320 = 770` (77.0°F) and `25` falls in `18..26`, so print `770 MILD`.",
    ].join("\n"),
    constraintsMd: ["- `-50 <= C <= 60`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Compute F10 and classify C using if...else if...else",
      defaultOutput: "320 COLD",
    }),
    testCases: [
      { input: "25\n", expectedOutput: "770 MILD\n", isHidden: false },
      { input: "0\n", expectedOutput: "320 COLD\n", isHidden: false },
      { input: "35\n", expectedOutput: "950 HOT\n", isHidden: false },
      { input: "17\n", expectedOutput: "626 COLD\n", isHidden: true },
      { input: "18\n", expectedOutput: "644 MILD\n", isHidden: true },
      { input: "26\n", expectedOutput: "788 MILD\n", isHidden: true },
      { input: "27\n", expectedOutput: "806 WARM\n", isHidden: true },
      { input: "33\n", expectedOutput: "914 WARM\n", isHidden: true },
      { input: "-40\n", expectedOutput: "-400 COLD\n", isHidden: true },
    ],
  },
  {
    slug: "grade-equivalent-mapper",
    title: "Grade Equivalent Mapper",
    difficulty: "easy",
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Implement multi-branch `if...else if...else` score ranges without boundary off-by-one errors.",
      "Validate out-of-range inputs before applying grade bands.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Map an integer exam score `score` to a Philippine-style numerical grade equivalent and status:",
      "- `98..100` -> `1.00 PASS`",
      "- `94..97` -> `1.25 PASS`",
      "- `90..93` -> `1.50 PASS`",
      "- `86..89` -> `1.75 PASS`",
      "- `82..85` -> `2.00 PASS`",
      "- `78..81` -> `2.25 PASS`",
      "- `75..77` -> `2.50 PASS`",
      "- `70..74` -> `3.00 PASS`",
      "- `0..69` -> `5.00 FAIL`",
      "- Any score `< 0` or `> 100` -> `INVALID`",
      "",
      "### Input",
      "- Line 1: a single integer `score`.",
      "",
      "### Output",
      "- Print the grade mapping line exactly as listed above.",
      "",
      "### Example Explanation",
      "- Score `91` falls inside `90..93`, producing `1.50 PASS`.",
    ].join("\n"),
    constraintsMd: ["- `-100 <= score <= 200`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Map score to grade equivalent and PASS/FAIL using if...else if...else",
      defaultOutput: "INVALID",
    }),
    testCases: [
      { input: "91\n", expectedOutput: "1.50 PASS\n", isHidden: false },
      { input: "68\n", expectedOutput: "5.00 FAIL\n", isHidden: false },
      { input: "105\n", expectedOutput: "INVALID\n", isHidden: false },
      { input: "100\n", expectedOutput: "1.00 PASS\n", isHidden: true },
      { input: "98\n", expectedOutput: "1.00 PASS\n", isHidden: true },
      { input: "94\n", expectedOutput: "1.25 PASS\n", isHidden: true },
      { input: "86\n", expectedOutput: "1.75 PASS\n", isHidden: true },
      { input: "82\n", expectedOutput: "2.00 PASS\n", isHidden: true },
      { input: "78\n", expectedOutput: "2.25 PASS\n", isHidden: true },
      { input: "75\n", expectedOutput: "2.50 PASS\n", isHidden: true },
      { input: "70\n", expectedOutput: "3.00 PASS\n", isHidden: true },
      { input: "69\n", expectedOutput: "5.00 FAIL\n", isHidden: true },
      { input: "-1\n", expectedOutput: "INVALID\n", isHidden: true },
    ],
  },
  {
    slug: "leap-year-validator",
    title: "Leap Year Validator",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Combine boolean operators `&&`, `||`, and `!=` into a clean compound condition.",
      "Handle Gregorian century year exceptions (`1900` vs `2000`).",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A Gregorian year `y` is a leap year if it is divisible by `4` and NOT divisible by `100`, OR if it is divisible by `400`.",
      "",
      "Given an integer year `y`, print `LEAP` if `y` is a leap year, or `COMMON` otherwise.",
      "",
      "### Input",
      "- Line 1: a single integer `y`.",
      "",
      "### Output",
      "- Print `LEAP` or `COMMON`.",
      "",
      "### Example Explanation",
      "- `2000` is divisible by `400` (`LEAP`), while `1900` is divisible by `100` but not `400` (`COMMON`).",
    ].join("\n"),
    constraintsMd: ["- `1 <= y <= 9999`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Use boolean operators && and || to print LEAP or COMMON",
      defaultOutput: "COMMON",
    }),
    testCases: [
      { input: "2024\n", expectedOutput: "LEAP\n", isHidden: false },
      { input: "1900\n", expectedOutput: "COMMON\n", isHidden: false },
      { input: "2000\n", expectedOutput: "LEAP\n", isHidden: false },
      { input: "2026\n", expectedOutput: "COMMON\n", isHidden: true },
      { input: "2100\n", expectedOutput: "COMMON\n", isHidden: true },
      { input: "2400\n", expectedOutput: "LEAP\n", isHidden: true },
      { input: "4\n", expectedOutput: "LEAP\n", isHidden: true },
      { input: "1\n", expectedOutput: "COMMON\n", isHidden: true },
    ],
  },
  {
    slug: "lab-access-gate",
    title: "Lab Access Gate",
    difficulty: "easy",
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Combine logical AND, OR, and NOT expressions cleanly in prioritized conditionals.",
      "Order rule checks to report the exact reason access is granted or denied.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A computer laboratory door controller evaluates four integers: `hasId` (`0` or `1`), `cleared` (`0` or `1`), `isStaff` (`0` or `1`), and `hour` (`0` to `23`).",
      "",
      "Evaluate access in this exact priority order:",
      "- If `hasId == 0`, print `DENIED NO_ID`.",
      "- Else if `isStaff == 1`, print `GRANTED STAFF`.",
      "- Else if `cleared == 0`, print `DENIED UNCLEARED`.",
      "- Else if `hour < 7` or `hour > 20`, print `DENIED CLOSED`.",
      "- Otherwise, print `GRANTED STUDENT`.",
      "",
      "### Input",
      "- Line 1: four space-separated integers `hasId cleared isStaff hour`.",
      "",
      "### Output",
      "- Print the single decision line.",
      "",
      "### Example Explanation",
      "- `1 1 0 14` has an ID, is a cleared student, and `14` is between `7` and `20`, so print `GRANTED STUDENT`.",
    ].join("\n"),
    constraintsMd: ["- `hasId, cleared, isStaff` are `0` or `1`", "- `0 <= hour <= 23`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Evaluate lab door access rules in priority order",
      defaultOutput: "DENIED NO_ID",
    }),
    testCases: [
      { input: "1 1 0 14\n", expectedOutput: "GRANTED STUDENT\n", isHidden: false },
      { input: "1 0 1 22\n", expectedOutput: "GRANTED STAFF\n", isHidden: false },
      { input: "0 1 1 10\n", expectedOutput: "DENIED NO_ID\n", isHidden: false },
      { input: "1 0 0 10\n", expectedOutput: "DENIED UNCLEARED\n", isHidden: true },
      { input: "1 1 0 6\n", expectedOutput: "DENIED CLOSED\n", isHidden: true },
      { input: "1 1 0 7\n", expectedOutput: "GRANTED STUDENT\n", isHidden: true },
      { input: "1 1 0 20\n", expectedOutput: "GRANTED STUDENT\n", isHidden: true },
      { input: "1 1 0 21\n", expectedOutput: "DENIED CLOSED\n", isHidden: true },
    ],
  },
  {
    slug: "triangle-frame-check",
    title: "Triangle Frame Check",
    difficulty: "easy",
    version: 2,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Apply the triangle inequality using 64-bit arithmetic (`long long`) and boolean operators.",
      "Classify valid triangles into equilateral, isosceles, and scalene cases.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given three integer rod lengths `a`, `b`, and `c`, determine whether they can form a non-degenerate triangle (all sides positive and the sum of any two sides strictly greater than the third).",
      "",
      "Print:",
      "- `INVALID` if they cannot form a triangle",
      "- `EQUILATERAL` if all three sides are equal",
      "- `ISOSCELES` if exactly two sides are equal",
      "- `SCALENE` if all three sides are distinct",
      "",
      "### Input",
      "- Line 1: three space-separated integers `a b c`.",
      "",
      "### Output",
      "- Print one classification word.",
      "",
      "### Example Explanation",
      "- `5 5 8` satisfies `5 + 5 > 8` and has two equal sides -> `ISOSCELES`.",
    ].join("\n"),
    constraintsMd: ["- `-10^9 <= a, b, c <= 10^9`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Validate triangle inequality with long long and classify",
      defaultOutput: "INVALID",
    }),
    testCases: [
      { input: "5 5 8\n", expectedOutput: "ISOSCELES\n", isHidden: false },
      { input: "3 4 5\n", expectedOutput: "SCALENE\n", isHidden: false },
      { input: "1 2 3\n", expectedOutput: "INVALID\n", isHidden: false },
      { input: "7 7 7\n", expectedOutput: "EQUILATERAL\n", isHidden: true },
      { input: "0 4 4\n", expectedOutput: "INVALID\n", isHidden: true },
      { input: "-3 4 5\n", expectedOutput: "INVALID\n", isHidden: true },
      {
        input: "1000000000 1000000000 1000000000\n",
        expectedOutput: "EQUILATERAL\n",
        isHidden: true,
      },
      { input: "1000000000 1000000000 1\n", expectedOutput: "ISOSCELES\n", isHidden: true },
    ],
  },
  {
    slug: "campus-building-switch",
    title: "Campus Building Switch",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Dispatch discrete character options cleanly using a `switch` statement with `break` and `default`.",
      "Normalize letter case with `toupper` before switching.",
    ],
    conceptPracticeNote:
      "Concept practice: solve with a `switch` statement and `default` case. Standard I/O judging checks outputs only.",
    statementMd: [
      "A campus kiosk maps a single building code letter (case-insensitive) to its wing name:",
      "- `A` -> `ADMIN`",
      "- `C` -> `COMPUTING`",
      "- `E` -> `ENGINEERING`",
      "- `L` -> `LIBRARY`",
      "- `S` -> `SCIENCE`",
      "- Any other character -> `UNKNOWN`",
      "",
      "### Input",
      "- Line 1: a single non-whitespace character `code`.",
      "",
      "### Output",
      "- Print the corresponding building name or `UNKNOWN`.",
      "",
      "### Example Explanation",
      "- Both `'c'` and `'C'` map to `COMPUTING`.",
    ].join("\n"),
    constraintsMd: ["- `code` is a single printable non-whitespace ASCII character."].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream", "cctype"],
      hint: "Use toupper and a switch statement to map the building code",
      defaultOutput: "UNKNOWN",
    }),
    testCases: [
      { input: "c\n", expectedOutput: "COMPUTING\n", isHidden: false },
      { input: "L\n", expectedOutput: "LIBRARY\n", isHidden: false },
      { input: "X\n", expectedOutput: "UNKNOWN\n", isHidden: false },
      { input: "A\n", expectedOutput: "ADMIN\n", isHidden: true },
      { input: "e\n", expectedOutput: "ENGINEERING\n", isHidden: true },
      { input: "s\n", expectedOutput: "SCIENCE\n", isHidden: true },
      { input: "C\n", expectedOutput: "COMPUTING\n", isHidden: true },
      { input: "5\n", expectedOutput: "UNKNOWN\n", isHidden: true },
    ],
  },
  {
    slug: "mini-op-calculator",
    title: "Mini Operator Calculator",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Use a `switch` statement to select an arithmetic operation from an operator character.",
      "Guard against division and modulo by zero before computing.",
    ],
    conceptPracticeNote:
      "Concept practice: dispatch `+`, `-`, `*`, `/`, and `%` with a `switch` statement. Standard I/O judging checks outputs only.",
    statementMd: [
      "Given an integer `a`, an operator character `op`, and an integer `b`, evaluate `a op b` using integer arithmetic (truncating toward zero for `/` and `%` when both operands are non-negative, with `a >= 0, b >= 0` guaranteed for `/` and `%`):",
      "- `+` -> `a + b`",
      "- `-` -> `a - b`",
      "- `*` -> `a * b`",
      "- `/` -> `a / b`, or `DIV_ZERO` if `b == 0`",
      "- `%` -> `a % b`, or `DIV_ZERO` if `b == 0`",
      "- Any other operator character -> `INVALID_OP`",
      "",
      "### Input",
      "- Line 1: `a op b` separated by spaces.",
      "",
      "### Output",
      "- Print the integer result, `DIV_ZERO`, or `INVALID_OP`.",
      "",
      "### Example Explanation",
      "- `18 / 4` evaluates to `4`; `18 % 0` prints `DIV_ZERO`.",
    ].join("\n"),
    constraintsMd: [
      "- `-1,000,000 <= a, b <= 1,000,000`",
      "- For `/` and `%`, `a >= 0` and `b >= 0`.",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Switch on op (+, -, *, /, %) and guard against b == 0",
      defaultOutput: "INVALID_OP",
    }),
    testCases: [
      { input: "18 / 4\n", expectedOutput: "4\n", isHidden: false },
      { input: "18 % 0\n", expectedOutput: "DIV_ZERO\n", isHidden: false },
      { input: "7 ^ 2\n", expectedOutput: "INVALID_OP\n", isHidden: false },
      { input: "-15 + 27\n", expectedOutput: "12\n", isHidden: true },
      { input: "10 - 25\n", expectedOutput: "-15\n", isHidden: true },
      { input: "1000000 * 1000000\n", expectedOutput: "1000000000000\n", isHidden: true },
      { input: "29 % 6\n", expectedOutput: "5\n", isHidden: true },
      { input: "9 / 0\n", expectedOutput: "DIV_ZERO\n", isHidden: true },
    ],
  },
  {
    slug: "coordinate-quadrant-finder",
    title: "Coordinate Quadrant Finder",
    difficulty: "easy",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Evaluate two-variable relational conditions cleanly across axes and quadrants.",
      "Check special cases (`ORIGIN`, `X_AXIS`, `Y_AXIS`) before quadrant rules.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Given an integer point `(x, y)` on the Cartesian plane, print its location:",
      "- `ORIGIN` if `x == 0` and `y == 0`",
      "- `X_AXIS` if `y == 0` and `x != 0`",
      "- `Y_AXIS` if `x == 0` and `y != 0`",
      "- `Q1` if `x > 0` and `y > 0`",
      "- `Q2` if `x < 0` and `y > 0`",
      "- `Q3` if `x < 0` and `y < 0`",
      "- `Q4` if `x > 0` and `y < 0`",
      "",
      "### Input",
      "- Line 1: two space-separated integers `x y`.",
      "",
      "### Output",
      "- Print one location label.",
      "",
      "### Example Explanation",
      "- `(-4, 5)` has `x < 0` and `y > 0` -> `Q2`.",
    ].join("\n"),
    constraintsMd: ["- `-10,000 <= x, y <= 10,000`"].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Classify (x, y) into ORIGIN, X_AXIS, Y_AXIS, Q1, Q2, Q3, or Q4",
      defaultOutput: "ORIGIN",
    }),
    testCases: [
      { input: "-4 5\n", expectedOutput: "Q2\n", isHidden: false },
      { input: "0 0\n", expectedOutput: "ORIGIN\n", isHidden: false },
      { input: "8 0\n", expectedOutput: "X_AXIS\n", isHidden: false },
      { input: "0 -9\n", expectedOutput: "Y_AXIS\n", isHidden: true },
      { input: "3 7\n", expectedOutput: "Q1\n", isHidden: true },
      { input: "-1 -1\n", expectedOutput: "Q3\n", isHidden: true },
      { input: "6 -2\n", expectedOutput: "Q4\n", isHidden: true },
      { input: "-10000 0\n", expectedOutput: "X_AXIS\n", isHidden: true },
    ],
  },
  {
    slug: "shipping-tier-calculator",
    title: "Shipping Tier Calculator",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Structure multi-level nested `if...else` decisions cleanly without duplicated branches.",
      "Apply zone, weight bracket, and express surcharge rules in exact order.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "A campus parcel counter prices shipments based on `zone` (`1` local, `2` regional, `3` national), integer weight `kg`, and `express` (`0` standard, `1` express).",
      "",
      "Rules:",
      "- If `kg <= 0` or `kg > 30` or `zone < 1` or `zone > 3`, print `INVALID`.",
      "- Base fee by zone and weight:",
      "  - Zone `1`: `60` (`1..5 kg`), `100` (`6..15 kg`), `160` (`16..30 kg`).",
      "  - Zone `2`: `90` (`1..5 kg`), `150` (`6..15 kg`), `230` (`16..30 kg`).",
      "  - Zone `3`: `130` (`1..5 kg`), `210` (`6..15 kg`), `320` (`16..30 kg`).",
      "- If `express == 1`, add a surcharge: `+50` if `kg <= 10`, or `+90` if `kg > 10`.",
      "",
      "### Input",
      "- Line 1: three space-separated integers `zone kg express`.",
      "",
      "### Output",
      "- Print the integer fee in pesos, or `INVALID`.",
      "",
      "### Example Explanation",
      "- Zone `2`, `12 kg`, express `1`: base is `150` plus `+90` surcharge (`12 > 10`) -> `240`.",
    ].join("\n"),
    constraintsMd: [
      "- `-5 <= zone <= 10`",
      "- `-10 <= kg <= 100`",
      "- `express` is `0` or `1`.",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Compute nested zone/weight/express shipping fee or INVALID",
      defaultOutput: "INVALID",
    }),
    testCases: [
      { input: "2 12 1\n", expectedOutput: "240\n", isHidden: false },
      { input: "1 5 0\n", expectedOutput: "60\n", isHidden: false },
      { input: "3 31 0\n", expectedOutput: "INVALID\n", isHidden: false },
      { input: "1 10 1\n", expectedOutput: "150\n", isHidden: true },
      { input: "1 16 1\n", expectedOutput: "250\n", isHidden: true },
      { input: "2 5 1\n", expectedOutput: "140\n", isHidden: true },
      { input: "3 15 0\n", expectedOutput: "210\n", isHidden: true },
      { input: "3 30 1\n", expectedOutput: "410\n", isHidden: true },
      { input: "0 5 0\n", expectedOutput: "INVALID\n", isHidden: true },
    ],
  },
  {
    slug: "scholarship-tier-evaluator",
    title: "Scholarship Tier Evaluator",
    difficulty: "medium",
    version: 1,
    baseTimeLimitMs: 1_500,
    baseMemoryLimitKb: 262_144,
    supportedLanguages: CC101_LANGS,
    learningObjectives: [
      "Implement nested academic and financial eligibility decisions cleanly.",
      "Compare integer-scaled GWA values (`gwaX100`) without floating-point inaccuracy.",
    ],
    conceptPracticeNote: null,
    statementMd: [
      "Evaluate a student's scholarship award from four integers: `gwaX100` (for example `145` represents `1.45`, lower is better), `units` enrolled, `hasFailing` (`0` or `1`), and `needTier` (`1` high financial need, `2` moderate, `3` standard).",
      "",
      "Decision rules (in exact priority order):",
      "- If `hasFailing == 1` or `units < 15`, print `INELIGIBLE`.",
      "- Else if `gwaX100 <= 125` and `units >= 18`, print `PRESIDENTS_LIST`.",
      "- Else if `gwaX100 <= 150`:",
      "  - If `needTier == 1`, print `FULL_GRANT`.",
      "  - Else print `DEANS_LIST`.",
      "- Else if `gwaX100 <= 200` and `needTier == 1`, print `NEED_AID`.",
      "- Otherwise, print `STANDARD`.",
      "",
      "### Input",
      "- Line 1: four space-separated integers `gwaX100 units hasFailing needTier`.",
      "",
      "### Output",
      "- Print the single award label.",
      "",
      "### Example Explanation",
      "- `140 18 0 1` has no failing grade, `>= 15` units, GWA `1.40 <= 1.50`, and high need -> `FULL_GRANT`.",
    ].join("\n"),
    constraintsMd: [
      "- `100 <= gwaX100 <= 500`",
      "- `0 <= units <= 30`",
      "- `hasFailing` is `0` or `1`, `needTier` is `1`, `2`, or `3`.",
    ].join("\n"),
    starterCode: cc101Starters({
      headers: ["iostream"],
      hint: "Evaluate nested scholarship eligibility rules",
      defaultOutput: "INELIGIBLE",
    }),
    testCases: [
      { input: "140 18 0 1\n", expectedOutput: "FULL_GRANT\n", isHidden: false },
      { input: "120 18 0 3\n", expectedOutput: "PRESIDENTS_LIST\n", isHidden: false },
      { input: "130 12 0 1\n", expectedOutput: "INELIGIBLE\n", isHidden: false },
      { input: "125 17 0 2\n", expectedOutput: "DEANS_LIST\n", isHidden: true },
      { input: "125 18 1 1\n", expectedOutput: "INELIGIBLE\n", isHidden: true },
      { input: "150 15 0 2\n", expectedOutput: "DEANS_LIST\n", isHidden: true },
      { input: "185 15 0 1\n", expectedOutput: "NEED_AID\n", isHidden: true },
      { input: "200 21 0 2\n", expectedOutput: "STANDARD\n", isHidden: true },
      { input: "201 18 0 1\n", expectedOutput: "STANDARD\n", isHidden: true },
    ],
  },
];

export const CC101_LESSON_6_SOLVERS: Record<string, ReferenceSolver> = {
  "passing-cutoff-checker"(input) {
    const [score, cutoff] = input.trim().split(/\s+/).map(Number);
    return score >= cutoff ? `PASS ${score - cutoff}` : `FAIL ${cutoff - score}`;
  },
  "parity-and-sign-tag"(input) {
    const n = Number(input.trim());
    if (n === 0) return "ZERO";
    const sign = n > 0 ? "POSITIVE" : "NEGATIVE";
    const parity = n % 2 === 0 ? "EVEN" : "ODD";
    return `${sign} ${parity}`;
  },
  "temperature-band-converter"(input) {
    const c = Number(input.trim());
    const f10 = c * 18 + 320;
    const band = c < 18 ? "COLD" : c <= 26 ? "MILD" : c <= 33 ? "WARM" : "HOT";
    return `${f10} ${band}`;
  },
  "grade-equivalent-mapper"(input) {
    const s = Number(input.trim());
    if (s < 0 || s > 100) return "INVALID";
    if (s >= 98) return "1.00 PASS";
    if (s >= 94) return "1.25 PASS";
    if (s >= 90) return "1.50 PASS";
    if (s >= 86) return "1.75 PASS";
    if (s >= 82) return "2.00 PASS";
    if (s >= 78) return "2.25 PASS";
    if (s >= 75) return "2.50 PASS";
    if (s >= 70) return "3.00 PASS";
    return "5.00 FAIL";
  },
  "leap-year-validator"(input) {
    const y = Number(input.trim());
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? "LEAP" : "COMMON";
  },
  "lab-access-gate"(input) {
    const [hasId, cleared, isStaff, hour] = input.trim().split(/\s+/).map(Number);
    if (hasId === 0) return "DENIED NO_ID";
    if (isStaff === 1) return "GRANTED STAFF";
    if (cleared === 0) return "DENIED UNCLEARED";
    if (hour < 7 || hour > 20) return "DENIED CLOSED";
    return "GRANTED STUDENT";
  },
  "triangle-frame-check"(input) {
    const [a, b, c] = input.trim().split(/\s+/).map(BigInt);
    if (a <= 0n || b <= 0n || c <= 0n || a + b <= c || a + c <= b || b + c <= a) {
      return "INVALID";
    }
    if (a === b && b === c) return "EQUILATERAL";
    if (a === b || b === c || a === c) return "ISOSCELES";
    return "SCALENE";
  },
  "campus-building-switch"(input) {
    const ch = input.trim()[0].toUpperCase();
    switch (ch) {
      case "A":
        return "ADMIN";
      case "C":
        return "COMPUTING";
      case "E":
        return "ENGINEERING";
      case "L":
        return "LIBRARY";
      case "S":
        return "SCIENCE";
      default:
        return "UNKNOWN";
    }
  },
  "mini-op-calculator"(input) {
    const [aStr, op, bStr] = input.trim().split(/\s+/);
    const a = BigInt(aStr);
    const b = BigInt(bStr);
    switch (op) {
      case "+":
        return String(a + b);
      case "-":
        return String(a - b);
      case "*":
        return String(a * b);
      case "/":
        return b === 0n ? "DIV_ZERO" : String(a / b);
      case "%":
        return b === 0n ? "DIV_ZERO" : String(a % b);
      default:
        return "INVALID_OP";
    }
  },
  "coordinate-quadrant-finder"(input) {
    const [x, y] = input.trim().split(/\s+/).map(Number);
    if (x === 0 && y === 0) return "ORIGIN";
    if (y === 0) return "X_AXIS";
    if (x === 0) return "Y_AXIS";
    if (x > 0 && y > 0) return "Q1";
    if (x < 0 && y > 0) return "Q2";
    if (x < 0 && y < 0) return "Q3";
    return "Q4";
  },
  "shipping-tier-calculator"(input) {
    const [zone, kg, express] = input.trim().split(/\s+/).map(Number);
    if (zone < 1 || zone > 3 || kg <= 0 || kg > 30) return "INVALID";
    let base: number;
    if (zone === 1) base = kg <= 5 ? 60 : kg <= 15 ? 100 : 160;
    else if (zone === 2) base = kg <= 5 ? 90 : kg <= 15 ? 150 : 230;
    else base = kg <= 5 ? 130 : kg <= 15 ? 210 : 320;
    if (express === 1) base += kg <= 10 ? 50 : 90;
    return String(base);
  },
  "scholarship-tier-evaluator"(input) {
    const [gwa, units, hasFailing, need] = input.trim().split(/\s+/).map(Number);
    if (hasFailing === 1 || units < 15) return "INELIGIBLE";
    if (gwa <= 125 && units >= 18) return "PRESIDENTS_LIST";
    if (gwa <= 150) return need === 1 ? "FULL_GRANT" : "DEANS_LIST";
    if (gwa <= 200 && need === 1) return "NEED_AID";
    return "STANDARD";
  },
};

export const CC101_LESSON_6_MAPPINGS: readonly ProblemCurriculumMapping[] = [
  {
    slug: "passing-cutoff-checker",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["cc101-relational-boolean", "cc101-if-else"],
    prerequisiteSlugs: ["campus-change-counter"],
  },
  {
    slug: "parity-and-sign-tag",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["cc101-if-else", "cc101-relational-boolean"],
    prerequisiteSlugs: ["passing-cutoff-checker"],
  },
  {
    slug: "temperature-band-converter",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["cc101-if-else"],
    prerequisiteSlugs: ["passing-cutoff-checker"],
  },
  {
    slug: "grade-equivalent-mapper",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 3, isPrimary: true },
    ],
    topicSlugs: ["cc101-if-else"],
    prerequisiteSlugs: ["temperature-band-converter"],
  },
  {
    slug: "leap-year-validator",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 4, isPrimary: true },
    ],
    topicSlugs: ["cc101-relational-boolean", "cc101-if-else"],
    prerequisiteSlugs: ["parity-and-sign-tag"],
  },
  {
    slug: "lab-access-gate",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 5, isPrimary: true },
    ],
    topicSlugs: ["cc101-relational-boolean", "cc101-if-else"],
    prerequisiteSlugs: ["grade-equivalent-mapper"],
  },
  {
    slug: "triangle-frame-check",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 6, isPrimary: true },
    ],
    topicSlugs: ["cc101-relational-boolean", "cc101-if-else"],
    prerequisiteSlugs: ["lab-access-gate"],
  },
  {
    slug: "campus-building-switch",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 7, isPrimary: true },
    ],
    topicSlugs: ["cc101-switch", "cc101-char-functions"],
    prerequisiteSlugs: ["char-case-flipper", "passing-cutoff-checker"],
  },
  {
    slug: "mini-op-calculator",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 8, isPrimary: true },
    ],
    topicSlugs: ["cc101-switch", "cc101-arithmetic-ops"],
    prerequisiteSlugs: ["campus-building-switch"],
  },
  {
    slug: "coordinate-quadrant-finder",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 9, isPrimary: true },
    ],
    topicSlugs: ["cc101-if-else", "cc101-relational-boolean"],
    prerequisiteSlugs: ["parity-and-sign-tag"],
  },
  {
    slug: "shipping-tier-calculator",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 10, isPrimary: true },
    ],
    topicSlugs: ["cc101-nested-decision"],
    prerequisiteSlugs: ["lab-access-gate"],
  },
  {
    slug: "scholarship-tier-evaluator",
    placements: [
      { trackSlug: "cc101", moduleSlug: "cc101-selection", orderIndex: 11, isPrimary: true },
    ],
    topicSlugs: ["cc101-nested-decision", "cc101-relational-boolean"],
    prerequisiteSlugs: ["grade-equivalent-mapper", "lab-access-gate"],
  },
];
