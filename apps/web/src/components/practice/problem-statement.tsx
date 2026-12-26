"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, Clock, Cpu, FileText, Info, Lock, PanelLeftClose } from "lucide-react";
import {
  computeEffectiveExecutionLimits,
  LANGUAGE_EXECUTION_SPECS,
  type ExecutionLanguage,
  type ProblemPublicDetail,
} from "@/config/execution";
import { requestAutoFullscreenFromClick } from "@/lib/execution/fullscreen";
import { parseProblemMarkdown, type MarkdownInlineToken } from "@/lib/execution/workbench-state";

type StatementTab = "description" | "objectives";

function InlineTokens({ tokens }: { tokens: MarkdownInlineToken[] }) {
  return (
    <>
      {tokens.map((token, idx) =>
        token.type === "code" ? (
          <code key={idx} className="practice-inline-code">
            {token.value}
          </code>
        ) : token.type === "strong" ? (
          <strong key={idx}>{token.value}</strong>
        ) : (
          <span key={idx}>{token.value}</span>
        ),
      )}
    </>
  );
}

export function MarkdownBlocks({ markdown }: { markdown: string }) {
  const blocks = useMemo(() => parseProblemMarkdown(markdown), [markdown]);
  return (
    <div className="practice-markdown">
      {blocks.map((block, index) => {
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
  );
}

export function ProblemStatement({
  problem,
  language,
  browser = false,
  onSelectSample,
  onCollapse,
}: {
  problem: ProblemPublicDetail;
  language: ExecutionLanguage;
  browser?: boolean;
  onSelectSample: (index: number) => void;
  onCollapse?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<StatementTab>("description");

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

  const primaryPlacement =
    problem.placements.find((pl) => pl.isPrimary) ?? problem.placements[0] ?? null;

  return (
    <div className="practice-statement-shell">
      <div className="practice-statement-tabs">
        <div className="practice-subtabs" role="tablist" aria-label="Problem sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "description"}
            onClick={() => setActiveTab("description")}
          >
            <FileText size={13} aria-hidden="true" />
            <span>Description</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "objectives"}
            onClick={() => setActiveTab("objectives")}
          >
            <BookOpen size={13} aria-hidden="true" />
            <span>Objectives</span>
          </button>
        </div>

        {onCollapse && (
          <button
            type="button"
            className="practice-pane-icon-btn practice-desktop-only"
            aria-label="Collapse problem panel"
            title="Collapse description panel"
            onClick={onCollapse}
          >
            <PanelLeftClose size={15} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="practice-statement-scroll">
        {activeTab === "description" ? (
          <div className="practice-statement">
            <div className="practice-statement-meta">
              <div className="practice-statement-badges">
                {problem.placements.slice(0, 2).map((pl) => (
                  <span
                    key={`${pl.trackSlug}-${pl.moduleSlug}`}
                    className="practice-track-chip"
                    data-primary={pl.isPrimary ? "true" : undefined}
                  >
                    {pl.trackCode}
                  </span>
                ))}
                {primaryPlacement && (
                  <span className="practice-lesson-crumb">{primaryPlacement.moduleTitle}</span>
                )}
              </div>
              {browser ? (
                <div className="practice-limits-row">
                  <span>
                    <Clock size={13} aria-hidden="true" />
                    {effectiveLimits.wallTimeLimitMs / 1000}s wall time per case · Browser
                  </span>
                </div>
              ) : (
                <div className="practice-limits-row">
                  <span>
                    <Clock size={13} aria-hidden="true" />
                    {(effectiveLimits.cpuTimeLimitMs / 1000).toFixed(1)}s CPU (
                    {LANGUAGE_EXECUTION_SPECS[language].label})
                  </span>
                  <span>
                    <Cpu size={13} aria-hidden="true" />
                    {Math.round(effectiveLimits.memoryLimitKb / 1024)} MB
                  </span>
                </div>
              )}
            </div>

            {problem.conceptPracticeNote && (
              <div className="practice-concept-note" role="note">
                <Info size={14} aria-hidden="true" />
                <span>{problem.conceptPracticeNote}</span>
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
              {!browser && (
                <p className="practice-hidden-note">
                  <Lock size={13} aria-hidden="true" />
                  <span>
                    {problem.hiddenTestCount} hidden test{" "}
                    {problem.hiddenTestCount === 1 ? "case is" : "cases are"} evaluated on the
                    server during Submit. Hidden inputs and outputs are never sent to the browser.
                  </span>
                </p>
              )}
            </section>
          </div>
        ) : (
          <div className="practice-statement practice-objectives-tab">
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

            <section className="practice-section-block" aria-labelledby="topics-heading">
              <h2 id="topics-heading">Topics &amp; curriculum placement</h2>
              <div className="practice-statement-badges">
                {problem.placements.map((pl) => (
                  <span
                    key={`${pl.trackSlug}-${pl.moduleSlug}`}
                    className="practice-track-chip"
                    data-primary={pl.isPrimary ? "true" : undefined}
                  >
                    {pl.trackCode} · {pl.moduleTitle}
                  </span>
                ))}
              </div>
              <div className="practice-statement-badges">
                {problem.concepts.map((concept) => (
                  <span key={concept} className="practice-concept-tag">
                    {concept}
                  </span>
                ))}
              </div>
            </section>

            <section className="practice-section-block" aria-labelledby="prereq-heading">
              <h2 id="prereq-heading">Suggested prerequisites</h2>
              {problem.prerequisites.length > 0 ? (
                <ul className="practice-prereq-list">
                  {problem.prerequisites.map((pr) => (
                    <li key={pr.slug}>
                      <Link
                        href={`/practice/${pr.slug}`}
                        className="practice-prereq-link"
                        onClick={(event) => requestAutoFullscreenFromClick(event)}
                      >
                        {pr.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="practice-empty-results">
                  Foundational challenge — no prior problems required.
                </p>
              )}
            </section>

            {problem.conceptPracticeNote && (
              <div className="practice-concept-note" role="note">
                <Info size={14} aria-hidden="true" />
                <span>{problem.conceptPracticeNote}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
