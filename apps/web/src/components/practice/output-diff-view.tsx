"use client";
import { useMemo, useState } from "react";
import { Eye, EyeOff, Info } from "lucide-react";
import {
  computeOutputDiff,
  visualizeWhitespace,
  type InlineDiffSegment,
} from "@/lib/execution/output-diff";

function renderSegments(
  segments: readonly InlineDiffSegment[] | undefined,
  fallbackText: string | null,
  showWhitespace: boolean,
  highlightClass: string,
) {
  if (fallbackText === null) return <span className="practice-diff-empty">—</span>;
  if (!segments || segments.length === 0) {
    const formatted = showWhitespace ? visualizeWhitespace(fallbackText) : fallbackText;
    return (
      <>
        {formatted || (showWhitespace ? "↵" : "")}
        {showWhitespace && formatted ? <span className="practice-ws-eol">↵</span> : null}
      </>
    );
  }
  return (
    <>
      {segments.map((seg, idx) => {
        const text = showWhitespace ? visualizeWhitespace(seg.text) : seg.text;
        return seg.changed ? (
          <mark key={idx} className={highlightClass}>
            {text}
          </mark>
        ) : (
          <span key={idx}>{text}</span>
        );
      })}
      {showWhitespace && <span className="practice-ws-eol">↵</span>}
    </>
  );
}

export function OutputDiffView({
  expectedOutput,
  actualOutput,
}: {
  expectedOutput: string;
  actualOutput: string;
}) {
  const diff = useMemo(
    () => computeOutputDiff(expectedOutput, actualOutput),
    [expectedOutput, actualOutput],
  );
  // Default whitespace visualization ON automatically when the only difference is whitespace!
  const [manualShowWs, setManualShowWs] = useState<boolean | null>(null);
  const showWhitespace = manualShowWs ?? diff.whitespaceOnlyMismatch;

  return (
    <div className="practice-diff-box">
      <div className="practice-diff-toolbar">
        <span className="practice-diff-summary">
          {diff.isExactRawMatch
            ? "Output matches exactly"
            : diff.isNormalizedMatch
              ? "Matches after standard whitespace normalization"
              : `${diff.changedLineCount} differing ${diff.changedLineCount === 1 ? "line" : "lines"}`}
        </span>
        <button
          type="button"
          className="practice-ws-toggle"
          aria-pressed={showWhitespace}
          onClick={() => setManualShowWs(!showWhitespace)}
        >
          {showWhitespace ? (
            <EyeOff size={13} aria-hidden="true" />
          ) : (
            <Eye size={13} aria-hidden="true" />
          )}
          <span>{showWhitespace ? "Hide whitespace" : "Show whitespace"}</span>
        </button>
      </div>

      {diff.whitespaceOnlyMismatch && (
        <p className="practice-diff-ws-hint" role="note">
          <Info size={14} aria-hidden="true" />
          <span>
            {diff.isNormalizedMatch
              ? "Outputs match functionally; only trailing spaces or line endings differ (shown with · and ↵)."
              : "Leading or internal spacing/newlines differ — whitespace markers (· space, → tab, ↵ newline) are highlighted."}
          </span>
        </p>
      )}

      <div className="practice-diff-table-wrap">
        <table
          className="practice-diff-table"
          aria-label="Expected versus actual output comparison"
        >
          <thead>
            <tr>
              <th scope="col" className="practice-diff-col-tag">
                Status
              </th>
              <th scope="col">Expected</th>
              <th scope="col">Actual</th>
            </tr>
          </thead>
          <tbody>
            {diff.rows.length === 0 ? (
              <tr>
                <td className="practice-diff-tag" data-kind="equal">
                  =
                </td>
                <td className="practice-diff-cell">(empty)</td>
                <td className="practice-diff-cell">(empty)</td>
              </tr>
            ) : (
              diff.rows.map((row, idx) => (
                <tr key={idx} className="practice-diff-row" data-kind={row.kind}>
                  <td className="practice-diff-tag" data-kind={row.kind}>
                    <span className="sr-only">
                      {row.kind === "equal"
                        ? "Matching line"
                        : row.kind === "changed"
                          ? "Changed line"
                          : row.kind === "missing"
                            ? "Missing line"
                            : "Extra line"}
                    </span>
                    <span aria-hidden="true">
                      {row.kind === "equal"
                        ? "="
                        : row.kind === "changed"
                          ? "~"
                          : row.kind === "missing"
                            ? "-"
                            : "+"}
                    </span>
                  </td>
                  <td className="practice-diff-cell">
                    {row.expectedLineNumber !== null && (
                      <span className="practice-diff-ln" aria-hidden="true">
                        {row.expectedLineNumber}
                      </span>
                    )}
                    <code className="practice-diff-code">
                      {renderSegments(
                        row.expectedSegments,
                        row.expectedText,
                        showWhitespace,
                        "practice-diff-mark--expected",
                      )}
                    </code>
                  </td>
                  <td className="practice-diff-cell">
                    {row.actualLineNumber !== null && (
                      <span className="practice-diff-ln" aria-hidden="true">
                        {row.actualLineNumber}
                      </span>
                    )}
                    <code className="practice-diff-code">
                      {renderSegments(
                        row.actualSegments,
                        row.actualText,
                        showWhitespace,
                        "practice-diff-mark--actual",
                      )}
                    </code>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {diff.truncated && (
        <p className="practice-diff-truncated">
          Showing the first {diff.rows.length} lines of comparison.
        </p>
      )}
    </div>
  );
}
