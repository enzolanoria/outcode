import "server-only";
import { randomInt } from "node:crypto";
import type { PublicQuestion, competencies } from "../../config/first-commit";

export type Competency = keyof typeof competencies;
export type Difficulty = "easy" | "medium" | "hard";

type Question = Omit<PublicQuestion, "choices"> & {
  competency: Competency;
  difficulty: Difficulty;
  bloom: "remember" | "understand" | "apply" | "analyze" | "evaluate";
  objective: string;
  choices: [string, string, string, string];
  correct: 0 | 1 | 2 | 3;
  explanation: string;
  javascript?: string;
};

export const bank: Question[] = [
  {
    id: "fund-e1",
    competency: "fundamentals",
    difficulty: "easy",
    bloom: "remember",
    objective: "Recognize a Boolean value",
    language: "neutral",
    statement:
      "A door sensor stores whether a door is open. Which type models this information directly?",
    choices: ["Integer count", "Boolean", "Text string", "List of numbers"],
    correct: 1,
    explanation:
      "A Boolean has two values, true and false, which represent the two states directly.",
  },
  {
    id: "fund-e2",
    competency: "fundamentals",
    difficulty: "easy",
    bloom: "understand",
    objective: "Recognize when a loop is appropriate",
    language: "neutral",
    statement:
      "A program must display the same reminder once for each item in a list of unknown length. Which construct best expresses this?",
    choices: [
      "A single assignment",
      "One conditional with no repetition",
      "A loop over the list",
      "A constant declaration",
    ],
    correct: 2,
    explanation: "A loop visits every item regardless of the list length.",
  },
  {
    id: "fund-e3",
    competency: "fundamentals",
    difficulty: "easy",
    bloom: "understand",
    objective: "Distinguish parameters from return values",
    language: "neutral",
    statement:
      "A function accepts a temperature and returns a converted temperature. Which value does its input parameter represent?",
    choices: [
      "The temperature supplied to the function",
      "The converted temperature returned",
      "The name of the function",
      "The instruction that calls the function",
    ],
    correct: 0,
    explanation: "A parameter represents the input supplied to the function.",
  },
  {
    id: "fund-e4",
    competency: "fundamentals",
    difficulty: "easy",
    bloom: "remember",
    objective: "Recognize a suitable type for a whole-number count",
    language: "neutral",
    statement:
      "A counter records how many tasks have been completed. Which type directly represents this whole-number count?",
    choices: ["Boolean", "Text string", "List of text", "Integer"],
    correct: 3,
    explanation: "An integer represents a whole-number count directly.",
  },
  {
    id: "fund-m1",
    competency: "fundamentals",
    difficulty: "medium",
    bloom: "apply",
    objective: "Reason about function return values and assignment",
    language: "pseudocode",
    statement: "What change is needed so the final PRINT displays 12?",
    code: "FUNCTION double(n)\n  RETURN n * 2\nEND\nx = 6\ndouble(x)\nPRINT x",
    choices: [
      "Change RETURN to PRINT",
      "Replace double(x) with x = double(x)",
      "Replace PRINT x with PRINT 6",
      "Call double(x) twice",
    ],
    correct: 1,
    explanation:
      "The return value must be assigned to x; calling the function without using its return leaves x unchanged.",
  },
  {
    id: "fund-m2",
    competency: "fundamentals",
    difficulty: "medium",
    bloom: "apply",
    objective: "Choose a combined condition with inclusive boundaries",
    language: "pseudocode",
    statement:
      "A ticket is valid only when its number is between 10 and 25 inclusive and it has not been used. Which condition is correct?",
    choices: [
      "number > 10 AND number < 25 AND NOT used",
      "(number >= 10 OR number <= 25) AND NOT used",
      "number >= 10 AND number <= 25 AND NOT used",
      "number >= 10 AND number <= 25 AND used",
    ],
    correct: 2,
    explanation:
      "Both inclusive bounds and the unused status must hold; the strict bounds exclude valid endpoints.",
  },
  {
    id: "out-e1",
    competency: "output",
    difficulty: "easy",
    bloom: "apply",
    objective: "Trace sequential assignments",
    language: "pseudocode",
    statement: "What value is printed?",
    code: "x = 4\nx = x + 3\nPRINT x",
    javascript: "let x = 4;\nx = x + 3;\nconsole.log(x);",
    choices: ["3", "4", "7", "12"],
    correct: 2,
    explanation: "The second assignment replaces 4 with 4 + 3, so the output is 7.",
  },
  {
    id: "out-e2",
    competency: "output",
    difficulty: "easy",
    bloom: "apply",
    objective: "Trace a simple conditional",
    language: "pseudocode",
    statement: "What value is printed?",
    code: "n = 5\nIF n > 6\n  PRINT 1\nELSE\n  PRINT 2\nEND",
    javascript: "const n = 5;\nif (n > 6) {\n  console.log(1);\n} else {\n  console.log(2);\n}",
    choices: ["1", "2", "5", "6"],
    correct: 1,
    explanation: "5 is not greater than 6, so only the else branch prints 2.",
  },
  {
    id: "out-m1",
    competency: "output",
    difficulty: "medium",
    bloom: "apply",
    objective: "Trace a conditional accumulator",
    language: "pseudocode",
    statement: "What value is printed?",
    code: "total = 0\nFOR EACH n IN [2, 5, 3, 6]\n  IF n > 3\n    total = total + n\n  END\nEND\nPRINT total",
    choices: ["8", "14", "16", "11"],
    correct: 3,
    explanation: "Only 5 and 6 satisfy n > 3; their sum is 11.",
  },
  {
    id: "out-m2",
    competency: "output",
    difficulty: "medium",
    bloom: "apply",
    objective: "Trace interacting variables in a loop",
    language: "pseudocode",
    statement: "What value is printed?",
    code: "a = 1\nb = 2\nREPEAT 3 TIMES\n  a = a + b\n  b = b + 1\nEND\nPRINT a",
    choices: ["10", "7", "9", "12"],
    correct: 0,
    explanation: "a becomes 3, then 6, then 10 as b increases from 2 to 4.",
  },
  {
    id: "out-h1",
    competency: "output",
    difficulty: "hard",
    bloom: "analyze",
    objective: "Trace recursive evaluation with overlapping calls",
    language: "pseudocode",
    statement: "What value is printed? Each recursive call has its own parameter n.",
    code: "FUNCTION f(n)\n  IF n <= 1\n    RETURN n + 1\n  END\n  RETURN f(n - 1) + f(n - 2)\nEND\nPRINT f(5)",
    choices: ["8", "13", "21", "16"],
    correct: 1,
    explanation: "f(0)=1 and f(1)=2; successive values are 3, 5, 8 and 13.",
  },
  {
    id: "out-h2",
    competency: "output",
    difficulty: "hard",
    bloom: "analyze",
    objective: "Trace an ordered update with a running best value",
    language: "pseudocode",
    statement: "What value is printed?",
    code: "running = 0\nbest = 0\nFOR EACH n IN [4, -6, 3, 2, -1, 4]\n  running = running + n\n  IF running < 0\n    running = 0\n  END\n  IF running > best\n    best = running\n  END\nEND\nPRINT best",
    choices: ["6", "7", "8", "9"],
    correct: 2,
    explanation:
      "Running totals after reset are 4, 0, 3, 5, 4, 8. The largest observed total is 8.",
  },
  {
    id: "bug-m1",
    competency: "bugs",
    difficulty: "medium",
    bloom: "analyze",
    objective: "Detect a boundary condition that omits valid values",
    language: "pseudocode",
    statement: "This code should count scores of 50 or higher. Which change fixes it?",
    code: "count = 0\nFOR EACH score IN scores\n  IF score > 50\n    count = count + 1\n  END\nEND",
    choices: [
      "Initialize count to 1",
      "Change > to >=",
      "Change > to <",
      "Add score to count instead of 1",
    ],
    correct: 1,
    explanation: "The inclusive comparison counts scores equal to 50 as well as higher scores.",
  },
  {
    id: "bug-m2",
    competency: "bugs",
    difficulty: "medium",
    bloom: "analyze",
    objective: "Identify incorrect initialization of a running maximum",
    language: "pseudocode",
    statement:
      "values is nonempty and may contain only negative integers. Which change always makes this code find its maximum?",
    code: "best = 0\nFOR EACH n IN values\n  IF n > best\n    best = n\n  END\nEND",
    choices: [
      "Change > to <",
      "Initialize best to 1",
      "Initialize best to the first item of values",
      "Replace best with n on every iteration",
    ],
    correct: 2,
    explanation: "Starting with an actual list element works even when every value is negative.",
  },
  {
    id: "bug-h1",
    competency: "bugs",
    difficulty: "hard",
    bloom: "analyze",
    objective: "Identify a termination error in binary search",
    language: "pseudocode",
    statement:
      "A search of an ascending sorted list starts with low = 0 and high = length of items minus 1. Which replacement for low = mid preserves correct search behavior and guarantees progress?",
    code: "WHILE low <= high\n  mid = FLOOR((low + high) / 2)\n  IF items[mid] = target\n    RETURN mid\n  ELSE IF items[mid] < target\n    low = mid\n  ELSE\n    high = mid - 1\n  END\nEND\nRETURN -1",
    choices: ["Set low = mid + 1", "Set low = mid - 1", "Set high = mid + 1", "Set high = mid"],
    correct: 0,
    explanation:
      "mid is ruled out; moving low past mid preserves possible matches and shrinks the interval.",
  },
  {
    id: "bug-h2",
    competency: "bugs",
    difficulty: "hard",
    bloom: "analyze",
    objective: "Detect an invariant violation in duplicate detection",
    language: "pseudocode",
    statement:
      "The function should return true exactly when a list contains any duplicate. seen is an initially empty set of integers. Which change fixes the code?",
    code: "FOR EACH n IN values\n  IF n IN seen\n    RETURN true\n  END\n  seen = empty set\n  ADD n TO seen\nEND\nRETURN false",
    choices: [
      "Return false inside the loop if n is absent",
      "Check membership after adding n",
      "Initialize seen with the first element before scanning",
      "Remove the assignment that empties seen",
    ],
    correct: 3,
    explanation:
      "Keeping all previously visited values detects duplicates even when separated by other values.",
  },
  {
    id: "logic-m1",
    competency: "logic",
    difficulty: "medium",
    bloom: "apply",
    objective: "Decompose counting repeated categories into a frequency table",
    language: "neutral",
    statement:
      "A log contains a sequence of city names. You need the count for every city in one pass. Which information should you maintain while reading the log?",
    choices: [
      "The previous city and the total number read",
      "A mapping from each city to its running count",
      "A set of city names with no counts",
      "The first and last city names",
    ],
    correct: 1,
    explanation: "A per-city counter accumulates each occurrence, including separated repeats.",
  },
  {
    id: "logic-m2",
    competency: "logic",
    difficulty: "medium",
    bloom: "apply",
    objective: "Choose state for detecting adjacent patterns",
    language: "neutral",
    statement:
      "You receive a stream of temperatures one at a time. To count how often a reading is higher than the immediately preceding reading, what state is sufficient after the first reading?",
    choices: [
      "Only the maximum temperature so far",
      "Only the current reading",
      "The previous reading and the running count",
      "The sum of readings and their number",
    ],
    correct: 2,
    explanation:
      "Compare each new value with the previous one, update the count, and save the new previous value.",
  },
  {
    id: "logic-h1",
    competency: "logic",
    difficulty: "hard",
    bloom: "evaluate",
    objective: "Compare algorithms under time and space constraints",
    language: "neutral",
    statement:
      "Two ascending sorted lists, each of length n, may contain duplicates. Determine whether they share any value, using at most a constant number of extra variables and O(n) comparisons. Which approach satisfies both requirements?",
    choices: [
      "Compare every item in the first list with every item in the second",
      "Copy all values into a set, then look for matches",
      "Binary search the second list for every item of the first",
      "Keep one index per list; compare and advance the index at the smaller value until a match or exhaustion",
    ],
    correct: 3,
    explanation:
      "Each index advances at most n times; this uses linear comparisons and constant extra space. The other approaches exceed a stated bound in the worst case.",
  },
  {
    id: "logic-h2",
    competency: "logic",
    difficulty: "hard",
    bloom: "evaluate",
    objective: "Select a correct algorithm for a stream with constrained memory",
    language: "neutral",
    statement:
      "A stream contains at least two distinct integers. Find the two largest distinct values in one pass with constant extra space. Which approach always succeeds?",
    choices: [
      "Maintain the two largest distinct values seen; update the appropriate values for each new distinct input",
      "Keep only the last two distinct values read",
      "Keep the largest value and the number of occurrences of it",
      "Store every distinct value and sort after the stream ends",
    ],
    correct: 0,
    explanation:
      "Maintaining the two greatest distinct values preserves the invariant for every new input and requires constant storage.",
  },
];

