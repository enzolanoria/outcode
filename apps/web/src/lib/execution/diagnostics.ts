import type { ExecutionLanguage, SubmissionSnapshot } from "@/config/execution";

export type EditorDiagnostic = {
  id: string;
  line: number;
  column: number;
  severity: "error" | "warning";
  message: string;
  source: "compiler" | "runtime";
  caseLabel?: string;
};

const MAX_DIAGNOSTICS = 25;

function pushUniqueDiagnostic(list: EditorDiagnostic[], diag: Omit<EditorDiagnostic, "id">) {
  if (list.length >= MAX_DIAGNOSTICS) return;
  const line = Math.max(1, Math.min(100_000, Math.floor(diag.line)));
  const column = Math.max(1, Math.min(10_000, Math.floor(diag.column)));
  const message = diag.message.trim().slice(0, 320);
  if (!message) return;

  const duplicate = list.some(
    (item) =>
      item.line === line &&
      item.column === column &&
      item.severity === diag.severity &&
      item.message === message,
  );
  if (duplicate) return;

  list.push({
    ...diag,
    id: `${diag.source}:${line}:${column}:${list.length}`,
    line,
    column,
    message,
  });
}

function parseCppDiagnostics(
  text: string,
  source: "compiler" | "runtime",
  caseLabel?: string,
): EditorDiagnostic[] {
  const results: EditorDiagnostic[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  // GCC / Clang format: main.cpp:12:5: error: expected ';' before 'return'
  const gccPattern =
    /^(?:[^\s:]+\.(?:cpp|cc|cxx|hpp|h)|<stdin>):(\d+):(?:(\d+):)?\s*(fatal error|error|warning):\s*(.+)$/i;

  for (const rawLine of lines) {
    const match = rawLine.trim().match(gccPattern);
    if (!match) continue;
    const lineNum = Number.parseInt(match[1], 10);
    const colNum = match[2] ? Number.parseInt(match[2], 10) : 1;
    const rawLevel = match[3].toLowerCase();
    const severity = rawLevel === "warning" ? "warning" : "error";
    pushUniqueDiagnostic(results, {
      line: lineNum,
      column: colNum,
      severity,
      message: match[4],
      source,
      caseLabel,
    });
  }
  return results;
}

function parsePythonDiagnostics(
  text: string,
  source: "compiler" | "runtime",
  caseLabel?: string,
): EditorDiagnostic[] {
  const results: EditorDiagnostic[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  // Python traceback / SyntaxError frames: File "main.py", line 8
  const framePattern = /^\s*File\s+"[^"]+",\s+line\s+(\d+)/;
  const errorLinePattern = /^([A-Za-z_][A-Za-z0-9_]*(?:Error|Exception|Warning)):\s*(.+)$/;

  let lastUserLine: number | null = null;
  let lastColumn = 1;
  let sawErrorMessage = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const frameMatch = line.match(framePattern);
    if (frameMatch) {
      lastUserLine = Number.parseInt(frameMatch[1], 10);
      lastColumn = 1;
      // Look ahead for optional caret line (`    ^`) right under source snippet.
      if (i + 2 < lines.length) {
        const caretLine = lines[i + 2];
        const caretIdx = caretLine.indexOf("^");
        if (caretIdx >= 0 && /^[\s~^]+$/.test(caretLine)) {
          // Python indents the echoed source line by 4 spaces.
          lastColumn = Math.max(1, caretIdx - 3);
        }
      }
      continue;
    }

    const errMatch = line.trim().match(errorLinePattern);
    if (errMatch && lastUserLine !== null) {
      sawErrorMessage = true;
      pushUniqueDiagnostic(results, {
        line: lastUserLine,
        column: lastColumn,
        severity: errMatch[1].endsWith("Warning") ? "warning" : "error",
        message: `${errMatch[1]}: ${errMatch[2]}`,
        source,
        caseLabel,
      });
    }
  }

  if (!sawErrorMessage && lastUserLine !== null) {
    const summary = lines
      .map((l) => l.trim())
      .filter(Boolean)
      .at(-1);
    if (summary) {
      pushUniqueDiagnostic(results, {
        line: lastUserLine,
        column: lastColumn,
        severity: "error",
        message: summary,
        source,
        caseLabel,
      });
    }
  }

  return results;
}

