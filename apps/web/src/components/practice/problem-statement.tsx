"use client";
import { useMemo } from "react";
import Link from "next/link";
import { BookOpen, Clock, Cpu, Info, Lock } from "lucide-react";
import {
  computeEffectiveExecutionLimits,
  LANGUAGE_EXECUTION_SPECS,
  type ExecutionLanguage,
  type ProblemPublicDetail,
} from "@/config/execution";
import { parseProblemMarkdown, type MarkdownInlineToken } from "@/lib/execution/workbench-state";
import { DifficultyBadge } from "./practice-badges";

function InlineTokens({ tokens }: { tokens: MarkdownInlineToken[] }) {
  return (
    <>
      {tokens.map((token, idx) =>
        token.type === "code" ? (
          <code key={idx} className="practice-inline-code">
            {token.value}
          </code>
        ) : (
          <span key={idx}>{token.value}</span>
        ),
      )}
    </>
  );
}

export function ProblemStatement({
  problem,
  language,
  onSelectSample,
}: {
  problem: ProblemPublicDetail;
  language: ExecutionLanguage;
  onSelectSample: (index: number) => void;
}) {
  const statementBlocks = useMemo(
    () => parseProblemMarkdown(problem.statementMd),
    [problem.statementMd],
  );
  const constraintBlocks = useMemo(
    () => parseProblemMarkdown(problem.constraintsMd),
    [problem.constraintsMd],
  );
  const effectiveLimits = useMemo(
    () =>
      computeEffectiveExecutionLimits(language, problem.baseTimeLimitMs, problem.baseMemoryLimitKb),
    [language, problem.baseTimeLimitMs, problem.baseMemoryLimitKb],
  );

  return (
    <div className="practice-statement">
      <div className="practice-statement-header">
        <div className="practice-statement-badges">
          <DifficultyBadge difficulty={problem.difficulty} />
          {problem.placements.slice(0, 2).map((pl) => (
            <span
              key={`${pl.trackSlug}-${pl.moduleSlug}`}
              className="practice-track-chip"
              data-primary={pl.isPrimary ? "true" : undefined}
            >
              {pl.trackCode}
            </span>
          ))}
          {problem.concepts.map((concept) => (
            <span key={concept} className="practice-concept-tag">
              {concept}
            </span>
          ))}
        </div>
        <h1>{problem.title}</h1>
        <div className="practice-limits-row">
          <span>
            <Clock size={14} aria-hidden="true" />
            {(effectiveLimits.cpuTimeLimitMs / 1000).toFixed(1)}s CPU (
            {LANGUAGE_EXECUTION_SPECS[language].label})
          </span>
          <span>
            <Cpu size={14} aria-hidden="true" />
            {Math.round(effectiveLimits.memoryLimitKb / 1024)} MB memory
          </span>
        </div>
      </div>

      {problem.conceptPracticeNote && (
        <div className="practice-concept-note" role="note">
          <Info size={15} aria-hidden="true" />
          <span>{problem.conceptPracticeNote}</span>
        </div>
      )}

      {problem.learningObjectives.length > 0 && (
        <section className="practice-objectives-box" aria-labelledby="objectives-heading">
          <h2 id="objectives-heading">
            <BookOpen size={14} aria-hidden="true" />
            Learning objectives
          </h2>
          <ul>
            {problem.learningObjectives.map((objective, idx) => (
              <li key={idx}>{objective}</li>
            ))}
          </ul>
        </section>
      )}

      {problem.prerequisites.length > 0 && (
        <div className="practice-prereq-line">
          <span>Recommended prerequisites:</span>
          {problem.prerequisites.map((pr, idx) => (
            <span key={pr.slug}>
              <Link href={`/practice/${pr.slug}`} className="practice-prereq-link">
                {pr.title}
              </Link>
              {idx < problem.prerequisites.length - 1 ? ", " : ""}
            </span>
          ))}
        </div>
      )}

      <div className="practice-markdown">
        {statementBlocks.map((block, index) => {
          if (block.type === "heading") {
            return <h2 key={index}>{block.text}</h2>;
          }
          if (block.type === "list") {
            return (
              <ul key={index}>
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx}>
                    <InlineTokens tokens={item} />
                  </li>
                ))}
              </ul>
            );
          }
          return (
            <p key={index}>
              <InlineTokens tokens={block.tokens} />
            </p>
          );
        })}
      </div>

      <section className="practice-section-block" aria-labelledby="constraints-heading">
        <h2 id="constraints-heading">Constraints</h2>
        <div className="practice-markdown">
          {constraintBlocks.map((block, index) => {
            if (block.type === "list") {
              return (
                <ul key={index}>
                  {block.items.map((item, itemIdx) => (
                    <li key={itemIdx}>
                      <InlineTokens tokens={item} />
                    </li>
                  ))}
                </ul>
              );
            }
            if (block.type === "paragraph") {
              return (
                <p key={index}>
                  <InlineTokens tokens={block.tokens} />
                </p>
              );
            }
            return null;
          })}
        </div>
      </section>

      <section className="practice-section-block" aria-labelledby="samples-heading">
        <h2 id="samples-heading">Sample test cases</h2>
        <div className="practice-sample-list">
          {problem.publicTestCases.map((tc, index) => (
            <article key={tc.id} className="practice-sample-card">
              <div className="practice-sample-head">
                <h3>Example {index + 1}</h3>
                <button
                  type="button"
                  className="practice-sample-jump"
                  onClick={() => onSelectSample(index)}
                >
                  Inspect in panel
                </button>
              </div>
              <div className="practice-io-grid">
                <div>
                  <span className="practice-io-label">Input</span>
                  <pre className="practice-io-pre">{tc.input.trimEnd()}</pre>
                </div>
                <div>
                  <span className="practice-io-label">Expected output</span>
                  <pre className="practice-io-pre">{tc.expectedOutput.trimEnd()}</pre>
                </div>
              </div>
            </article>
          ))}
        </div>
        <p className="practice-hidden-note">
          <Lock size={14} aria-hidden="true" />
          <span>
            {problem.hiddenTestCount} hidden test{" "}
            {problem.hiddenTestCount === 1 ? "case is" : "cases are"} evaluated on the server during
            Submit. Hidden inputs and outputs are never sent to the browser.
          </span>
        </p>
      </section>
    </div>
  );
}
