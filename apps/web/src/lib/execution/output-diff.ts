import { normalizeExecutionOutput } from "@/config/execution";

export type InlineDiffSegment = {
  text: string;
  changed: boolean;
};

export type OutputDiffRow = {
  kind: "equal" | "changed" | "missing" | "extra";
  expectedLineNumber: number | null;
  actualLineNumber: number | null;
  expectedText: string | null;
  actualText: string | null;
  expectedSegments?: InlineDiffSegment[];
  actualSegments?: InlineDiffSegment[];
};

export type OutputDiffSummary = {
  rows: OutputDiffRow[];
  isExactRawMatch: boolean;
  isNormalizedMatch: boolean;
  whitespaceOnlyMismatch: boolean;
  truncated: boolean;
  changedLineCount: number;
};

const MAX_LCS_LINES = 250;
const MAX_RENDER_ROWS = 400;

/**
 * Renders invisible whitespace characters explicitly for beginner-friendly output debugging.
 */
export function visualizeWhitespace(text: string): string {
  return text.replace(/\r/g, "␍").replace(/ /g, "·").replace(/\t/g, "→   ");
}

function splitLinesPreserveRaw(raw: string): string[] {
  if (raw === "") return [];
  // Normalize only CRLF split boundaries while keeping any trailing '\r' visible if lone CR exists.
  return raw.replace(/\r\n/g, "\n").split("\n");
}

function trimSingleTrailingEmptyLine(lines: string[]): string[] {
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    return lines.slice(0, -1);
  }
  return lines;
}

/**
 * Computes prefix/middle/suffix character mismatch segments for two differing lines
 * so the exact diverging span is highlighted cleanly without O(n^2) char diff cost.
 */
export function computeInlineMismatchSegments(
  expected: string,
  actual: string,
): { expectedSegments: InlineDiffSegment[]; actualSegments: InlineDiffSegment[] } {
  let prefixLen = 0;
  const minLen = Math.min(expected.length, actual.length);
  while (prefixLen < minLen && expected[prefixLen] === actual[prefixLen]) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    expected[expected.length - 1 - suffixLen] === actual[actual.length - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  function buildSegments(str: string): InlineDiffSegment[] {
    const segs: InlineDiffSegment[] = [];
    if (prefixLen > 0) segs.push({ text: str.slice(0, prefixLen), changed: false });
    const mid = str.slice(prefixLen, str.length - suffixLen);
    if (mid.length > 0) segs.push({ text: mid, changed: true });
    if (suffixLen > 0) segs.push({ text: str.slice(str.length - suffixLen), changed: false });
    return segs;
  }

  return {
    expectedSegments: buildSegments(expected),
    actualSegments: buildSegments(actual),
  };
}

/**
 * Computes a bounded line-by-line comparison between expected and actual public test output,
 * flagging whitespace-only differences separately from content mismatches.
 */
export function computeOutputDiff(expectedRaw: string, actualRaw: string): OutputDiffSummary {
  const isExactRawMatch = expectedRaw === actualRaw;
  const isNormalizedMatch =
    normalizeExecutionOutput(expectedRaw) === normalizeExecutionOutput(actualRaw);

  const expLines = trimSingleTrailingEmptyLine(splitLinesPreserveRaw(expectedRaw));
  const actLines = trimSingleTrailingEmptyLine(splitLinesPreserveRaw(actualRaw));

  const whitespaceOnlyMismatch =
    !isExactRawMatch &&
    (isNormalizedMatch || expectedRaw.replace(/\s+/g, "") === actualRaw.replace(/\s+/g, ""));

  // Fast bounded LCS for typical competitive programming outputs; linear index comparison for huge outputs.
  const rows: OutputDiffRow[] = [];
  let truncated = false;

  if (expLines.length <= MAX_LCS_LINES && actLines.length <= MAX_LCS_LINES) {
    const n = expLines.length;
    const m = actLines.length;
    const dp: Int32Array[] = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));

    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        if (expLines[i] === actLines[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (rows.length >= MAX_RENDER_ROWS) {
        truncated = true;
        break;
      }
      if (i < n && j < m && expLines[i] === actLines[j]) {
        rows.push({
          kind: "equal",
          expectedLineNumber: i + 1,
          actualLineNumber: j + 1,
          expectedText: expLines[i],
          actualText: actLines[j],
        });
        i += 1;
        j += 1;
      } else if (i < n && j < m && dp[i + 1][j] === dp[i][j + 1] && dp[i + 1][j + 1] === dp[i][j]) {
        // Pair simultaneous line substitution into a single "changed" row with inline highlights.
        const segs = computeInlineMismatchSegments(expLines[i], actLines[j]);
        rows.push({
          kind: "changed",
          expectedLineNumber: i + 1,
          actualLineNumber: j + 1,
          expectedText: expLines[i],
          actualText: actLines[j],
          expectedSegments: segs.expectedSegments,
          actualSegments: segs.actualSegments,
        });
        i += 1;
        j += 1;
      } else if (i < n && (j === m || dp[i + 1][j] >= dp[i][j + 1])) {
        rows.push({
          kind: "missing",
          expectedLineNumber: i + 1,
          actualLineNumber: null,
          expectedText: expLines[i],
          actualText: null,
        });
        i += 1;
      } else {
        rows.push({
          kind: "extra",
          expectedLineNumber: null,
          actualLineNumber: j + 1,
          expectedText: null,
          actualText: actLines[j],
        });
        j += 1;
      }
    }
  } else {
    const maxLen = Math.max(expLines.length, actLines.length);
    const limit = Math.min(maxLen, MAX_RENDER_ROWS);
    truncated = maxLen > MAX_RENDER_ROWS;

    for (let idx = 0; idx < limit; idx++) {
      const exp = idx < expLines.length ? expLines[idx] : null;
      const act = idx < actLines.length ? actLines[idx] : null;
      if (exp !== null && act !== null) {
        if (exp === act) {
          rows.push({
            kind: "equal",
            expectedLineNumber: idx + 1,
            actualLineNumber: idx + 1,
            expectedText: exp,
            actualText: act,
          });
        } else {
          const segs = computeInlineMismatchSegments(exp, act);
          rows.push({
            kind: "changed",
            expectedLineNumber: idx + 1,
            actualLineNumber: idx + 1,
            expectedText: exp,
            actualText: act,
            expectedSegments: segs.expectedSegments,
            actualSegments: segs.actualSegments,
          });
        }
      } else if (exp !== null) {
        rows.push({
          kind: "missing",
          expectedLineNumber: idx + 1,
          actualLineNumber: null,
          expectedText: exp,
          actualText: null,
        });
      } else if (act !== null) {
        rows.push({
          kind: "extra",
          expectedLineNumber: null,
          actualLineNumber: idx + 1,
          expectedText: null,
          actualText: act,
        });
      }
    }
  }

  const changedLineCount = rows.filter((row) => row.kind !== "equal").length;

  return {
    rows,
    isExactRawMatch,
    isNormalizedMatch,
    whitespaceOnlyMismatch,
    truncated,
    changedLineCount,
  };
}
