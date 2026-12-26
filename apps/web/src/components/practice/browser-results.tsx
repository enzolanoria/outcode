import { MonitorCheck } from "lucide-react";
import { BROWSER_LABELS } from "@/config/execution";
import type { BrowserResult } from "@/lib/execution/browser-runner";
import { CompletionStatusBadge } from "./practice-badges";

const labels = {
  ok: "Completed",
  timeout: "Time limit exceeded",
  syntax: "Compile or syntax error",
  runtime: "Runtime error",
  output: "Output limit exceeded (16 KiB)",
  failed: "Runtime unavailable",
  setup_timeout: "Initialization timed out",
};

export function BrowserResults({
  result,
  progress,
}: {
  result: BrowserResult | null;
  progress: string;
}) {
  if (!result)
    return (
      <p className="practice-empty-results">
        {progress ||
          "Run the selected input or check all public samples. Only checks save progress."}
      </p>
    );
  return (
    <div className="practice-result-card">
      <div className="practice-result-head">
        <div className="practice-result-badges">
          {result.check && result.passed === result.total ? (
            <CompletionStatusBadge status="browser_checked" />
          ) : (
            <span>
              <MonitorCheck aria-hidden="true" size={14} />{" "}
              {result.check ? "Browser check · Public tests" : "Browser run"}
            </span>
          )}
          <span>
            {BROWSER_LABELS[result.language]}
            {result.check && " · " + result.passed + " / " + result.total + " passed"}
          </span>
        </div>
        <span>{progress}</span>
      </div>
      <div className="practice-case-results">
        {result.cases.map((sample, i) => (
          <article key={i} className="practice-case-result">
            <div className="practice-case-result-head">
              <strong>
                {result.check ? "Case " + (i + 1) + " · " : ""}
                {sample.status !== "ok"
                  ? labels[sample.status]
                  : sample.matches === undefined
                    ? labels.ok
                    : sample.matches
                      ? "Passed"
                      : "Wrong answer"}
              </strong>
            </div>
            <div className="practice-io-grid">
              {Object.entries({
                Input: sample.input,
                Expected: sample.expectedOutput,
                Output: sample.stdout,
                Diagnostics: sample.stderr || undefined,
              }).map(
                ([name, value]) =>
                  value !== undefined && (
                    <div key={name}>
                      <span className="practice-io-label">{name}</span>
                      <pre className="practice-io-pre">{value || "(empty)"}</pre>
                    </div>
                  ),
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