export const slots: { competency: Competency; difficulty: Difficulty; count: number }[] = [
  { competency: "fundamentals", difficulty: "easy", count: 2 },
  { competency: "fundamentals", difficulty: "medium", count: 1 },
  { competency: "output", difficulty: "easy", count: 1 },
  { competency: "output", difficulty: "medium", count: 1 },
  { competency: "output", difficulty: "hard", count: 1 },
  { competency: "bugs", difficulty: "medium", count: 1 },
  { competency: "bugs", difficulty: "hard", count: 1 },
  { competency: "logic", difficulty: "medium", count: 1 },
  { competency: "logic", difficulty: "hard", count: 1 },
];

function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function selectAssessment(preferredLanguage?: string): PublicQuestion[] {
  return slots.flatMap(({ competency, difficulty, count }) =>
    shuffle(
      bank.filter(
        (question) => question.competency === competency && question.difficulty === difficulty,
      ),
    )
      .slice(0, count)
      .map((question) => {
        const variant = preferredLanguage === "javascript" ? question.javascript : undefined;
        return {
          id: question.id,
          statement: question.statement,
          code: variant ?? question.code,
          language: variant ? "javascript" : question.language,
          choices: shuffle(question.choices.map((text, i) => ({ id: String(i), text }))),
        };
      }),
  );
}