function parseJavaScriptDiagnostics(
  text: string,
  source: "compiler" | "runtime",
  caseLabel?: string,
): EditorDiagnostic[] {
  const results: EditorDiagnostic[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");

  // Node.js SyntaxError header: /box/main.js:14  or  main.js:14:9
  const headerPattern = /^[^\s:]*(?:main\.js|solution\.js|<anonymous>):(\d+)(?::(\d+))?$/;
  // Node.js stack frame: at solve (/box/main.js:14:9)  or  at main.js:14:9
  const stackPattern = /(?:main\.js|solution\.js):(\d+):(\d+)\)?/;
  const errorLinePattern = /^([A-Za-z]*Error):\s*(.+)$/;

  let headerLine: number | null = null;
  let headerCol = 1;
  let errorMessage: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const hMatch = trimmed.match(headerPattern);
    if (hMatch && headerLine === null) {
      headerLine = Number.parseInt(hMatch[1], 10);
      headerCol = hMatch[2] ? Number.parseInt(hMatch[2], 10) : 1;
      if (i + 2 < lines.length && /^\s*\^+\s*$/.test(lines[i + 2])) {
        headerCol = lines[i + 2].indexOf("^") + 1;
      }
      continue;
    }

    const eMatch = trimmed.match(errorLinePattern);
    if (eMatch && !errorMessage) {
      errorMessage = `${eMatch[1]}: ${eMatch[2]}`;
    }
  }

  if (headerLine !== null && errorMessage) {
    pushUniqueDiagnostic(results, {
      line: headerLine,
      column: headerCol,
      severity: "error",
      message: errorMessage,
      source,
      caseLabel,
    });
  }

  for (const rawLine of lines) {
    const sMatch = rawLine.match(stackPattern);
    if (!sMatch) continue;
    pushUniqueDiagnostic(results, {
      line: Number.parseInt(sMatch[1], 10),
      column: Number.parseInt(sMatch[2], 10),
      severity: "error",
      message: errorMessage ?? rawLine.trim(),
      source,
      caseLabel,
    });
  }

  return results;
}

export function parseExecutionDiagnostics(
  language: ExecutionLanguage,
  text: string | null | undefined,
  source: "compiler" | "runtime",
  caseLabel?: string,
): EditorDiagnostic[] {
  if (!text || !text.trim()) return [];
  switch (language) {
    case "cpp":
      return parseCppDiagnostics(text, source, caseLabel);
    case "python":
      return parsePythonDiagnostics(text, source, caseLabel);
    case "javascript":
      return parseJavaScriptDiagnostics(text, source, caseLabel);
  }
}

/**
 * Extracts Monaco-compatible diagnostic markers strictly from compiler output and PUBLIC
 * test-case stderr. Hidden test cases are never present in SubmissionSnapshot and never parsed.
 */
export function extractSubmissionDiagnostics(
  submission: SubmissionSnapshot | null,
  activeLanguage: ExecutionLanguage,
): EditorDiagnostic[] {
  if (!submission || submission.language !== activeLanguage) return [];
  if (submission.status === "queued" || submission.status === "running") return [];

  const collected: EditorDiagnostic[] = [];

  if (submission.compileOutput) {
    for (const d of parseExecutionDiagnostics(
      submission.language,
      submission.compileOutput,
      "compiler",
    )) {
      pushUniqueDiagnostic(collected, d);
    }
  }

  for (const tc of submission.publicCaseResults) {
    if (!tc.stderr) continue;
    const label =
      submission.customInput !== null ? "Custom Input" : `Sample Case ${tc.orderIndex + 1}`;
    for (const d of parseExecutionDiagnostics(submission.language, tc.stderr, "runtime", label)) {
      pushUniqueDiagnostic(collected, d);
    }
  }

  return collected;
}
