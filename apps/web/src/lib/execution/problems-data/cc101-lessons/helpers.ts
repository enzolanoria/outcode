import type { ExecutionLanguage, StarterCodeMap } from "../../../../config/execution";

/**
 * CC101 defaults to C++ while still supporting Python and JavaScript for learners who want
 * cross-language practice.
 */
export const CC101_LANGS: readonly ExecutionLanguage[] = ["cpp", "python", "javascript"] as const;

export type CppHeader = "iostream" | "string" | "iomanip" | "cctype" | "cmath";

/**
 * Generates beginner-friendly starter templates for CC101 problems.
 * C++ templates include ONLY the headers required for the lesson — never <vector>, advanced STL,
 * or competitive-programming sync_with_stdio boilerplate.
 */
export function cc101Starters(options: {
  headers: readonly CppHeader[];
  hint: string;
  defaultOutput: string;
}): StarterCodeMap {
  const uniqueHeaders = [...new Set(["iostream", ...options.headers])];
  const includeLines = uniqueHeaders.map((h) => `#include <${h}>`);
  const escapedCppOut = JSON.stringify(`${options.defaultOutput}\n`);

  return {
    cpp: [
      ...includeLines,
      "using namespace std;",
      "",
      "int main() {",
      `    // ${options.hint}`,
      `    cout << ${escapedCppOut};`,
      "    return 0;",
      "}",
    ].join("\n"),
    python: [
      "import sys",
      "",
      "data = sys.stdin.read()",
      `# ${options.hint}`,
      `print(${JSON.stringify(options.defaultOutput)})`,
    ].join("\n"),
    javascript: [
      'const fs = require("fs");',
      'const input = fs.readFileSync(0, "utf8");',
      `// ${options.hint}`,
      `console.log(${JSON.stringify(options.defaultOutput)});`,
    ].join("\n"),
  };
}
